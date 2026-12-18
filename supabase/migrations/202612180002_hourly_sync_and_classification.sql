-- Corrige clasificación jerárquica, enlaces oficiales y reintentos de enriquecimiento.

alter table public.tenders
  add column enrichment_attempts integer not null default 0
    check (enrichment_attempts between 0 and 1000),
  add column last_enrichment_attempt_at timestamptz,
  add column next_enrichment_at timestamptz,
  add column last_enrichment_error text;

create index tenders_enrichment_retry_idx
  on public.tenders (next_enrichment_at, enrichment_status)
  where enrichment_status <> 'complete';

alter table public.tenders drop constraint if exists tenders_official_url_check;

update public.tenders
set official_url = 'https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?idlicitacion=' || external_code;

alter table public.tenders
  add constraint tenders_official_url_check check (
    official_url is null or official_url like
      'https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?idlicitacion=%'
  );

create or replace function public.refresh_tender_rubrics(p_tender_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  delete from public.tender_rubrics
  where tender_id = p_tender_id
    and classification_source <> 'manual';

  -- Una categoría puede coincidir con reglas anidadas (43 y 4323). Se conserva
  -- sólo la regla más específica y prioritaria por categoría.
  insert into public.tender_rubrics (
    tender_id, rubric_id, classification_source, matched_code
  )
  with ranked_matches as (
    select
      tc.category_id,
      c.unspsc_code,
      rr.rubric_id,
      row_number() over (
        partition by tc.category_id
        order by rr.priority desc, char_length(rr.code_prefix) desc, rr.id
      ) as match_rank
    from public.tender_categories tc
    join public.categories c on c.id = tc.category_id
    join public.rubric_unspsc_rules rr
      on c.unspsc_code like rr.code_prefix || '%'
    where tc.tender_id = p_tender_id
  )
  select distinct p_tender_id, rubric_id, 'unspsc', unspsc_code
  from ranked_matches
  where match_rank = 1
  on conflict (tender_id, rubric_id) do nothing;

  if exists (
    select 1 from public.tender_categories where tender_id = p_tender_id
  ) and not exists (
    select 1 from public.tender_rubrics where tender_id = p_tender_id
  ) then
    insert into public.tender_rubrics (
      tender_id, rubric_id, classification_source, matched_code
    )
    select p_tender_id, r.id, 'unspsc', min(c.unspsc_code)
    from public.rubrics r
    join public.tender_categories tc on tc.tender_id = p_tender_id
    join public.categories c on c.id = tc.category_id
    where r.slug = 'otros'
    group by r.id;
  end if;
end;
$$;

revoke all on function public.refresh_tender_rubrics(uuid) from public, anon, authenticated;
grant execute on function public.refresh_tender_rubrics(uuid) to service_role;

create or replace function public.ingest_tender(p_tender jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_tender_id uuid;
  v_item jsonb;
  v_category_id bigint;
  v_category_code text;
begin
  insert into public.tenders (
    external_code, title, description, status, status_code, tender_type,
    organization_code, organization_name, region, commune, published_at, closing_at,
    estimated_amount, currency, official_url, enrichment_status, detail_hash,
    last_enriched_at, last_enrichment_attempt_at, next_enrichment_at,
    last_enrichment_error, enrichment_attempts, last_synced_at
  ) values (
    p_tender->>'external_code', p_tender->>'title', nullif(p_tender->>'description', ''),
    coalesce(nullif(p_tender->>'status', ''), 'Sin estado'), (p_tender->>'status_code')::integer,
    nullif(p_tender->>'tender_type', ''), nullif(p_tender->>'organization_code', ''),
    nullif(p_tender->>'organization_name', ''), nullif(p_tender->>'region', ''),
    nullif(p_tender->>'commune', ''), (p_tender->>'published_at')::timestamptz,
    nullif(p_tender->>'closing_at', '')::timestamptz,
    nullif(p_tender->>'estimated_amount', '')::numeric, nullif(upper(p_tender->>'currency'), ''),
    p_tender->>'official_url', coalesce(p_tender->>'enrichment_status', 'complete'),
    p_tender->>'detail_hash', now(), now(), null, null, 0, now()
  )
  on conflict (external_code) do update set
    title = excluded.title, description = excluded.description, status = excluded.status,
    status_code = excluded.status_code, tender_type = excluded.tender_type,
    organization_code = excluded.organization_code, organization_name = excluded.organization_name,
    region = excluded.region, commune = excluded.commune, published_at = excluded.published_at,
    closing_at = excluded.closing_at, estimated_amount = excluded.estimated_amount,
    currency = excluded.currency, official_url = excluded.official_url,
    enrichment_status = excluded.enrichment_status, detail_hash = excluded.detail_hash,
    last_enriched_at = now(), last_enrichment_attempt_at = now(),
    next_enrichment_at = null, last_enrichment_error = null,
    enrichment_attempts = 0, last_synced_at = now()
  returning id into v_tender_id;

  delete from public.tender_items where tender_id = v_tender_id;
  delete from public.tender_categories where tender_id = v_tender_id;
  delete from public.tender_rubrics
  where tender_id = v_tender_id and classification_source <> 'manual';

  for v_item in
    select value from jsonb_array_elements(coalesce(p_tender->'items', '[]'::jsonb))
  loop
    v_category_id := null;
    v_category_code := nullif(
      regexp_replace(coalesce(v_item->>'category_code', ''), '[^0-9]', '', 'g'), ''
    );
    if v_category_code is not null then
      insert into public.categories (unspsc_code, name)
      values (
        v_category_code,
        coalesce(nullif(v_item->>'category_name', ''), 'Categoría UNSPSC ' || v_category_code)
      )
      on conflict (unspsc_code) do update set name = excluded.name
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

create or replace function public.get_filter_options()
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with recent as (
    select * from public.tenders
    where published_at is not null
      and timezone('America/Santiago', published_at)::date
        between timezone('America/Santiago', now())::date - 6
          and timezone('America/Santiago', now())::date
  ), rubric_options as (
    select r.slug, r.name, r.display_order, count(distinct tr.tender_id) as amount
    from public.rubrics r
    join public.tender_rubrics tr on tr.rubric_id = r.id
    join recent t on t.id = tr.tender_id
    where r.active
    group by r.slug, r.name, r.display_order
  ), category_options as (
    select c.unspsc_code, c.name, count(distinct tc.tender_id) as amount
    from public.categories c
    join public.tender_categories tc on tc.category_id = c.id
    join recent t on t.id = tc.tender_id
    group by c.unspsc_code, c.name
  )
  select jsonb_build_object(
    'rubrics', coalesce((
      select jsonb_agg(jsonb_build_object(
        'value', slug,
        'label', name || ' (' || amount || ')'
      ) order by display_order)
      from rubric_options
    ), '[]'::jsonb),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object(
        'value', unspsc_code,
        'label', unspsc_code || ' · ' || name || ' (' || amount || ')'
      ) order by unspsc_code)
      from category_options
    ), '[]'::jsonb),
    'regions', coalesce((select jsonb_agg(jsonb_build_object('value', region, 'label', region) order by region)
      from (select distinct region from recent where region is not null) x), '[]'::jsonb),
    'communes', coalesce((select jsonb_agg(jsonb_build_object('value', commune, 'label', commune) order by commune)
      from (select distinct commune from recent where commune is not null) x), '[]'::jsonb),
    'organizations', coalesce((select jsonb_agg(jsonb_build_object('value', organization_name, 'label', organization_name) order by organization_name)
      from (select distinct organization_name from recent where organization_name is not null) x), '[]'::jsonb),
    'statuses', coalesce((select jsonb_agg(jsonb_build_object('value', status, 'label', status) order by status)
      from (select distinct status from recent) x), '[]'::jsonb),
    'currencies', coalesce((select jsonb_agg(jsonb_build_object('value', currency, 'label', currency) order by currency)
      from (select distinct currency from recent where currency is not null) x), '[]'::jsonb),
    'tenderTypes', coalesce((select jsonb_agg(jsonb_build_object('value', tender_type, 'label', tender_type) order by tender_type)
      from (select distinct tender_type from recent where tender_type is not null) x), '[]'::jsonb)
  );
$$;

create or replace function public.get_sync_status()
returns table (last_successful_at timestamptz, last_attempt_at timestamptz, status text)
language sql
stable
security definer
set search_path = public
as $$
  select
    (select finished_at from public.sync_runs
      where status in ('success', 'partial')
      order by finished_at desc nulls last limit 1),
    (select started_at from public.sync_runs order by started_at desc limit 1),
    coalesce((select sr.status from public.sync_runs sr order by sr.started_at desc limit 1), 'never');
$$;

create index sync_runs_completed_idx on public.sync_runs (finished_at desc)
where status in ('success', 'partial');

-- Reclasifica datos existentes con la regla específica y actualiza sus enlaces.
select public.refresh_tender_rubrics(id) from public.tenders;

