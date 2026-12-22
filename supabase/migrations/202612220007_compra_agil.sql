-- LicitaFoco · Compra Ágil junto a las licitaciones
--
-- Compra Ágil (API v2, `api2.mercadopublico.cl/v2/compra-agil`) se guarda en `public.tenders`
-- para que búsqueda, facetas, agenda, ficha, seguidas y exportación sirvan para ambos mecanismos.
-- El mecanismo se deriva del código oficial: la guía de la API (v3.0, mayo 2026) define el
-- formato "1057539-228-COT26" y ningún código de licitación termina en -COTaa.
--
-- Las búsquedas públicas reciben `p_mechanism` ('licitacion' por defecto, 'compra_agil' o
-- 'todas'): el frontend anterior sigue viendo sólo licitaciones. El pipeline v1 (listado
-- `activas`) deja de considerar las compras ágiles. Compra Ágil tiene retención propia (14 días
-- por defecto) por su volumen (~2.300 al día) y un cursor de sincronización incremental.
--
-- No destructiva: agrega una columna generada, una tabla y parámetros con valor por defecto.
-- Recuperación: ver docs/MIGRATIONS.md.

-- 1. Mecanismo de compra, derivado del código oficial.
alter table public.tenders
  add column if not exists mechanism text generated always as (
    case when external_code ~ '-COT[0-9]{2}$' then 'compra_agil' else 'licitacion' end
  ) stored;
create index if not exists tenders_mechanism_published_idx on public.tenders (mechanism, published_at desc);

-- `updated_at` sólo avanza con cambios de contenido: la columna generada nueva aún no está
-- calculada en el disparador BEFORE, así que se excluye igual que `search_document`.
create or replace function private.set_tender_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_tracking constant text[] := array[
    'updated_at', 'last_synced_at', 'last_enriched_at', 'last_enrichment_attempt_at',
    'next_enrichment_at', 'last_enrichment_error', 'enrichment_attempts', 'search_document', 'mechanism'
  ];
begin
  if (pg_catalog.to_jsonb(new) - v_tracking) is distinct from (pg_catalog.to_jsonb(old) - v_tracking) then
    new.updated_at := pg_catalog.now();
  else
    new.updated_at := old.updated_at;
  end if;
  return new;
end;
$$;
revoke all on function private.set_tender_updated_at() from public, anon, authenticated;

-- 2. Enlace oficial: las compras ágiles usan la ficha del buscador de Mercado Público.
alter table public.tenders drop constraint if exists tenders_official_url_check;
alter table public.tenders add constraint tenders_official_url_check check (
  official_url is null
  or official_url like 'https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?idlicitacion=%'
  or (external_code ~ '-COT[0-9]{2}$' and official_url like 'https://buscador.mercadopublico.cl/ficha?code=%')
);

-- 3. Cursor de sincronización incremental por fuente (sólo el ETL).
create table if not exists public.source_cursors (
  source text primary key check (source in ('compra_agil')),
  synced_until timestamptz,
  last_success_at timestamptz,
  -- Última foto completa de las compras ágiles publicadas (respaldo diario del incremental).
  last_snapshot_at timestamptz,
  last_error text check (last_error is null or char_length(last_error) <= 1000),
  updated_at timestamptz not null default now()
);
alter table public.source_cursors enable row level security;
revoke all on table public.source_cursors from public, anon, authenticated;
grant select, insert, update on table public.source_cursors to service_role;

-- Cada ejecución del ETL registra su fuente. El estado público de sincronización (indicador de
-- la cabecera) sigue midiendo sólo las licitaciones: una sincronización de Compra Ágil exitosa no
-- debe ocultar que la de licitaciones está atrasada.
alter table public.sync_runs add column if not exists source text not null default 'licitaciones';
alter table public.sync_runs drop constraint if exists sync_runs_source_check;
alter table public.sync_runs add constraint sync_runs_source_check
  check (source in ('licitaciones', 'compra_agil'));

