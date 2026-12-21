-- LicitaFoco · Fase 1 · Búsqueda en español y API pública ampliada (D-9, D-10, Q-1 a Q-4, G-1, G-6).
--
-- Objetivo: búsqueda de texto completo en español sin acentos (construccion = construcción),
-- con frases ("aseo industrial"), exclusiones (-arriendo), relevancia ponderada (título e ítems
-- primero), extracto y "por qué aparece"; filtros de vigencia y monto informado; RPC acotadas para
-- seguidas (máx. 100 códigos), sugerencias de filtros bajo demanda, similares, sitemap y CSV
-- (máx. 1.000 filas). Todo sin servicios externos.
-- Depende de: 202612210002_change_detection.sql (items_text, tender_events).
-- Impacto: reemplaza la columna generada search_document (reescribe la tabla tenders una vez) y su
-- índice GIN; reemplaza search_tenders (nueva firma) y get_tender_detail/get_filter_options.
-- Recuperación: ver docs/MIGRATIONS.md.

create extension if not exists unaccent with schema extensions;

-- 1. Configuración de texto en español que ignora acentos.
do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_ts_config c
    join pg_catalog.pg_namespace n on n.oid = c.cfgnamespace
    where n.nspname = 'public' and c.cfgname = 'es_unaccent'
  ) then
    create text search configuration public.es_unaccent (copy = pg_catalog.spanish);
    alter text search configuration public.es_unaccent
      alter mapping for hword, hword_part, word with extensions.unaccent, pg_catalog.spanish_stem;
  end if;
end;
$$;

-- 2. Documento de búsqueda ponderado: A título, B ítems, C descripción, D organismo y código.
alter table public.tenders drop column if exists search_document;
alter table public.tenders add column search_document tsvector generated always as (
  setweight(to_tsvector('public.es_unaccent'::regconfig, coalesce(title, '')), 'A') ||
  setweight(to_tsvector('public.es_unaccent'::regconfig, coalesce(items_text, '')), 'B') ||
  setweight(to_tsvector('public.es_unaccent'::regconfig, left(coalesce(description, ''), 20000)), 'C') ||
  setweight(to_tsvector('public.es_unaccent'::regconfig,
    coalesce(organization_name, '') || ' ' || coalesce(external_code, '')), 'D')
) stored;
create index if not exists tenders_search_idx on public.tenders using gin (search_document);
create index if not exists tenders_organization_code_idx on public.tenders (organization_code);
create index if not exists tenders_created_at_idx on public.tenders (created_at desc);

-- 3. Piezas internas compartidas por las RPC públicas (no expuestas: esquema private).
create or replace function private.tender_rubrics_json(p_tender_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'slug', r.slug, 'name', r.name, 'matched_code', tr.matched_code) order by r.display_order), '[]'::jsonb)
  from public.tender_rubrics tr
  join public.rubrics r on r.id = tr.rubric_id
  where tr.tender_id = p_tender_id and r.active;
$$;

create or replace function private.tender_categories_json(p_tender_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('code', c.unspsc_code, 'name', c.name)
    order by c.unspsc_code), '[]'::jsonb)
  from public.tender_categories tc
  join public.categories c on c.id = tc.category_id
  where tc.tender_id = p_tender_id;
$$;

-- Eventos de los últimos 7 días, uno por tipo (el más reciente), para insignias del listado.
create or replace function private.tender_recent_events_json(p_tender_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'kind', e.kind, 'detected_at', e.detected_at) order by e.detected_at desc), '[]'::jsonb)
  from (
    select distinct on (ev.kind) ev.kind, ev.detected_at
    from public.tender_events ev
    where ev.tender_id = p_tender_id and ev.detected_at > now() - interval '7 days'
    order by ev.kind, ev.detected_at desc
  ) e;
$$;

create or replace function private.like_pattern(p_text text)
returns text
language sql
stable
set search_path = ''
as $$
  select '%' || pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(
    extensions.unaccent(pg_catalog.lower(left(btrim(p_text), 80))), '\', '\\'), '%', '\%'), '_', '\_') || '%';
$$;

-- Núcleo de búsqueda: filtros validados, ventana pública impuesta y tope de filas por llamador.
create or replace function private.tender_search(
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
  p_max_page_size integer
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
      end as amount_currency,
      least(greatest(coalesce(p_page_size, 25), 1), p_max_page_size) as page_size,
      least(greatest(coalesce(p_page, 1), 1), 1000) as page
  ), filtered as (
    select t.*,
      case when pr.query is not null and pg_catalog.numnode(pr.query) > 0
        then pg_catalog.ts_rank_cd(t.search_document, pr.query, 32) else 0 end as relevance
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
      ))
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
      pg_catalog.ts_headline('public.es_unaccent',
        coalesce(nullif(left(p.description, 4000), ''), nullif(left(p.items_text, 4000), ''), p.title),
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

-- 4. Búsqueda pública (máx. 50 por página). No entrega la descripción completa (F-15).
drop function if exists public.search_tenders(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,integer,integer);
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
  p_page_size integer default 25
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
    p_page_size, 50
  ) s;
$$;

