-- Fase 0 · Seguridad, calidad de datos y control de la sincronización.
--
-- Hallazgos: S-1, S-4, D-3, D-4, D-5/B-8, D-12, F-2, F-12, D-2 (ejecuciones superpuestas).
-- Depende de: 202612180001 y 202612180002.
-- Impacto sobre datos existentes:
--   * estimated_amount = 0 pasa a NULL (desconocido, nunca cero).
--   * amount_visibility queda NULL hasta el siguiente detalle de cada licitación.
--   * Ningún registro se elimina en esta migración; la limpieza ampliada corre con el próximo sync.
-- Recuperación: ver docs/DEPLOYMENT_CHECKLIST.md (las funciones anteriores pueden recrearse
-- desde las migraciones 0001/0002; el cambio de montos 0 → NULL no es reversible y es intencional).

-- 1. Esquema privado para estado interno del ETL. PostgREST sólo expone public y graphql_public.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to service_role;

-- 2. Calidad de datos.
alter table public.tenders
  add column if not exists amount_visibility smallint
    check (amount_visibility is null or amount_visibility in (0, 1));

comment on column public.tenders.amount_visibility is
  'VisibilidadMonto oficial: 1 = el organismo publica el monto, 0 = no lo publica. NULL = no informado.';

alter table public.tenders drop constraint if exists tenders_enrichment_status_check;
alter table public.tenders
  add constraint tenders_enrichment_status_check
    check (enrichment_status in ('pending', 'complete', 'partial', 'failed', 'abandoned'));

-- D-3: un monto cero no es un monto conocido.
update public.tenders set estimated_amount = null where estimated_amount = 0;

-- 3. Ventana pública exacta: 7 días calendario de America/Santiago (hoy y los 6 anteriores).
create or replace function public.public_window_start(p_now timestamptz default now())
returns timestamptz
language sql
stable
parallel safe
set search_path = ''
as $$
  select ((pg_catalog.timezone('America/Santiago', p_now))::date - 6)::timestamp
    at time zone 'America/Santiago';
$$;

create or replace function public.public_window_end(p_now timestamptz default now())
returns timestamptz
language sql
stable
parallel safe
set search_path = ''
as $$
  select ((pg_catalog.timezone('America/Santiago', p_now))::date + 1)::timestamp
    at time zone 'America/Santiago';
$$;

create or replace function public.is_publicly_visible(p_published_at timestamptz)
returns boolean
language sql
stable
parallel safe
set search_path = ''
as $$
  select p_published_at is not null
    and p_published_at >= public.public_window_start()
    and p_published_at < public.public_window_end();
$$;

-- 4. Sin acceso directo a tablas para los roles de la API: sólo RPC con superficie mínima.
--    Supabase concede por defecto todo objeto nuevo de public a anon/authenticated; se revoca
--    lo existente y el comportamiento por defecto para objetos futuros creados por este rol.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- Políticas RLS como defensa en profundidad, con la misma regla temporal que las RPC.
drop policy if exists tenders_public_read on public.tenders;
create policy tenders_public_read on public.tenders
  for select to anon, authenticated
  using (public.is_publicly_visible(published_at));

drop policy if exists tender_items_public_read on public.tender_items;
create policy tender_items_public_read on public.tender_items
  for select to anon, authenticated
  using (exists (select 1 from public.tenders t where t.id = tender_items.tender_id));

drop policy if exists tender_categories_public_read on public.tender_categories;
create policy tender_categories_public_read on public.tender_categories
  for select to anon, authenticated
  using (exists (select 1 from public.tenders t where t.id = tender_categories.tender_id));

drop policy if exists tender_rubrics_public_read on public.tender_rubrics;
create policy tender_rubrics_public_read on public.tender_rubrics
  for select to anon, authenticated
  using (exists (select 1 from public.tenders t where t.id = tender_rubrics.tender_id));

-- 5. Candado de sincronización: evita que un `npm run sync` manual y el cron de GitHub Actions
--    consuman el mismo ticket al mismo tiempo (error 10500 de ChileCompra).
create table if not exists private.sync_lock (
  name text primary key,
  holder text not null check (char_length(holder) between 1 and 200),
  acquired_at timestamptz not null default now(),
  expires_at timestamptz not null
);
revoke all on private.sync_lock from public, anon, authenticated;
grant select, insert, update, delete on private.sync_lock to service_role;