create or replace function public.get_sync_status()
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
      where sr.source = 'licitaciones' and sr.status in ('success', 'partial')
      order by sr.finished_at desc nulls last limit 1),
    (select sr.finished_at from public.sync_runs sr
      where sr.source = 'licitaciones' and sr.status = 'success'
      order by sr.finished_at desc nulls last limit 1),
    (select sr.started_at from public.sync_runs sr
      where sr.source = 'licitaciones' order by sr.started_at desc limit 1),
    (select sr.finished_at from public.sync_runs sr
      where sr.source = 'licitaciones' order by sr.started_at desc limit 1),
    coalesce((select sr.status from public.sync_runs sr
      where sr.source = 'licitaciones' order by sr.started_at desc limit 1), 'never');
$$;

-- 4. Predicados y núcleo de búsqueda con mecanismo. Cambia la firma, así que se recrean.
drop function if exists public.search_tenders(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,boolean,timestamptz,text,integer,integer);
drop function if exists public.export_tenders(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,boolean,timestamptz,text);
drop function if exists public.search_facets(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,boolean,timestamptz);
drop function if exists private.tender_search(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,boolean,timestamptz,text,integer,integer,integer);
drop function if exists private.tender_matches(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,boolean,timestamptz);

create function private.tender_matches(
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
  p_vigencia text,
  p_with_amount boolean,
  p_seen_after timestamptz,
  p_mechanism text
)
returns table (id uuid)
language sql
stable
set search_path = ''
as $$
  with params as (
    select
      nullif(btrim(left(p_q, 200)), '') as q,
      case when nullif(btrim(p_q), '') is not null
        then pg_catalog.websearch_to_tsquery('public.es_unaccent', left(p_q, 200)) end as query,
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
      ((pg_catalog.timezone('America/Santiago', now()))::date + 1)::timestamp at time zone 'America/Santiago' as today_end,
      -- D-11: los montos sólo se comparan dentro de una moneda (CLP si no se eligió otra).
      case
        when p_currency is not null then upper(p_currency)
        when p_min_amount is not null or p_max_amount is not null then 'CLP'
      end as amount_currency
  )
  select t.id
  from public.tenders t
  cross join params pr
  where t.published_at >= pr.pub_from
    and t.published_at < pr.pub_to
    and (
      pr.q is null
      or (pg_catalog.numnode(pr.query) > 0 and t.search_document @@ pr.query)
      or (pr.q ~* '^[0-9]+-[0-9]+-[a-z0-9]+$' and t.external_code ilike pr.q || '%')
      or (pg_catalog.numnode(pr.query) = 0 and extensions.unaccent(pg_catalog.lower(t.title)) like private.like_pattern(pr.q))
    )
    and (p_code is null or t.external_code ilike private.like_pattern(p_code))
    and (p_region is null or t.region = p_region)
    and (p_commune is null or t.commune = p_commune)
    and (p_organization is null or t.organization_code = p_organization or t.organization_name = p_organization)
    and (p_status is null or pg_catalog.lower(t.status) = pg_catalog.lower(p_status))
    and (pr.amount_currency is null or t.currency = pr.amount_currency)
    and (p_min_amount is null or t.estimated_amount >= p_min_amount)
    and (p_max_amount is null or t.estimated_amount <= p_max_amount)
    and (p_with_amount is not true or t.estimated_amount is not null)
    and (p_tender_type is null or t.tender_type = upper(p_tender_type))
    and (pr.close_from is null or t.closing_at >= pr.close_from)
    and (pr.close_to is null or t.closing_at < pr.close_to)
    and (p_seen_after is null or t.created_at > p_seen_after)
    -- Mecanismo: 'licitacion' o 'compra_agil'; cualquier otro valor ('todas', null) no filtra.
    and (p_mechanism is null or p_mechanism not in ('licitacion', 'compra_agil') or t.mechanism = p_mechanism)
    and (
      p_vigencia is null
      or (p_vigencia = 'abiertas' and t.status_code = 5 and (t.closing_at is null or t.closing_at > now()))
      or (p_vigencia = 'cierran-hoy' and t.status_code = 5 and t.closing_at > now() and t.closing_at < pr.today_end)
      or (p_vigencia = 'cierran-48h' and t.status_code = 5 and t.closing_at > now()
          and t.closing_at <= now() + interval '48 hours')
    )
    and (p_rubric is null or exists (
      select 1 from public.tender_rubrics tr
      join public.rubrics r on r.id = tr.rubric_id
      where tr.tender_id = t.id and r.slug = p_rubric
    ))
    and (p_category is null or exists (
      select 1 from public.tender_categories tc
      join public.categories c on c.id = tc.category_id
      where tc.tender_id = t.id and c.unspsc_code like p_category || '%'
    ));
