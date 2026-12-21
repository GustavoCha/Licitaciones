-- LicitaFoco · Fase 1 · Extracto de búsqueda desde el campo coincidente (Q-3)
--
-- Observado con datos reales el 21-dic-2026: al buscar "construccion", varias licitaciones
-- coincidían en los productos solicitados, pero el extracto se tomaba siempre de la descripción y
-- no mostraba ninguna marca. Se redefine el núcleo privado con la misma firma y el mismo
-- resultado; sólo cambia el texto de origen de `ts_headline`.
--
-- No destructiva: `create or replace` de una función privada. Permisos sin cambios
-- (ver docs/MIGRATIONS.md).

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

revoke all on function private.tender_search(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,boolean,timestamptz,text,integer,integer,integer) from public, anon, authenticated;