create or replace function public.acquire_sync_lock(p_holder text, p_ttl_seconds integer default 2400)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_ttl_seconds is null or p_ttl_seconds < 60 or p_ttl_seconds > 7200 then
    raise exception 'El TTL del candado debe estar entre 60 y 7200 segundos';
  end if;
  insert into private.sync_lock as l (name, holder, acquired_at, expires_at)
  values ('chilecompra', p_holder, now(), now() + pg_catalog.make_interval(secs => p_ttl_seconds))
  on conflict (name) do update
    set holder = excluded.holder,
        acquired_at = excluded.acquired_at,
        expires_at = excluded.expires_at
    where l.expires_at < now() or l.holder = excluded.holder;
  return found;
end;
$$;

create or replace function public.release_sync_lock(p_holder text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from private.sync_lock where name = 'chilecompra' and holder = p_holder;
  return found;
end;
$$;

-- Una ejecución que murió sin cerrar su fila (timeout del runner) no debe quedar "running".
create or replace function public.close_orphan_sync_runs(p_older_than_minutes integer default 45)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.sync_runs
  set status = 'failed',
      finished_at = now(),
      error_message = coalesce(error_message, 'Ejecución interrumpida sin cierre registrado.')
  where status = 'running'
    and started_at < now() - pg_catalog.make_interval(mins => greatest(p_older_than_minutes, 10));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- 6. Ingesta: preserva nombres UNSPSC reales (D-4), guarda VisibilidadMonto y permite al ETL
--    programar el próximo refresco de detalles sin ítems.
create or replace function public.ingest_tender(p_tender jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_tender_id uuid;
  v_item jsonb;
  v_category_id bigint;
  v_category_code text;
  v_category_name text;
  v_amount numeric;
begin
  v_amount := nullif(p_tender->>'estimated_amount', '')::numeric;
  if v_amount is not null and v_amount <= 0 then
    v_amount := null;
  end if;

  insert into public.tenders (
    external_code, title, description, status, status_code, tender_type,
    organization_code, organization_name, region, commune, published_at, closing_at,
    estimated_amount, amount_visibility, currency, official_url, enrichment_status, detail_hash,
    last_enriched_at, last_enrichment_attempt_at, next_enrichment_at,
    last_enrichment_error, enrichment_attempts, last_synced_at
  ) values (
    p_tender->>'external_code', p_tender->>'title', nullif(p_tender->>'description', ''),
    coalesce(nullif(p_tender->>'status', ''), 'Sin estado'), (p_tender->>'status_code')::integer,
    nullif(p_tender->>'tender_type', ''), nullif(p_tender->>'organization_code', ''),
    nullif(p_tender->>'organization_name', ''), nullif(p_tender->>'region', ''),
    nullif(p_tender->>'commune', ''), (p_tender->>'published_at')::timestamptz,
    nullif(p_tender->>'closing_at', '')::timestamptz,
    v_amount, nullif(p_tender->>'amount_visibility', '')::smallint,
    nullif(upper(p_tender->>'currency'), ''),
    p_tender->>'official_url', coalesce(p_tender->>'enrichment_status', 'complete'),
    p_tender->>'detail_hash', now(), now(),
    nullif(p_tender->>'next_enrichment_at', '')::timestamptz, null, 0, now()
  )
  on conflict (external_code) do update set
    title = excluded.title, description = excluded.description, status = excluded.status,
    status_code = excluded.status_code, tender_type = excluded.tender_type,
    organization_code = excluded.organization_code, organization_name = excluded.organization_name,
    region = excluded.region, commune = excluded.commune, published_at = excluded.published_at,
    closing_at = excluded.closing_at, estimated_amount = excluded.estimated_amount,
    amount_visibility = excluded.amount_visibility,
    currency = excluded.currency, official_url = excluded.official_url,
    enrichment_status = excluded.enrichment_status, detail_hash = excluded.detail_hash,
    last_enriched_at = now(), last_enrichment_attempt_at = now(),
    next_enrichment_at = excluded.next_enrichment_at, last_enrichment_error = null,
    enrichment_attempts = 0, last_synced_at = now()
  returning id into v_tender_id;

  delete from public.tender_items where tender_id = v_tender_id;
  delete from public.tender_categories where tender_id = v_tender_id;

  for v_item in
    select value from pg_catalog.jsonb_array_elements(coalesce(p_tender->'items', '[]'::jsonb))
  loop
    v_category_id := null;
    v_category_code := nullif(
      pg_catalog.regexp_replace(coalesce(v_item->>'category_code', ''), '[^0-9]', '', 'g'), ''
    );
    v_category_name := nullif(btrim(coalesce(v_item->>'category_name', '')), '');
    if v_category_code is not null then
      -- Un nombre ausente nunca reemplaza al nombre real ya conocido.
      insert into public.categories as c (unspsc_code, name)
      values (v_category_code, coalesce(v_category_name, 'Categoría UNSPSC ' || v_category_code))
      on conflict (unspsc_code) do update
        set name = coalesce(v_category_name, c.name)
      returning id into v_category_id;
    end if;

    insert into public.tender_items (
      tender_id, external_item_code, product_code, category_id, product_name,
      description, quantity, unit_of_measure
    ) values (
      v_tender_id, nullif(v_item->>'external_item_code', ''),
      nullif(v_item->>'product_code', ''), v_category_id,
      coalesce(nullif(v_item->>'product_name', ''), 'Producto o servicio sin nombre'),
      nullif(v_item->>'description', ''), nullif(v_item->>'quantity', '')::numeric,
      nullif(v_item->>'unit_of_measure', '')
    );

    if v_category_id is not null then
      insert into public.tender_categories (tender_id, category_id)
      values (v_tender_id, v_category_id)
      on conflict do nothing;
    end if;
  end loop;

  perform public.refresh_tender_rubrics(v_tender_id);
  return v_tender_id;
end;
$$;

create or replace function public.refresh_tender_rubrics(p_tender_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from public.tender_rubrics
  where tender_id = p_tender_id
    and classification_source <> 'manual';

  insert into public.tender_rubrics (tender_id, rubric_id, classification_source, matched_code)
  with ranked_matches as (
    select
      tc.category_id,
      c.unspsc_code,
      rr.rubric_id,
      pg_catalog.row_number() over (
        partition by tc.category_id
        order by rr.priority desc, pg_catalog.char_length(rr.code_prefix) desc, rr.id
      ) as match_rank
    from public.tender_categories tc
    join public.categories c on c.id = tc.category_id
    join public.rubric_unspsc_rules rr on c.unspsc_code like rr.code_prefix || '%'
    where tc.tender_id = p_tender_id
  )
  select distinct p_tender_id, rubric_id, 'unspsc', unspsc_code
  from ranked_matches
  where match_rank = 1
  on conflict (tender_id, rubric_id) do nothing;

  if exists (select 1 from public.tender_categories where tender_id = p_tender_id)
    and not exists (select 1 from public.tender_rubrics where tender_id = p_tender_id) then
    insert into public.tender_rubrics (tender_id, rubric_id, classification_source, matched_code)
    select p_tender_id, r.id, 'unspsc', min(c.unspsc_code)
    from public.rubrics r
    join public.tender_categories tc on tc.tender_id = p_tender_id
    join public.categories c on c.id = tc.category_id
    where r.slug = 'otros'
    group by r.id;
  end if;
end;
$$;

-- 7. Limpieza (D-5/B-8): además de la retención por publicación, elimina stubs que nunca
--    recibieron FechaPublicacion y registros abandonados.
drop function if exists public.cleanup_old_tenders(integer);
create or replace function public.cleanup_old_tenders(
  p_retention_days integer default 30,
  p_stub_retention_days integer default 14
)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_deleted bigint;
begin
  if p_retention_days < 7 or p_retention_days > 3650 then
    raise exception 'La retención debe estar entre 7 y 3650 días';
  end if;
  if p_stub_retention_days < 2 or p_stub_retention_days > 365 then
    raise exception 'La retención de registros sin publicación debe estar entre 2 y 365 días';
  end if;
  delete from public.tenders
  where published_at < now() - pg_catalog.make_interval(days => p_retention_days)
     or (published_at is null
         and created_at < now() - pg_catalog.make_interval(days => p_stub_retention_days));
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

-- 8. RPC públicas: SECURITY DEFINER (los roles de la API ya no leen tablas), search_path vacío,
--    nombres calificados y la ventana pública impuesta dentro de cada función.
drop function if exists public.search_tenders(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,integer,integer);
create function public.search_tenders(
  p_q text,
  p_code text,
  p_rubric text,
  p_category text,
  p_region text,
  p_commune text,
  p_organization text,
  p_status text,
  p_min_amount numeric,
  p_max_amount numeric,
  p_currency text,
  p_tender_type text,
  p_published_from date,
  p_published_to date,
  p_closing_from date,
  p_closing_to date,
  p_sort text,
  p_page integer,
  p_page_size integer
)
returns table (
  id uuid,
  external_code text,
  title text,
  status text,
  status_code integer,
  tender_type text,
  organization_code text,
  organization_name text,
  region text,
  commune text,
  published_at timestamptz,
  closing_at timestamptz,
  estimated_amount numeric,
  amount_visibility smallint,
  currency text,
  official_url text,
  enrichment_status text,
  last_synced_at timestamptz,
  rubrics jsonb,
  categories jsonb,
  total_count bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with bounds as (
    select
      greatest(
        public.public_window_start(),
        coalesce(p_published_from::timestamp at time zone 'America/Santiago', '-infinity'::timestamptz)
      ) as pub_from,
      least(
        public.public_window_end(),
        coalesce((p_published_to + 1)::timestamp at time zone 'America/Santiago', 'infinity'::timestamptz)
      ) as pub_to,
      p_closing_from::timestamp at time zone 'America/Santiago' as close_from,
      (p_closing_to + 1)::timestamp at time zone 'America/Santiago' as close_to,
      -- D-11: los montos sólo se comparan dentro de una moneda (CLP si no se eligió otra).
      case
        when p_currency is not null then upper(p_currency)
        when p_min_amount is not null or p_max_amount is not null then 'CLP'
      end as amount_currency,
      least(greatest(coalesce(p_page_size, 25), 1), 50) as page_size,
      greatest(coalesce(p_page, 1), 1) as page
  ), filtered as (
    select t.*
    from public.tenders t
    cross join bounds b
    where t.published_at >= b.pub_from
      and t.published_at < b.pub_to
      and (p_q is null or t.search_document @@ pg_catalog.websearch_to_tsquery('simple', p_q)
        or t.external_code ilike '%' || p_q || '%')
      and (p_code is null or t.external_code ilike '%' || p_code || '%')
      and (p_region is null or t.region = p_region)
      and (p_commune is null or t.commune = p_commune)
      and (p_organization is null or t.organization_name = p_organization)
      and (p_status is null or lower(t.status) = lower(p_status))
      and (b.amount_currency is null or t.currency = b.amount_currency)
      and (p_min_amount is null or t.estimated_amount >= p_min_amount)
      and (p_max_amount is null or t.estimated_amount <= p_max_amount)
      and (p_tender_type is null or t.tender_type = upper(p_tender_type))
      and (b.close_from is null or t.closing_at >= b.close_from)
      and (b.close_to is null or t.closing_at < b.close_to)
      and (p_rubric is null or exists (
        select 1 from public.tender_rubrics tr
        join public.rubrics r on r.id = tr.rubric_id
        where tr.tender_id = t.id and r.slug = p_rubric
      ))
      and (p_category is null or exists (
        select 1 from public.tender_categories tc
        join public.categories c on c.id = tc.category_id
        where tc.tender_id = t.id and c.unspsc_code like p_category || '%'
      ))
  ), paged as (
    select f.*, pg_catalog.count(*) over () as row_count
    from filtered f
    cross join bounds b
    order by
      -- F-2: en "Próximas a cerrar" van primero los plazos vigentes, luego sin fecha y al final los vencidos.
      case when p_sort = 'closing' then
        case when f.closing_at > now() then 0 when f.closing_at is null then 1 else 2 end
      end asc,
      case when p_sort = 'closing' and f.closing_at > now() then f.closing_at end asc,
      case when p_sort = 'closing' then f.closing_at end desc nulls last,
      case when p_sort in ('amount_desc', 'amount_asc') then
        (f.currency is not distinct from coalesce(b.amount_currency, 'CLP'))
      end desc,
      case when p_sort in ('amount_desc', 'amount_asc') then f.currency end asc,
      case when p_sort = 'amount_desc' then f.estimated_amount end desc nulls last,
      case when p_sort = 'amount_asc' then f.estimated_amount end asc nulls last,
      f.published_at desc,
      f.external_code asc
    limit (select page_size from bounds)
    offset ((select page from bounds) - 1) * (select page_size from bounds)
  )
  select
    p.id, p.external_code, p.title, p.status, p.status_code, p.tender_type,
    p.organization_code, p.organization_name, p.region, p.commune, p.published_at, p.closing_at,
    p.estimated_amount, p.amount_visibility, p.currency, p.official_url, p.enrichment_status,
    p.last_synced_at,
    coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'slug', r.slug, 'name', r.name, 'matched_code', tr.matched_code
      ) order by r.display_order)
      from public.tender_rubrics tr join public.rubrics r on r.id = tr.rubric_id
      where tr.tender_id = p.id and r.active
    ), '[]'::jsonb) as rubrics,
    coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('code', c.unspsc_code, 'name', c.name)
        order by c.unspsc_code)
      from public.tender_categories tc join public.categories c on c.id = tc.category_id
      where tc.tender_id = p.id
    ), '[]'::jsonb) as categories,
    p.row_count as total_count
  from paged p;