$$;

create function private.tender_search(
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
  p_vigencia text,
  p_with_amount boolean,
  p_seen_after timestamptz,
  p_sort text,
  p_page integer,
  p_page_size integer,
  p_max_page_size integer,
  p_mechanism text
)
returns table (
  id uuid, external_code text, title text, description text, status text, status_code integer,
  tender_type text, organization_code text, organization_name text, region text, commune text,
  published_at timestamptz, closing_at timestamptz, estimated_amount numeric,
  amount_visibility smallint, currency text, official_url text, enrichment_status text,
  last_synced_at timestamptz, first_seen_at timestamptz, rubrics jsonb, categories jsonb,
  recent_events jsonb, snippet text, matched_fields text[], rank real, total_count bigint
)
language sql
stable
set search_path = ''
as $$
  with params as (
    select
      nullif(btrim(left(p_q, 200)), '') as q,
      case when nullif(btrim(p_q), '') is not null
        then pg_catalog.websearch_to_tsquery('public.es_unaccent', left(p_q, 200)) end as query,
      case
        when p_currency is not null then upper(p_currency)
        when p_min_amount is not null or p_max_amount is not null then 'CLP'
      end as amount_currency,
      least(greatest(coalesce(p_page_size, 25), 1), p_max_page_size) as page_size,
      least(greatest(coalesce(p_page, 1), 1), 1000) as page
  ), filtered as (
    select t.*,
      case when pr.query is not null and pg_catalog.numnode(pr.query) > 0
        then pg_catalog.ts_rank_cd(t.search_document, pr.query, 32) else 0 end as relevance
    from private.tender_matches(
      p_q, p_code, p_rubric, p_category, p_region, p_commune, p_organization, p_status,
      p_min_amount, p_max_amount, p_currency, p_tender_type, p_published_from, p_published_to,
      p_closing_from, p_closing_to, p_vigencia, p_with_amount, p_seen_after, p_mechanism
    ) m
    join public.tenders t on t.id = m.id
    cross join params pr
  ), paged as (
    select f.*, pg_catalog.count(*) over () as row_count
    from filtered f
    cross join params pr
    order by
      case when p_sort = 'relevance' and pr.q is not null then f.relevance end desc nulls last,
      -- F-2: primero los plazos vigentes, luego sin fecha y al final los vencidos.
      case when p_sort = 'closing' then
        case when f.closing_at > now() then 0 when f.closing_at is null then 1 else 2 end
      end asc,
      case when p_sort = 'closing' and f.closing_at > now() then f.closing_at end asc,
      case when p_sort = 'closing' then f.closing_at end desc nulls last,
      case when p_sort in ('amount_desc', 'amount_asc') then
        (f.currency is not distinct from coalesce(pr.amount_currency, 'CLP'))
      end desc,
      case when p_sort in ('amount_desc', 'amount_asc') then f.currency end asc,
      case when p_sort = 'amount_desc' then f.estimated_amount end desc nulls last,
      case when p_sort = 'amount_asc' then f.estimated_amount end asc nulls last,
      f.published_at desc,
      f.external_code asc
    limit (select page_size from params)
    offset ((select page from params) - 1) * (select page_size from params)
  )
  select
    p.id, p.external_code, p.title, p.description, p.status, p.status_code, p.tender_type,
    p.organization_code, p.organization_name, p.region, p.commune, p.published_at, p.closing_at,
    p.estimated_amount, p.amount_visibility, p.currency, p.official_url, p.enrichment_status,
    p.last_synced_at, p.created_at,
    private.tender_rubrics_json(p.id),
    private.tender_categories_json(p.id),
    private.tender_recent_events_json(p.id),
    case when pr.query is not null and pg_catalog.numnode(pr.query) > 0 then
      -- El extracto sale del campo que coincidió (descripción y luego productos), para que la
      -- coincidencia quede marcada; si sólo coincidió el nombre, se muestra la descripción.
      pg_catalog.ts_headline('public.es_unaccent',
        case
          when to_tsvector('public.es_unaccent'::regconfig, left(coalesce(p.description, ''), 20000)) @@ pr.query
            then left(p.description, 4000)
          when to_tsvector('public.es_unaccent'::regconfig, coalesce(p.items_text, '')) @@ pr.query
            then left(p.items_text, 4000)
          else coalesce(nullif(left(p.description, 4000), ''), nullif(left(p.items_text, 4000), ''), p.title)
        end,
        pr.query,
        'StartSel=' || pg_catalog.chr(2) || ', StopSel=' || pg_catalog.chr(3) ||
          ', MaxWords=32, MinWords=12, MaxFragments=2, FragmentDelimiter=" … "')
    end,
    case when pr.query is not null and pg_catalog.numnode(pr.query) > 0 then
      pg_catalog.array_remove(array[
        case when to_tsvector('public.es_unaccent'::regconfig, p.title) @@ pr.query then 'title' end,
        case when to_tsvector('public.es_unaccent'::regconfig, coalesce(p.items_text, '')) @@ pr.query then 'items' end,
        case when to_tsvector('public.es_unaccent'::regconfig, left(coalesce(p.description, ''), 20000)) @@ pr.query then 'description' end,
        case when to_tsvector('public.es_unaccent'::regconfig, coalesce(p.organization_name, '')) @@ pr.query then 'organization' end
      ], null)
    end,
    p.relevance::real,
    p.row_count
  from paged p
  cross join params pr
  order by
    case when p_sort = 'relevance' and pr.q is not null then p.relevance end desc nulls last,
    case when p_sort = 'closing' then
      case when p.closing_at > now() then 0 when p.closing_at is null then 1 else 2 end
    end asc,
    case when p_sort = 'closing' and p.closing_at > now() then p.closing_at end asc,
    case when p_sort = 'closing' then p.closing_at end desc nulls last,
    case when p_sort in ('amount_desc', 'amount_asc') then
      (p.currency is not distinct from coalesce(pr.amount_currency, 'CLP'))
    end desc,
    case when p_sort in ('amount_desc', 'amount_asc') then p.currency end asc,
    case when p_sort = 'amount_desc' then p.estimated_amount end desc nulls last,
    case when p_sort = 'amount_asc' then p.estimated_amount end asc nulls last,
    p.published_at desc,
    p.external_code asc;
