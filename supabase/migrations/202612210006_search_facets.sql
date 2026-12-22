-- LicitaFoco · Facetas de búsqueda y agenda de cierres
--
-- La portada muestra, para la búsqueda actual, cuántas licitaciones hay por región, área de
-- negocio y tipo, y cuántas cierran cada uno de los próximos 14 días. Para que esos conteos
-- coincidan siempre con el listado, los predicados de filtro salen del núcleo de búsqueda a una
-- sola función privada (`private.tender_matches`) que usan tanto la búsqueda como las facetas.
--
-- Cada faceta se calcula sin su propio filtro (conteo disyuntivo): con una región elegida, el
-- panel de regiones sigue mostrando las demás para poder cambiarla. La ventana pública de 7 días
-- se impone en `private.tender_matches`, igual que antes en el núcleo.
--
-- No destructiva: crea dos funciones y redefine `private.tender_search` con la misma firma, el
-- mismo resultado y el mismo orden. Permisos: anon y authenticated sólo ejecutan
-- `public.search_facets`, que entrega conteos (sin filas ni identificadores).

-- 1. Predicados de filtro: una sola fuente para búsqueda, exportación y facetas.
create or replace function private.tender_matches(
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
  p_seen_after timestamptz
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

-- 2. Núcleo de búsqueda: misma firma, mismo resultado; ahora filtra con `private.tender_matches`.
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
      p_closing_from, p_closing_to, p_vigencia, p_with_amount, p_seen_after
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

-- 3. Facetas y agenda de cierres de la búsqueda actual (sólo conteos).
--    `closing_days`: hoy y los 13 días siguientes, en hora de Chile, sin el filtro de cierre.
--    `regions`, `rubrics`, `tender_types`: cada una sin su propio filtro (región también sin
--    comuna, porque la comuna pertenece a una región).
create or replace function public.search_facets(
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
  p_seen_after timestamptz default null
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
      null, null, p_vigencia, p_with_amount, p_seen_after
    ) m
    join public.tenders t on t.id = m.id
  ), without_region as (
    select t.region
    from private.tender_matches(
      p_q, p_code, p_rubric, p_category, null, null, p_organization, p_status,
      p_min_amount, p_max_amount, p_currency, p_tender_type, p_published_from, p_published_to,
      p_closing_from, p_closing_to, p_vigencia, p_with_amount, p_seen_after
    ) m
    join public.tenders t on t.id = m.id
  ), without_rubric as (
    select m.id
    from private.tender_matches(
      p_q, p_code, null, p_category, p_region, p_commune, p_organization, p_status,
      p_min_amount, p_max_amount, p_currency, p_tender_type, p_published_from, p_published_to,
      p_closing_from, p_closing_to, p_vigencia, p_with_amount, p_seen_after
    ) m
  ), without_type as (
    select t.tender_type
    from private.tender_matches(
      p_q, p_code, p_rubric, p_category, p_region, p_commune, p_organization, p_status,
      p_min_amount, p_max_amount, p_currency, null, p_published_from, p_published_to,
      p_closing_from, p_closing_to, p_vigencia, p_with_amount, p_seen_after
    ) m
    join public.tenders t on t.id = m.id
  )
  select pg_catalog.jsonb_build_object(
    'total', (
      select pg_catalog.count(*)
      from private.tender_matches(
        p_q, p_code, p_rubric, p_category, p_region, p_commune, p_organization, p_status,
        p_min_amount, p_max_amount, p_currency, p_tender_type, p_published_from, p_published_to,
        p_closing_from, p_closing_to, p_vigencia, p_with_amount, p_seen_after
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

revoke all on function private.tender_matches(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,boolean,timestamptz) from public, anon, authenticated;
revoke all on function private.tender_search(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,boolean,timestamptz,text,integer,integer,integer) from public, anon, authenticated;
revoke all on function public.search_facets(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,boolean,timestamptz) from public, anon, authenticated;
grant execute on function public.search_facets(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,boolean,timestamptz) to anon, authenticated, service_role;