$$;

drop function if exists public.get_tender_metrics();
create function public.get_tender_metrics()
returns table (recent bigint, open bigint, closing_soon bigint, closing_today bigint, published_today bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with windowed as (
    select t.status_code, t.closing_at, t.published_at
    from public.tenders t
    where t.published_at >= public.public_window_start()
      and t.published_at < public.public_window_end()
  ), today as (
    select
      (pg_catalog.timezone('America/Santiago', now()))::date::timestamp at time zone 'America/Santiago' as starts,
      ((pg_catalog.timezone('America/Santiago', now()))::date + 1)::timestamp at time zone 'America/Santiago' as ends
  )
  select
    pg_catalog.count(*)::bigint,
    pg_catalog.count(*) filter (where w.status_code = 5 and (w.closing_at is null or w.closing_at > now()))::bigint,
    pg_catalog.count(*) filter (
      where w.status_code = 5 and w.closing_at > now() and w.closing_at <= now() + interval '48 hours'
    )::bigint,
    pg_catalog.count(*) filter (
      where w.status_code = 5 and w.closing_at > now() and w.closing_at < d.ends
    )::bigint,
    pg_catalog.count(*) filter (where w.published_at >= d.starts)::bigint
  from windowed w
  cross join today d;
$$;

create or replace function public.get_filter_options()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with recent as (
    select t.id, t.region, t.commune, t.organization_name, t.status, t.currency, t.tender_type
    from public.tenders t
    where t.published_at >= public.public_window_start()
      and t.published_at < public.public_window_end()
  ), rubric_options as (
    select r.slug, r.name, r.display_order, pg_catalog.count(distinct tr.tender_id) as amount
    from public.rubrics r
    join public.tender_rubrics tr on tr.rubric_id = r.id
    join recent t on t.id = tr.tender_id
    where r.active
    group by r.slug, r.name, r.display_order
  ), category_options as (
    select c.unspsc_code, c.name, pg_catalog.count(distinct tc.tender_id) as amount
    from public.categories c
    join public.tender_categories tc on tc.category_id = c.id
    join recent t on t.id = tc.tender_id
    group by c.unspsc_code, c.name
  )
  select pg_catalog.jsonb_build_object(
    'rubrics', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'value', slug, 'label', name, 'count', amount) order by display_order)
      from rubric_options
    ), '[]'::jsonb),
    'categories', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'value', unspsc_code, 'label', name || ' · ' || unspsc_code, 'count', amount) order by unspsc_code)
      from category_options
    ), '[]'::jsonb),
    'regions', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('value', region, 'label', region) order by region)
      from (select distinct region from recent where region is not null) x), '[]'::jsonb),
    'communes', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('value', commune, 'label', commune) order by commune)
      from (select distinct commune from recent where commune is not null) x), '[]'::jsonb),
    'organizations', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('value', organization_name, 'label', organization_name) order by organization_name)
      from (select distinct organization_name from recent where organization_name is not null) x), '[]'::jsonb),
    'statuses', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('value', status, 'label', status) order by status)
      from (select distinct status from recent) x), '[]'::jsonb),
    'currencies', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('value', currency, 'label', currency) order by currency)
      from (select distinct currency from recent where currency is not null) x), '[]'::jsonb),
    'tenderTypes', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('value', tender_type, 'label', tender_type) order by tender_type)
      from (select distinct tender_type from recent where tender_type is not null) x), '[]'::jsonb)
  );