$$;

-- Facetas, ahora también por mecanismo (contado sin su propio filtro).
create function public.search_facets(
  p_q text default null,
  p_code text default null,
  p_rubric text default null,
  p_category text default null,
  p_region text default null,
  p_commune text default null,
  p_organization text default null,
  p_status text default null,
  p_min_amount numeric default null,
  p_max_amount numeric default null,
  p_currency text default null,
  p_tender_type text default null,
  p_published_from date default null,
  p_published_to date default null,
  p_closing_from date default null,
  p_closing_to date default null,
  p_vigencia text default null,
  p_with_amount boolean default null,
  p_seen_after timestamptz default null,
  p_mechanism text default 'licitacion'
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with today as (
    select (pg_catalog.timezone('America/Santiago', now()))::date as d
  ), days as (
    select
      (today.d + g) as day,
      ((today.d + g)::timestamp at time zone 'America/Santiago') as starts_at,
      ((today.d + g + 1)::timestamp at time zone 'America/Santiago') as ends_at
    from today, pg_catalog.generate_series(0, 13) g
  ), without_closing as (
    select t.closing_at
    from private.tender_matches(
      p_q, p_code, p_rubric, p_category, p_region, p_commune, p_organization, p_status,
      p_min_amount, p_max_amount, p_currency, p_tender_type, p_published_from, p_published_to,
      null, null, p_vigencia, p_with_amount, p_seen_after, p_mechanism
    ) m
    join public.tenders t on t.id = m.id
  ), without_region as (
    select t.region
    from private.tender_matches(
      p_q, p_code, p_rubric, p_category, null, null, p_organization, p_status,
      p_min_amount, p_max_amount, p_currency, p_tender_type, p_published_from, p_published_to,
      p_closing_from, p_closing_to, p_vigencia, p_with_amount, p_seen_after, p_mechanism
    ) m
    join public.tenders t on t.id = m.id
  ), without_rubric as (
    select m.id
    from private.tender_matches(
      p_q, p_code, null, p_category, p_region, p_commune, p_organization, p_status,
      p_min_amount, p_max_amount, p_currency, p_tender_type, p_published_from, p_published_to,
      p_closing_from, p_closing_to, p_vigencia, p_with_amount, p_seen_after, p_mechanism
    ) m
  ), without_type as (
    select t.tender_type
    from private.tender_matches(
      p_q, p_code, p_rubric, p_category, p_region, p_commune, p_organization, p_status,
      p_min_amount, p_max_amount, p_currency, null, p_published_from, p_published_to,
      p_closing_from, p_closing_to, p_vigencia, p_with_amount, p_seen_after, p_mechanism
    ) m
    join public.tenders t on t.id = m.id
  ), without_mechanism as (
    select t.mechanism
    from private.tender_matches(
      p_q, p_code, p_rubric, p_category, p_region, p_commune, p_organization, p_status,
      p_min_amount, p_max_amount, p_currency, p_tender_type, p_published_from, p_published_to,
      p_closing_from, p_closing_to, p_vigencia, p_with_amount, p_seen_after, 'todas'
    ) m
    join public.tenders t on t.id = m.id
  )
  select pg_catalog.jsonb_build_object(
    'mechanisms', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('value', x.mechanism, 'count', x.total) order by x.mechanism)
      from (
        select w.mechanism, pg_catalog.count(*) as total
        from without_mechanism w
        group by w.mechanism
      ) x
    ), '[]'::jsonb),
    'total', (
      select pg_catalog.count(*)
      from private.tender_matches(
        p_q, p_code, p_rubric, p_category, p_region, p_commune, p_organization, p_status,
        p_min_amount, p_max_amount, p_currency, p_tender_type, p_published_from, p_published_to,
        p_closing_from, p_closing_to, p_vigencia, p_with_amount, p_seen_after, p_mechanism
      )
    ),
    'closing_days', (
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('date', x.day::text, 'count', x.total) order by x.day)
      from (
        select d.day, pg_catalog.count(w.closing_at) as total
        from days d
        left join without_closing w on w.closing_at >= d.starts_at and w.closing_at < d.ends_at
        group by d.day
      ) x
    ),
    'closing_later', (
      select pg_catalog.count(*) from without_closing w
      where w.closing_at >= (select pg_catalog.max(d.ends_at) from days d)
    ),
    'regions', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('value', x.region, 'count', x.total) order by x.total desc, x.region)
      from (
        select w.region, pg_catalog.count(*) as total
        from without_region w
        where w.region is not null
        group by w.region
      ) x
    ), '[]'::jsonb),
    'rubrics', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object('value', x.slug, 'label', x.name, 'count', x.total)
        order by x.total desc, x.display_order, x.name
      )
      from (
        select r.slug, r.name, r.display_order, pg_catalog.count(*) as total
        from without_rubric w
        join public.tender_rubrics tr on tr.tender_id = w.id
        join public.rubrics r on r.id = tr.rubric_id
        where r.active
        group by r.slug, r.name, r.display_order
      ) x
    ), '[]'::jsonb),
    'tender_types', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('value', x.tender_type, 'count', x.total) order by x.total desc, x.tender_type)
      from (
        select w.tender_type, pg_catalog.count(*) as total
        from without_type w
        where w.tender_type is not null
        group by w.tender_type
      ) x
    ), '[]'::jsonb)
  );
