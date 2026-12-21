-- LicitaFoco · Fase 1 · Detección de cambios e ingesta incremental (B-2 a B-6, B-9).
--
-- Objetivo: dejar de reescribir licitaciones sin cambios, conservar los ids de ítems, registrar
-- cambios relevantes (plazo, estado, monto, ítems, adjudicación, revocación) sin duplicados y
-- aprovechar el listado `estado=activas` para pedir detalle sólo cuando algo cambió.
-- Depende de: 202612210001_phase0_security_and_data_quality.sql (esquema private, ventana pública).
-- Impacto: agrega columnas con valores por defecto (sin reescritura masiva salvo el backfill de
-- items_text), una tabla de eventos y una tabla privada opcional. `ingest_tender` cambia su tipo
-- de retorno (uuid → jsonb); el ETL anterior ignora el valor, por lo que aplicar la migración
-- antes del nuevo código es compatible. Recuperación: ver docs/MIGRATIONS.md.

-- 1. Datos documentados del detalle (diccionario oficial), sin datos personales.
alter table public.tenders
  add column if not exists key_dates jsonb not null default '{}'::jsonb,
  add column if not exists conditions jsonb not null default '{}'::jsonb,
  add column if not exists award jsonb,
  add column if not exists items_text text;

alter table public.tenders drop constraint if exists tenders_key_dates_object_check;
alter table public.tenders add constraint tenders_key_dates_object_check
  check (pg_catalog.jsonb_typeof(key_dates) = 'object');
alter table public.tenders drop constraint if exists tenders_conditions_object_check;
alter table public.tenders add constraint tenders_conditions_object_check
  check (pg_catalog.jsonb_typeof(conditions) = 'object');
alter table public.tenders drop constraint if exists tenders_award_object_check;
alter table public.tenders add constraint tenders_award_object_check
  check (award is null or pg_catalog.jsonb_typeof(award) = 'object');

comment on column public.tenders.items_text is
  'Texto de ítems (nombre, descripción y categoría) para la búsqueda; lo mantiene ingest_tender.';

-- Backfill de items_text con los ítems ya guardados.
update public.tenders t
set items_text = x.items_text
from (
  select i.tender_id,
    left(pg_catalog.string_agg(
      i.product_name || ' ' || coalesce(i.description, '') || ' ' || coalesce(c.name, ''), ' '
      order by i.external_item_code), 20000) as items_text
  from public.tender_items i
  left join public.categories c on c.id = i.category_id
  group by i.tender_id
) x
where x.tender_id = t.id;

-- 2. Eventos de cambio (B-5). Un mismo cambio no se registra dos veces.
create table if not exists public.tender_events (
  id bigint generated always as identity primary key,
  tender_id uuid not null references public.tenders(id) on delete cascade,
  kind text not null check (kind in (
    'closing_extended', 'closing_changed', 'status_changed', 'amount_changed',
    'items_changed', 'awarded', 'revoked'
  )),
  field text,
  old_value text check (old_value is null or char_length(old_value) <= 200),
  new_value text check (new_value is null or char_length(new_value) <= 200),
  detected_at timestamptz not null default now(),
  source text not null check (source in ('detail', 'activas', 'listing'))
);

create unique index if not exists tender_events_dedupe_idx on public.tender_events (
  tender_id, kind, coalesce(field, ''), coalesce(old_value, ''), coalesce(new_value, '')
);
create index if not exists tender_events_recent_idx on public.tender_events (tender_id, detected_at desc);

alter table public.tender_events enable row level security;
-- Sin políticas ni permisos para anon/authenticated: los eventos sólo salen por RPC.
revoke all on public.tender_events from public, anon, authenticated;
grant select, insert, delete on public.tender_events to service_role;

-- 3. Copia cruda saneada y opcional (B-6). Desactivada por defecto (SYNC_STORE_RAW=false);
--    el ETL elimina datos personales antes de enviarla y se purga por retención.
create table if not exists private.tender_raw (
  tender_id uuid primary key references public.tenders(id) on delete cascade,
  payload jsonb not null check (pg_catalog.jsonb_typeof(payload) = 'object'),
  fetched_at timestamptz not null default now()
);
revoke all on private.tender_raw from public, anon, authenticated;
grant select, insert, update, delete on private.tender_raw to service_role;

