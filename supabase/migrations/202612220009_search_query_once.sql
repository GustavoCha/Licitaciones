-- 0009: la consulta de texto se arma una sola vez por búsqueda.
--
-- En `private.tender_matches` el CTE `params` se usa una sola vez, así que Postgres lo integra a
-- la consulta y evalúa `private.search_query(p_q, p_q_alt)` en cada fila de la ventana pública
-- (~7.000 filas). Con sinónimos son hasta nueve `websearch_to_tsquery` por fila: el 22-dic-2026,
-- "software or pagina web or plataforma web or aplicacion movil or desarrollo web" tardó 2,3 s
-- en `search_tenders` y 13,3 s en `search_facets` (que llama seis veces a esta función), sobre el
-- límite de 3 s del rol anon. Con `as materialized` el CTE se calcula una vez: 0,19 s.
--
-- Misma firma, mismo cuerpo y mismos permisos que en 0008; sólo cambia `as materialized`.
-- `private.tender_search` no lo necesita: usa `params` varias veces y Postgres ya lo materializa.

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
  p_seen_after timestamptz,
  p_mechanism text,
  p_q_alt text[]
)
returns table (id uuid)
language sql
stable
set search_path = ''
as $$
  with params as materialized (
    select
      nullif(btrim(left(p_q, 200)), '') as q,
      private.search_query(p_q, p_q_alt) as query,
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