$$;
-- 5. API pública: mismos parámetros que antes más `p_mechanism` ('licitacion' por defecto).
create function public.search_tenders(
  p_q text default null,
  p_code text default null,
  p_rubric text default null,
  p_category text default null,
  p_region text default null,
  p_commune text default null,
  p_organization text default null,
  p_status text default null,
  p_min_amount numeric default null,
  p_max_amount numeric default null,
  p_currency text default null,
  p_tender_type text default null,
  p_published_from date default null,
  p_published_to date default null,
  p_closing_from date default null,
  p_closing_to date default null,
  p_vigencia text default null,
  p_with_amount boolean default null,
  p_seen_after timestamptz default null,
  p_sort text default 'recent',
  p_page integer default 1,
  p_page_size integer default 25,
  p_mechanism text default 'licitacion'
)
returns table (
  id uuid, external_code text, title text, status text, status_code integer,
  tender_type text, organization_code text, organization_name text, region text, commune text,
  published_at timestamptz, closing_at timestamptz, estimated_amount numeric,
  amount_visibility smallint, currency text, official_url text, enrichment_status text,
  last_synced_at timestamptz, first_seen_at timestamptz, rubrics jsonb, categories jsonb,
  recent_events jsonb, snippet text, matched_fields text[], rank real, total_count bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.external_code, s.title, s.status, s.status_code, s.tender_type,
    s.organization_code, s.organization_name, s.region, s.commune, s.published_at, s.closing_at,
    s.estimated_amount, s.amount_visibility, s.currency, s.official_url, s.enrichment_status,
    s.last_synced_at, s.first_seen_at, s.rubrics, s.categories, s.recent_events, s.snippet,
    s.matched_fields, s.rank, s.total_count
  from private.tender_search(
    p_q, p_code, p_rubric, p_category, p_region, p_commune, p_organization, p_status,
    p_min_amount, p_max_amount, p_currency, p_tender_type, p_published_from, p_published_to,
    p_closing_from, p_closing_to, p_vigencia, p_with_amount, p_seen_after, p_sort, p_page,
    p_page_size, 50, p_mechanism
  ) s;
$$;

create function public.export_tenders(
  p_q text default null,
  p_code text default null,
  p_rubric text default null,
  p_category text default null,
  p_region text default null,
  p_commune text default null,
  p_organization text default null,
  p_status text default null,
  p_min_amount numeric default null,
  p_max_amount numeric default null,
  p_currency text default null,
  p_tender_type text default null,
  p_published_from date default null,
  p_published_to date default null,
  p_closing_from date default null,
  p_closing_to date default null,
  p_vigencia text default null,
  p_with_amount boolean default null,
  p_seen_after timestamptz default null,
  p_sort text default 'recent',
  p_mechanism text default 'licitacion'
)
returns table (
  external_code text, title text, status text, tender_type text, organization_name text,
  region text, commune text, published_at timestamptz, closing_at timestamptz,
  estimated_amount numeric, currency text, amount_visibility smallint, rubrics text,
  official_url text, total_count bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.external_code, s.title, s.status, s.tender_type, s.organization_name, s.region, s.commune,
    s.published_at, s.closing_at, s.estimated_amount, s.currency, s.amount_visibility,
    (select pg_catalog.string_agg(r->>'name', ' | ') from pg_catalog.jsonb_array_elements(s.rubrics) r),
    s.official_url, s.total_count
  from private.tender_search(
    p_q, p_code, p_rubric, p_category, p_region, p_commune, p_organization, p_status,
    p_min_amount, p_max_amount, p_currency, p_tender_type, p_published_from, p_published_to,
    p_closing_from, p_closing_to, p_vigencia, p_with_amount, p_seen_after,
    case when p_sort = 'relevance' and p_q is null then 'recent' else p_sort end, 1, 1000, 1000, p_mechanism
  ) s;
$$;

-- 6. Métricas de la ventana por mecanismo ('licitacion' por defecto, como antes).
drop function if exists public.get_tender_metrics();
create function public.get_tender_metrics(p_mechanism text default 'licitacion')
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
      and (p_mechanism is null or p_mechanism not in ('licitacion', 'compra_agil') or t.mechanism = p_mechanism)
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

-- 7. El listado `activas` de la API v1 sólo trae licitaciones: las compras ágiles abiertas no
--    deben marcarse como desaparecidas ni pedirse a la v1.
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
  where t.status_code = 5 and t.published_at >= public.public_window_start() and t.mechanism = 'licitacion';

  if v_received < 50 or v_received < v_open_known / 2 then
    return pg_catalog.jsonb_build_object('received', v_received, 'open_known', v_open_known,
      'marked', 0, 'skipped', true);
  end if;

  with active as (
    select distinct x.code from pg_catalog.unnest(p_active_codes) as x(code)
  ), marked as (
    update public.tenders t set next_enrichment_at = now()
    where t.status_code = 5
      and t.mechanism = 'licitacion'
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

-- 8. Retención propia de Compra Ágil (por publicación; sin fecha, por creación).
create or replace function public.cleanup_compras_agiles(p_retention_days integer default 14)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_deleted bigint;
begin
  if p_retention_days < 8 or p_retention_days > 365 then
    raise exception 'p_retention_days debe estar entre 8 y 365';
  end if;
  delete from public.tenders t
  where t.mechanism = 'compra_agil'
    and coalesce(t.published_at, t.created_at) < now() - pg_catalog.make_interval(days => p_retention_days);
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

-- 9. Permisos: anon y authenticated sólo ejecutan las RPC públicas de búsqueda.
revoke all on function private.tender_matches(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,boolean,timestamptz,text) from public, anon, authenticated;
revoke all on function private.tender_search(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,boolean,timestamptz,text,integer,integer,integer,text) from public, anon, authenticated;
revoke all on function public.search_tenders(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,boolean,timestamptz,text,integer,integer,text) from public, anon, authenticated;
revoke all on function public.export_tenders(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,boolean,timestamptz,text,text) from public, anon, authenticated;
revoke all on function public.search_facets(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,boolean,timestamptz,text) from public, anon, authenticated;
revoke all on function public.get_tender_metrics(text) from public, anon, authenticated;
revoke all on function public.mark_vanished_tenders(text[], integer) from public, anon, authenticated;
revoke all on function public.cleanup_compras_agiles(integer) from public, anon, authenticated;

grant execute on function public.search_tenders(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,boolean,timestamptz,text,integer,integer,text) to anon, authenticated, service_role;
grant execute on function public.export_tenders(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,boolean,timestamptz,text,text) to anon, authenticated, service_role;
grant execute on function public.search_facets(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,boolean,timestamptz,text) to anon, authenticated, service_role;
grant execute on function public.get_tender_metrics(text) to anon, authenticated, service_role;
grant execute on function public.mark_vanished_tenders(text[], integer) to service_role;
grant execute on function public.cleanup_compras_agiles(integer) to service_role;