-- 4. Formato estable para valores de eventos (ISO UTC), usado también para deduplicar.
create or replace function private.iso_utc(p_value timestamptz)
returns text
language sql
stable
set search_path = ''
as $$
  select pg_catalog.to_char(p_value at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
$$;

create or replace function private.amount_text(p_amount numeric, p_currency text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_amount is null then null
    else (p_amount::numeric(20, 4))::text || coalesce(' ' || p_currency, '') end;
$$;

revoke all on function private.iso_utc(timestamptz) from public;
revoke all on function private.amount_text(numeric, text) from public;
grant execute on function private.iso_utc(timestamptz) to service_role;
grant execute on function private.amount_text(numeric, text) to service_role;

-- 5. Ingesta incremental: no-op por hash, UPSERT de ítems por id estable y eventos.
drop function if exists public.ingest_tender(jsonb);
create function public.ingest_tender(p_tender jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_code text := nullif(btrim(p_tender->>'external_code'), '');
  v_prev public.tenders%rowtype;
  v_has_prev boolean;
  v_baseline boolean;
  v_tender_id uuid;
  v_amount numeric;
  v_closing timestamptz := nullif(p_tender->>'closing_at', '')::timestamptz;
  v_status_code integer := nullif(p_tender->>'status_code', '')::integer;
  v_status text := coalesce(nullif(p_tender->>'status', ''), 'Sin estado');
  v_currency text := nullif(upper(p_tender->>'currency'), '');
  v_enrichment text := coalesce(nullif(p_tender->>'enrichment_status', ''), 'complete');
  v_source text := coalesce(nullif(p_tender->>'source', ''), 'detail');
  v_items jsonb := coalesce(p_tender->'items', '[]'::jsonb);
  v_old_items text;
  v_new_items text;
  v_old_count integer;
  v_new_count integer;
  v_events text[] := '{}';
  v_item jsonb;
  v_ordinal bigint;
  v_item_code text;
  v_category_id bigint;
  v_category_code text;
  v_category_name text;
  v_item_codes text[] := '{}';
  v_category_ids bigint[] := '{}';
  v_items_text text;
begin
  if v_code is null then
    raise exception 'external_code es obligatorio';
  end if;
  if v_source not in ('detail', 'activas', 'listing') then
    raise exception 'source inválido';
  end if;
  if pg_catalog.jsonb_typeof(v_items) <> 'array' then
    raise exception 'items debe ser un arreglo';
  end if;
  v_amount := nullif(p_tender->>'estimated_amount', '')::numeric;
  if v_amount is not null and v_amount <= 0 then
    v_amount := null;
  end if;

  select * into v_prev from public.tenders where external_code = v_code for update;
  v_has_prev := found;

  -- B-4: mismo hash y mismo estado de enriquecimiento → sólo campos de seguimiento.
  if v_has_prev
     and v_prev.detail_hash is not null
     and v_prev.detail_hash = p_tender->>'detail_hash'
     and v_prev.enrichment_status = v_enrichment then
    update public.tenders set
      last_synced_at = now(),
      last_enriched_at = now(),
      last_enrichment_attempt_at = now(),
      next_enrichment_at = nullif(p_tender->>'next_enrichment_at', '')::timestamptz,
      last_enrichment_error = null,
      enrichment_attempts = 0
    where id = v_prev.id;
    v_tender_id := v_prev.id;
  else
    -- Sólo hay base de comparación si el registro ya tuvo un detalle real.
    v_baseline := v_has_prev and v_prev.last_enriched_at is not null;

    if v_baseline then
      select pg_catalog.string_agg(
          coalesce(i.external_item_code, '') || ':' || coalesce(i.product_code, '') || ':' || coalesce(i.quantity::text, ''),
          '|' order by i.external_item_code collate "C"),
        pg_catalog.count(*)
      into v_old_items, v_old_count
      from public.tender_items i where i.tender_id = v_prev.id;
    end if;

    select pg_catalog.string_agg(
        coalesce(e.value->>'external_item_code', '') || ':' || coalesce(e.value->>'product_code', '') || ':' ||
          coalesce((nullif(e.value->>'quantity', '')::numeric(20, 4))::text, ''),
        '|' order by (e.value->>'external_item_code') collate "C"),
      pg_catalog.count(*),
      left(pg_catalog.string_agg(
        coalesce(e.value->>'product_name', '') || ' ' || coalesce(e.value->>'description', '') || ' ' ||
          coalesce(e.value->>'category_name', ''), ' '), 20000)
    into v_new_items, v_new_count, v_items_text
    from pg_catalog.jsonb_array_elements(v_items) e;

    insert into public.tenders as t (
      external_code, title, description, status, status_code, tender_type,
      organization_code, organization_name, region, commune, published_at, closing_at,
      estimated_amount, amount_visibility, currency, official_url, enrichment_status, detail_hash,
      key_dates, conditions, award, items_text,
      last_enriched_at, last_enrichment_attempt_at, next_enrichment_at,
      last_enrichment_error, enrichment_attempts, last_synced_at
    ) values (
      v_code, p_tender->>'title', nullif(p_tender->>'description', ''),
      v_status, v_status_code,
      nullif(p_tender->>'tender_type', ''), nullif(p_tender->>'organization_code', ''),
      nullif(p_tender->>'organization_name', ''), nullif(p_tender->>'region', ''),
      nullif(p_tender->>'commune', ''), (p_tender->>'published_at')::timestamptz,
      v_closing, v_amount, nullif(p_tender->>'amount_visibility', '')::smallint, v_currency,
      p_tender->>'official_url', v_enrichment, p_tender->>'detail_hash',
      case when pg_catalog.jsonb_typeof(p_tender->'key_dates') = 'object' then p_tender->'key_dates' else '{}'::jsonb end,
      case when pg_catalog.jsonb_typeof(p_tender->'conditions') = 'object' then p_tender->'conditions' else '{}'::jsonb end,
      case when pg_catalog.jsonb_typeof(p_tender->'award') = 'object' then p_tender->'award' end,
      v_items_text,
      now(), now(), nullif(p_tender->>'next_enrichment_at', '')::timestamptz, null, 0, now()
    )
    on conflict (external_code) do update set
      title = excluded.title, description = excluded.description, status = excluded.status,
      status_code = excluded.status_code, tender_type = excluded.tender_type,
      organization_code = excluded.organization_code, organization_name = excluded.organization_name,
      region = excluded.region, commune = excluded.commune, published_at = excluded.published_at,
      closing_at = excluded.closing_at, estimated_amount = excluded.estimated_amount,
      amount_visibility = excluded.amount_visibility, currency = excluded.currency,
      official_url = excluded.official_url, enrichment_status = excluded.enrichment_status,
      detail_hash = excluded.detail_hash, key_dates = excluded.key_dates,
      conditions = excluded.conditions, award = excluded.award, items_text = excluded.items_text,
      last_enriched_at = now(), last_enrichment_attempt_at = now(),
      next_enrichment_at = excluded.next_enrichment_at, last_enrichment_error = null,
      enrichment_attempts = 0, last_synced_at = now()
    returning id into v_tender_id;

    -- B-4: ítems por id estable (tender_id, external_item_code); sin borrar y reinsertar.
    v_ordinal := 0;
    for v_item in select value from pg_catalog.jsonb_array_elements(v_items) loop
      v_ordinal := v_ordinal + 1;
      v_item_code := coalesce(nullif(btrim(v_item->>'external_item_code'), ''), v_ordinal::text);
      v_category_id := null;
      v_category_code := nullif(
        pg_catalog.regexp_replace(coalesce(v_item->>'category_code', ''), '[^0-9]', '', 'g'), ''
      );
      v_category_name := nullif(btrim(coalesce(v_item->>'category_name', '')), '');
      if v_category_code is not null then
        insert into public.categories as c (unspsc_code, name)
        values (v_category_code, coalesce(v_category_name, 'Categoría UNSPSC ' || v_category_code))
        on conflict (unspsc_code) do update
          set name = coalesce(v_category_name, c.name)
          where c.name is distinct from coalesce(v_category_name, c.name)
        returning id into v_category_id;
        if v_category_id is null then
          select c.id into v_category_id from public.categories c where c.unspsc_code = v_category_code;
        end if;
        v_category_ids := v_category_ids || v_category_id;
      end if;

      insert into public.tender_items as i (
        tender_id, external_item_code, product_code, category_id, product_name,
        description, quantity, unit_of_measure
      ) values (
        v_tender_id, v_item_code, nullif(v_item->>'product_code', ''), v_category_id,
        coalesce(nullif(v_item->>'product_name', ''), 'Producto o servicio sin nombre'),
        nullif(v_item->>'description', ''), nullif(v_item->>'quantity', '')::numeric,
        nullif(v_item->>'unit_of_measure', '')
      )
      on conflict (tender_id, external_item_code) do update set
        product_code = excluded.product_code, category_id = excluded.category_id,
        product_name = excluded.product_name, description = excluded.description,
        quantity = excluded.quantity, unit_of_measure = excluded.unit_of_measure
      where (i.product_code, i.category_id, i.product_name, i.description, i.quantity, i.unit_of_measure)
        is distinct from
        (excluded.product_code, excluded.category_id, excluded.product_name, excluded.description,
         excluded.quantity, excluded.unit_of_measure);
      v_item_codes := v_item_codes || v_item_code;
    end loop;

    delete from public.tender_items
    where tender_id = v_tender_id
      and (external_item_code is null or not (external_item_code = any(v_item_codes)));

    insert into public.tender_categories (tender_id, category_id)
    select v_tender_id, x.category_id from pg_catalog.unnest(v_category_ids) as x(category_id)
    on conflict do nothing;
    delete from public.tender_categories
    where tender_id = v_tender_id and not (category_id = any(v_category_ids));

    perform public.refresh_tender_rubrics(v_tender_id);

    -- B-5: eventos sólo con una base de comparación real y sin duplicados.
    if v_baseline then
      if v_prev.closing_at is not null and v_closing is not null and v_prev.closing_at <> v_closing then
        insert into public.tender_events (tender_id, kind, field, old_value, new_value, source)
        values (v_tender_id,
          case when v_closing > v_prev.closing_at then 'closing_extended' else 'closing_changed' end,
          'closing_at', private.iso_utc(v_prev.closing_at), private.iso_utc(v_closing), v_source)
        on conflict do nothing;
        if found then
          v_events := v_events || case when v_closing > v_prev.closing_at then 'closing_extended' else 'closing_changed' end;
        end if;
      end if;

      if v_prev.status_code is not null and v_status_code is not null and v_prev.status_code <> v_status_code then
        insert into public.tender_events (tender_id, kind, field, old_value, new_value, source)
        values (v_tender_id, 'status_changed', 'status', left(v_prev.status, 200), left(v_status, 200), v_source)
        on conflict do nothing;
        if found then v_events := v_events || 'status_changed'::text; end if;
        if v_status_code in (8, 18) then
          insert into public.tender_events (tender_id, kind, field, old_value, new_value, source)
          values (v_tender_id, case when v_status_code = 8 then 'awarded' else 'revoked' end,
            'status', left(v_prev.status, 200), left(v_status, 200), v_source)
          on conflict do nothing;
          if found then v_events := v_events || case when v_status_code = 8 then 'awarded' else 'revoked' end; end if;
        end if;
      end if;

      if (v_prev.estimated_amount is not null or v_amount is not null)
         and (v_prev.estimated_amount is distinct from v_amount or v_prev.currency is distinct from v_currency) then
        insert into public.tender_events (tender_id, kind, field, old_value, new_value, source)
        values (v_tender_id, 'amount_changed', 'estimated_amount',
          private.amount_text(v_prev.estimated_amount, v_prev.currency),
          private.amount_text(v_amount, v_currency), v_source)
        on conflict do nothing;
        if found then v_events := v_events || 'amount_changed'::text; end if;
      end if;

      if coalesce(v_old_count, 0) > 0 and v_old_items is distinct from v_new_items then
        insert into public.tender_events (tender_id, kind, field, old_value, new_value, source)
        values (v_tender_id, 'items_changed', 'items#' || left(pg_catalog.md5(coalesce(v_new_items, '')), 12),
          v_old_count::text, coalesce(v_new_count, 0)::text, v_source)
        on conflict do nothing;
        if found then v_events := v_events || 'items_changed'::text; end if;
      end if;
    end if;
  end if;

  if pg_catalog.jsonb_typeof(p_tender->'raw') = 'object' then
    insert into private.tender_raw (tender_id, payload, fetched_at)
    values (v_tender_id, p_tender->'raw', now())
    on conflict (tender_id) do update set payload = excluded.payload, fetched_at = excluded.fetched_at;
  end if;

  return pg_catalog.jsonb_build_object(
    'tender_id', v_tender_id,
    'outcome', case
      when v_has_prev and v_prev.detail_hash is not null and v_prev.detail_hash = p_tender->>'detail_hash'
        and v_prev.enrichment_status = v_enrichment then 'unchanged'
      when v_has_prev and v_prev.last_enriched_at is not null then 'updated'
      else 'inserted'
    end,
    'events', pg_catalog.to_jsonb(v_events)
  );
end;
$$;

-- 6. Listados (B-2/B-3): `activas` y listados por fecha actualizan estado, cierre y título de
--    licitaciones conocidas, registran eventos y piden un detalle sólo si algo cambió. Los
--    listados por fecha además crean registros base para códigos nuevos.
create or replace function public.apply_listing_snapshot(
  p_rows jsonb,
  p_source text,
  p_insert_unknown boolean default false
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_received integer;
  v_matched integer;
  v_changed integer;
  v_inserted integer;
  v_events integer;
begin
  if p_source not in ('activas', 'listing') then
    raise exception 'source inválido';
  end if;
  if pg_catalog.jsonb_typeof(p_rows) <> 'array' then
    raise exception 'p_rows debe ser un arreglo';
  end if;
  if pg_catalog.jsonb_array_length(p_rows) > 5000 then
    raise exception 'Máximo 5000 filas por llamada';
  end if;

  with incoming as (
    select distinct on (x.external_code)
      x.external_code, left(x.title, 1000) as title, left(x.status, 100) as status,
      x.status_code, x.closing_at, x.official_url
    from pg_catalog.jsonb_to_recordset(p_rows) as x(
      external_code text, title text, status text, status_code integer, closing_at timestamptz, official_url text
    )
    where x.external_code is not null and pg_catalog.char_length(x.external_code) between 3 and 100
    order by x.external_code
  ), current_rows as (
    select t.id, t.status as old_status, t.status_code as old_status_code, t.closing_at as old_closing,
      t.title as old_title, t.last_enriched_at, t.enrichment_status, t.published_at,
      i.title, i.status, i.status_code, i.closing_at
    from public.tenders t
    join incoming i on i.external_code = t.external_code
  ), changed as (
    select * from current_rows c
    where (c.status_code is not null and c.status_code is distinct from c.old_status_code)
       or (c.closing_at is not null and c.closing_at is distinct from c.old_closing)
       or (c.title is not null and c.title is distinct from c.old_title)
  ), new_events as (
    insert into public.tender_events (tender_id, kind, field, old_value, new_value, source)
    select e.tender_id, e.kind, e.field, e.old_value, e.new_value, p_source
    from (
      select c.id as tender_id,
        case when c.closing_at > c.old_closing then 'closing_extended' else 'closing_changed' end as kind,
        'closing_at' as field, private.iso_utc(c.old_closing) as old_value, private.iso_utc(c.closing_at) as new_value
      from changed c
      where c.last_enriched_at is not null and c.old_closing is not null and c.closing_at is not null
        and c.closing_at <> c.old_closing
      union all
      select c.id, 'status_changed', 'status', c.old_status, c.status
      from changed c
      where c.last_enriched_at is not null and c.old_status_code is not null and c.status_code is not null
        and c.status_code <> c.old_status_code
      union all
      select c.id, case when c.status_code = 8 then 'awarded' else 'revoked' end, 'status', c.old_status, c.status
      from changed c
      where c.last_enriched_at is not null and c.old_status_code is not null
        and c.status_code in (8, 18) and c.status_code <> c.old_status_code
    ) e
    on conflict do nothing
    returning 1
  ), updated as (
    update public.tenders t set
      title = coalesce(c.title, t.title),
      status = coalesce(c.status, t.status),
      status_code = coalesce(c.status_code, t.status_code),
      closing_at = coalesce(c.closing_at, t.closing_at),
      -- Un cambio en una licitación visible pide un detalle nuevo; las abandonadas no se reactivan.
      next_enrichment_at = case
        when t.enrichment_status <> 'abandoned' and t.published_at >= public.public_window_start() then now()
        else t.next_enrichment_at end,
      last_synced_at = now()
    from changed c
    where t.id = c.id
    returning 1
  ), inserted as (
    insert into public.tenders (
      external_code, title, status, status_code, closing_at, official_url, enrichment_status, last_synced_at
    )
    select i.external_code, coalesce(i.title, 'Licitación ' || i.external_code),
      coalesce(i.status, 'Sin estado'), i.status_code, i.closing_at,
      case when i.official_url like 'https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?idlicitacion=%'
        then i.official_url end,
      'pending', now()
    from incoming i
    where p_insert_unknown
      and not exists (select 1 from public.tenders t where t.external_code = i.external_code)
    on conflict (external_code) do nothing
    returning 1
  )
  select
    (select pg_catalog.count(*) from incoming),
    (select pg_catalog.count(*) from current_rows),
    (select pg_catalog.count(*) from updated),
    (select pg_catalog.count(*) from inserted),
    (select pg_catalog.count(*) from new_events)
  into v_received, v_matched, v_changed, v_inserted, v_events;

  return pg_catalog.jsonb_build_object(
    'received', v_received, 'matched', v_matched, 'changed', v_changed,
    'inserted', v_inserted, 'events', v_events
  );
end;
$$;

-- 7. Licitaciones publicadas que ya no aparecen en `activas` se revisan con un detalle (no se
--    borran). Protección: si el listado llega sospechosamente corto no se marca nada.
create or replace function public.mark_vanished_tenders(
  p_active_codes text[],
  p_recheck_hours integer default 6
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_received integer := coalesce(pg_catalog.cardinality(p_active_codes), 0);
  v_open_known integer;
  v_marked integer := 0;
begin
  if p_recheck_hours < 1 or p_recheck_hours > 168 then
    raise exception 'p_recheck_hours debe estar entre 1 y 168';
  end if;
  select pg_catalog.count(*) into v_open_known
  from public.tenders t
  where t.status_code = 5 and t.published_at >= public.public_window_start();

  if v_received < 50 or v_received < v_open_known / 2 then
    return pg_catalog.jsonb_build_object('received', v_received, 'open_known', v_open_known,
      'marked', 0, 'skipped', true);
  end if;

  with active as (
    select distinct x.code from pg_catalog.unnest(p_active_codes) as x(code)
  ), marked as (
    update public.tenders t set next_enrichment_at = now()
    where t.status_code = 5
      and t.published_at >= public.public_window_start()
      and t.enrichment_status <> 'abandoned'
      and (t.last_enriched_at is null or t.last_enriched_at < now() - pg_catalog.make_interval(hours => p_recheck_hours))
      and (t.next_enrichment_at is null or t.next_enrichment_at > now())
      and not exists (select 1 from active a where a.code = t.external_code)
    returning 1
  )
  select pg_catalog.count(*) into v_marked from marked;

  return pg_catalog.jsonb_build_object('received', v_received, 'open_known', v_open_known,
    'marked', v_marked, 'skipped', false);
end;
$$;

-- 8. Retención de la copia cruda (B-6).
create or replace function public.cleanup_raw_payloads(p_retention_days integer default 14)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_deleted bigint;
begin
  if p_retention_days < 1 or p_retention_days > 30 then
    raise exception 'La retención de copias crudas debe estar entre 1 y 30 días';
  end if;
  delete from private.tender_raw where fetched_at < now() - pg_catalog.make_interval(days => p_retention_days);
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

-- 9. Permisos: sólo el ETL (service_role) ejecuta estas funciones.
revoke all on function public.ingest_tender(jsonb) from public, anon, authenticated;
revoke all on function public.apply_listing_snapshot(jsonb, text, boolean) from public, anon, authenticated;
revoke all on function public.mark_vanished_tenders(text[], integer) from public, anon, authenticated;
revoke all on function public.cleanup_raw_payloads(integer) from public, anon, authenticated;
grant execute on function public.ingest_tender(jsonb) to service_role;
grant execute on function public.apply_listing_snapshot(jsonb, text, boolean) to service_role;
grant execute on function public.mark_vanished_tenders(text[], integer) to service_role;
grant execute on function public.cleanup_raw_payloads(integer) to service_role;