$$;

drop function if exists public.get_sync_status();
create function public.get_sync_status()
returns table (
  last_successful_at timestamptz,
  last_full_success_at timestamptz,
  last_attempt_at timestamptz,
  last_finished_at timestamptz,
  status text
)
language sql
stable
security definer
set search_path = ''
as $$
  -- Sólo fechas y estado: nunca mensajes de error, checkpoints ni contadores internos.
  select
    (select sr.finished_at from public.sync_runs sr
      where sr.status in ('success', 'partial') order by sr.finished_at desc nulls last limit 1),
    (select sr.finished_at from public.sync_runs sr
      where sr.status = 'success' order by sr.finished_at desc nulls last limit 1),
    (select sr.started_at from public.sync_runs sr order by sr.started_at desc limit 1),
    (select sr.finished_at from public.sync_runs sr order by sr.started_at desc limit 1),
    coalesce((select sr.status from public.sync_runs sr order by sr.started_at desc limit 1), 'never');
$$;

create or replace function public.get_tender_detail(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'id', t.id, 'external_code', t.external_code, 'title', t.title, 'description', t.description,
    'status', t.status, 'status_code', t.status_code, 'tender_type', t.tender_type,
    'organization_code', t.organization_code, 'organization_name', t.organization_name,
    'region', t.region, 'commune', t.commune, 'published_at', t.published_at,
    'closing_at', t.closing_at, 'estimated_amount', t.estimated_amount,
    'amount_visibility', t.amount_visibility, 'currency', t.currency,
    'official_url', t.official_url, 'enrichment_status', t.enrichment_status,
    'last_synced_at', t.last_synced_at,
    'rubrics', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'slug', r.slug, 'name', r.name, 'matched_code', tr.matched_code) order by r.display_order)
      from public.tender_rubrics tr join public.rubrics r on r.id = tr.rubric_id
      where tr.tender_id = t.id and r.active), '[]'::jsonb),
    'categories', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'code', c.unspsc_code, 'name', c.name) order by c.unspsc_code)
      from public.tender_categories tc join public.categories c on c.id = tc.category_id
      where tc.tender_id = t.id), '[]'::jsonb),
    'items', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', i.id, 'external_item_code', i.external_item_code, 'product_code', i.product_code,
      'product_name', i.product_name, 'description', i.description, 'quantity', i.quantity,
      'unit_of_measure', i.unit_of_measure,
      'category', case when c.id is null then null
        else pg_catalog.jsonb_build_object('code', c.unspsc_code, 'name', c.name) end
    ) order by i.external_item_code nulls last)
      from public.tender_items i left join public.categories c on c.id = i.category_id
      where i.tender_id = t.id), '[]'::jsonb)
  )
  from public.tenders t
  where t.external_code = p_code
    and t.published_at >= public.public_window_start()
    and t.published_at < public.public_window_end();