-- 5. Exportación CSV (G-6): mismos filtros, máximo 1.000 filas, sin columnas internas.
create or replace function public.export_tenders(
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
  p_sort text default 'recent'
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
    case when p_sort = 'relevance' and p_q is null then 'recent' else p_sort end, 1, 1000, 1000
  ) s;
$$;

-- 6. Licitaciones seguidas (G-1): hasta 100 códigos, sólo dentro de la ventana pública.
create or replace function public.get_tenders_by_codes(p_codes text[])
returns table (
  id uuid, external_code text, title text, status text, status_code integer,
  tender_type text, organization_code text, organization_name text, region text, commune text,
  published_at timestamptz, closing_at timestamptz, estimated_amount numeric,
  amount_visibility smallint, currency text, official_url text, enrichment_status text,
  last_synced_at timestamptz, first_seen_at timestamptz, rubrics jsonb, categories jsonb,
  recent_events jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, t.external_code, t.title, t.status, t.status_code, t.tender_type,
    t.organization_code, t.organization_name, t.region, t.commune, t.published_at, t.closing_at,
    t.estimated_amount, t.amount_visibility, t.currency, t.official_url, t.enrichment_status,
    t.last_synced_at, t.created_at,
    private.tender_rubrics_json(t.id), private.tender_categories_json(t.id),
    private.tender_recent_events_json(t.id)
  from public.tenders t
  where t.external_code = any((p_codes)[1:100])
    and t.published_at >= public.public_window_start()
    and t.published_at < public.public_window_end()
  order by t.closing_at asc nulls last, t.external_code;
$$;

-- 7. Licitaciones similares abiertas (§6.4): comparten categoría UNSPSC o área.
create or replace function public.get_similar_tenders(p_code text, p_limit integer default 4)
returns table (
  external_code text, title text, organization_name text, region text, closing_at timestamptz,
  estimated_amount numeric, amount_visibility smallint, currency text, shared_categories bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with base as (
    select t.id from public.tenders t
    where t.external_code = p_code
      and t.published_at >= public.public_window_start()
      and t.published_at < public.public_window_end()
  ), base_categories as (
    select tc.category_id from public.tender_categories tc where tc.tender_id = (select id from base)
  ), base_rubrics as (
    select tr.rubric_id from public.tender_rubrics tr where tr.tender_id = (select id from base)
  )
  select t.external_code, t.title, t.organization_name, t.region, t.closing_at,
    t.estimated_amount, t.amount_visibility, t.currency,
    (select pg_catalog.count(*) from public.tender_categories tc
      where tc.tender_id = t.id and tc.category_id in (select category_id from base_categories)) as shared
  from public.tenders t
  where exists (select 1 from base)
    and t.id <> (select id from base)
    and t.published_at >= public.public_window_start()
    and t.published_at < public.public_window_end()
    and t.status_code = 5
    and (t.closing_at is null or t.closing_at > now())
    and (
      exists (select 1 from public.tender_categories tc
        where tc.tender_id = t.id and tc.category_id in (select category_id from base_categories))
      or exists (select 1 from public.tender_rubrics tr
        where tr.tender_id = t.id and tr.rubric_id in (select rubric_id from base_rubrics))
    )
  order by shared desc, t.closing_at asc nulls last, t.external_code
  limit least(greatest(coalesce(p_limit, 4), 1), 10);
$$;

-- 8. Sugerencias de filtros bajo demanda (UX-4, §5.6): nunca el catálogo completo.
create or replace function public.get_filter_suggestions(
  p_kind text,
  p_q text default null,
  p_region text default null,
  p_value text default null,
  p_limit integer default 10
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with recent as (
    select t.id, t.organization_code, t.organization_name, t.region, t.commune
    from public.tenders t
    where t.published_at >= public.public_window_start()
      and t.published_at < public.public_window_end()
  ), options as (
    select coalesce(r.organization_code, r.organization_name) as value, r.organization_name as label,
      pg_catalog.count(*) as amount
    from recent r
    where p_kind = 'organismo' and r.organization_name is not null
    group by 1, 2
    union all
    select r.commune, r.commune, pg_catalog.count(*)
    from recent r
    where p_kind = 'comuna' and r.commune is not null and (p_region is null or r.region = p_region)
    group by 1, 2
    union all
    select c.unspsc_code, c.name || ' · ' || c.unspsc_code, pg_catalog.count(distinct tc.tender_id)
    from public.categories c
    join public.tender_categories tc on tc.category_id = c.id
    join recent r on r.id = tc.tender_id
    where p_kind = 'categoria'
    group by c.unspsc_code, c.name
  ), matched as (
    select o.value, o.label, o.amount
    from options o
    where (p_value is null or o.value = p_value)
      and (p_q is null or btrim(p_q) = ''
        or extensions.unaccent(pg_catalog.lower(o.label)) like private.like_pattern(p_q))
    order by o.amount desc, o.label
    limit least(greatest(coalesce(p_limit, 10), 1), 20)
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'value', m.value, 'label', m.label, 'count', m.amount)), '[]'::jsonb)
  from matched m;
$$;

-- 9. Opciones pequeñas para el formulario (los catálogos grandes van por sugerencias).
create or replace function public.get_filter_options()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with recent as (
    select t.id, t.region, t.status, t.currency, t.tender_type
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
  )
  select pg_catalog.jsonb_build_object(
    'rubrics', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'value', slug, 'label', name, 'count', amount) order by display_order) from rubric_options), '[]'::jsonb),
    'categories', '[]'::jsonb,
    'regions', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('value', region, 'label', region, 'count', amount) order by region)
      from (select region, pg_catalog.count(*) as amount from recent where region is not null group by region) x), '[]'::jsonb),
    'communes', '[]'::jsonb,
    'organizations', '[]'::jsonb,
    'statuses', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('value', status, 'label', status, 'count', amount) order by status)
      from (select status, pg_catalog.count(*) as amount from recent group by status) x), '[]'::jsonb),
    'currencies', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('value', currency, 'label', currency, 'count', amount) order by currency)
      from (select currency, pg_catalog.count(*) as amount from recent where currency is not null group by currency) x), '[]'::jsonb),
    'tenderTypes', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('value', tender_type, 'label', tender_type, 'count', amount) order by tender_type)
      from (select tender_type, pg_catalog.count(*) as amount from recent where tender_type is not null group by tender_type) x), '[]'::jsonb)
  );
$$;

-- 10. Detalle con fechas clave, condiciones, adjudicación y cambios detectados (§6.4).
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
    'last_synced_at', t.last_synced_at, 'first_seen_at', t.created_at,
    'key_dates', t.key_dates, 'conditions', t.conditions, 'award', t.award,
    'rubrics', private.tender_rubrics_json(t.id),
    'categories', private.tender_categories_json(t.id),
    'items', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', i.id, 'external_item_code', i.external_item_code, 'product_code', i.product_code,
      'product_name', i.product_name, 'description', i.description, 'quantity', i.quantity,
      'unit_of_measure', i.unit_of_measure,
      'category', case when c.id is null then null
        else pg_catalog.jsonb_build_object('code', c.unspsc_code, 'name', c.name) end
    ) order by i.external_item_code nulls last)
      from public.tender_items i left join public.categories c on c.id = i.category_id
      where i.tender_id = t.id), '[]'::jsonb),
    'events', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'kind', e.kind, 'field', e.field, 'old_value', e.old_value, 'new_value', e.new_value,
      'detected_at', e.detected_at, 'source', e.source) order by e.detected_at desc)
      from (select * from public.tender_events ev where ev.tender_id = t.id
        order by ev.detected_at desc limit 50) e), '[]'::jsonb)
  )
  from public.tenders t
  where t.external_code = p_code
    and t.published_at >= public.public_window_start()
    and t.published_at < public.public_window_end();
$$;

-- 11. Sitemap dinámico (SEO): sólo códigos visibles y su última modificación conocida.
create or replace function public.get_sitemap_entries()
returns table (external_code text, last_modified timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select t.external_code,
    greatest(t.published_at, coalesce((select pg_catalog.max(e.detected_at) from public.tender_events e
      where e.tender_id = t.id), t.published_at))
  from public.tenders t
  where t.published_at >= public.public_window_start()
    and t.published_at < public.public_window_end()
  order by t.published_at desc
  limit 5000;
$$;

-- 12. Permisos explícitos.
revoke all on function private.tender_rubrics_json(uuid) from public;
revoke all on function private.tender_categories_json(uuid) from public;
revoke all on function private.tender_recent_events_json(uuid) from public;
revoke all on function private.like_pattern(text) from public;
revoke all on function private.tender_search(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,boolean,timestamptz,text,integer,integer,integer) from public;

revoke all on function public.search_tenders(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,boolean,timestamptz,text,integer,integer) from public, anon, authenticated;
revoke all on function public.export_tenders(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,boolean,timestamptz,text) from public, anon, authenticated;
revoke all on function public.get_tenders_by_codes(text[]) from public, anon, authenticated;
revoke all on function public.get_similar_tenders(text, integer) from public, anon, authenticated;
revoke all on function public.get_filter_suggestions(text, text, text, text, integer) from public, anon, authenticated;
revoke all on function public.get_filter_options() from public, anon, authenticated;
revoke all on function public.get_tender_detail(text) from public, anon, authenticated;
revoke all on function public.get_sitemap_entries() from public, anon, authenticated;

grant execute on function public.search_tenders(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,boolean,timestamptz,text,integer,integer) to anon, authenticated, service_role;
grant execute on function public.export_tenders(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,boolean,timestamptz,text) to anon, authenticated, service_role;
grant execute on function public.get_tenders_by_codes(text[]) to anon, authenticated, service_role;
grant execute on function public.get_similar_tenders(text, integer) to anon, authenticated, service_role;
grant execute on function public.get_filter_suggestions(text, text, text, text, integer) to anon, authenticated, service_role;
grant execute on function public.get_filter_options() to anon, authenticated, service_role;
grant execute on function public.get_tender_detail(text) to anon, authenticated, service_role;
grant execute on function public.get_sitemap_entries() to anon, authenticated, service_role;