$$;

-- 9. Permisos de ejecución explícitos. Supabase concede EXECUTE directo a anon/authenticated
--    al crear funciones, así que no basta con revocar a PUBLIC.
revoke all on function public.public_window_start(timestamptz) from public, anon, authenticated;
revoke all on function public.public_window_end(timestamptz) from public, anon, authenticated;
revoke all on function public.is_publicly_visible(timestamptz) from public, anon, authenticated;
revoke all on function public.acquire_sync_lock(text, integer) from public, anon, authenticated;
revoke all on function public.release_sync_lock(text) from public, anon, authenticated;
revoke all on function public.close_orphan_sync_runs(integer) from public, anon, authenticated;
revoke all on function public.ingest_tender(jsonb) from public, anon, authenticated;
revoke all on function public.refresh_tender_rubrics(uuid) from public, anon, authenticated;
revoke all on function public.cleanup_old_tenders(integer, integer) from public, anon, authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.search_tenders(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,integer,integer) from public, anon, authenticated;
revoke all on function public.get_tender_metrics() from public, anon, authenticated;
revoke all on function public.get_filter_options() from public, anon, authenticated;
revoke all on function public.get_sync_status() from public, anon, authenticated;
revoke all on function public.get_tender_detail(text) from public, anon, authenticated;

-- Las políticas RLS evalúan is_publicly_visible con el rol que consulta.
grant execute on function public.public_window_start(timestamptz) to anon, authenticated, service_role;
grant execute on function public.public_window_end(timestamptz) to anon, authenticated, service_role;
grant execute on function public.is_publicly_visible(timestamptz) to anon, authenticated, service_role;

grant execute on function public.search_tenders(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,integer,integer) to anon, authenticated, service_role;
grant execute on function public.get_tender_metrics() to anon, authenticated, service_role;
grant execute on function public.get_filter_options() to anon, authenticated, service_role;
grant execute on function public.get_sync_status() to anon, authenticated, service_role;
grant execute on function public.get_tender_detail(text) to anon, authenticated, service_role;

grant execute on function public.acquire_sync_lock(text, integer) to service_role;
grant execute on function public.release_sync_lock(text) to service_role;
grant execute on function public.close_orphan_sync_runs(integer) to service_role;
grant execute on function public.ingest_tender(jsonb) to service_role;
grant execute on function public.refresh_tender_rubrics(uuid) to service_role;
grant execute on function public.cleanup_old_tenders(integer, integer) to service_role;
