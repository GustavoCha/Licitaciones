-- LicitaFoco · esquema inicial
-- La hora de negocio se interpreta siempre en America/Santiago.

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;

create table public.tenders (
  id uuid primary key default extensions.gen_random_uuid(),
  external_code text not null unique check (char_length(external_code) between 3 and 100),
  title text not null check (char_length(title) <= 1000),
  description text,
  status text not null default 'Sin estado',
  status_code integer,
  tender_type text,
  organization_code text,
  organization_name text,
  region text,
  commune text,
  published_at timestamptz,
  closing_at timestamptz,
  estimated_amount numeric(20, 4) check (estimated_amount is null or estimated_amount >= 0),
  currency text check (currency is null or currency ~ '^[A-Z]{3}$'),
  official_url text check (official_url is null or official_url like 'https://buscador.mercadopublico.cl/ficha?code=%'),
  enrichment_status text not null default 'pending'
    check (enrichment_status in ('pending', 'complete', 'partial', 'failed')),
  detail_hash text,
  last_enriched_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_synced_at timestamptz not null default now(),
  search_document tsvector generated always as (
    to_tsvector(
      'simple',
      coalesce(title, '') || ' ' ||
      coalesce(description, '') || ' ' ||
      coalesce(organization_name, '') || ' ' ||
      coalesce(external_code, '')
    )
  ) stored
);

create table public.categories (
  id bigint generated always as identity primary key,
  unspsc_code text not null unique check (unspsc_code ~ '^[0-9]{2,12}$'),
  name text not null,
  segment_code text generated always as (left(unspsc_code, 2)) stored,
  parent_id bigint references public.categories(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.tender_items (
  id uuid primary key default extensions.gen_random_uuid(),
  tender_id uuid not null references public.tenders(id) on delete cascade,
  external_item_code text,
  product_code text,
  category_id bigint references public.categories(id) on delete set null,
  product_name text not null,
  description text,
  quantity numeric(20, 4) check (quantity is null or quantity >= 0),
  unit_of_measure text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tender_id, external_item_code)
);

create table public.tender_categories (
  tender_id uuid not null references public.tenders(id) on delete cascade,
  category_id bigint not null references public.categories(id) on delete cascade,
  primary key (tender_id, category_id)
);

create table public.rubrics (
  id smallint generated always as identity primary key,
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name text not null unique,
  display_order smallint not null default 100,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.rubric_unspsc_rules (
  id bigint generated always as identity primary key,
  rubric_id smallint not null references public.rubrics(id) on delete cascade,
  code_prefix text not null check (code_prefix ~ '^[0-9]{2,8}$'),
  priority smallint not null default 0,
  note text,
  created_at timestamptz not null default now(),
  unique (rubric_id, code_prefix)
);

create table public.tender_rubrics (
  tender_id uuid not null references public.tenders(id) on delete cascade,
  rubric_id smallint not null references public.rubrics(id) on delete cascade,
  classification_source text not null default 'unspsc'
    check (classification_source in ('unspsc', 'keyword-support', 'manual')),
  matched_code text,
  primary key (tender_id, rubric_id)
);

create table public.sync_runs (
  id uuid primary key default extensions.gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running'
    check (status in ('running', 'success', 'partial', 'failed')),
  mode text not null default 'incremental'
    check (mode in ('initial', 'incremental', 'resume')),
  records_received integer not null default 0 check (records_received >= 0),
  records_inserted integer not null default 0 check (records_inserted >= 0),
  records_updated integer not null default 0 check (records_updated >= 0),
  records_failed integer not null default 0 check (records_failed >= 0),
  api_requests integer not null default 0 check (api_requests >= 0),
  api_budget integer not null default 9000 check (api_budget between 1 and 9999),
  checkpoint jsonb not null default '{}'::jsonb,
  error_message text,
  metadata jsonb not null default '{}'::jsonb
);

create index tenders_published_at_idx on public.tenders (published_at desc) where published_at is not null;
create index tenders_status_published_idx on public.tenders (status_code, published_at desc);
create index tenders_closing_at_idx on public.tenders (closing_at) where closing_at is not null;
create index tenders_amount_idx on public.tenders (currency, estimated_amount) where estimated_amount is not null;
create index tenders_region_commune_idx on public.tenders (region, commune);
create index tenders_organization_idx on public.tenders (organization_name);
create index tenders_type_idx on public.tenders (tender_type);
create index tenders_search_idx on public.tenders using gin (search_document);
create index tenders_external_code_trgm_idx on public.tenders using gin (external_code extensions.gin_trgm_ops);
create index categories_code_prefix_idx on public.categories (unspsc_code text_pattern_ops);
create index tender_items_tender_idx on public.tender_items (tender_id);
create index tender_items_category_idx on public.tender_items (category_id);
create index tender_categories_category_idx on public.tender_categories (category_id, tender_id);
create index tender_rubrics_rubric_idx on public.tender_rubrics (rubric_id, tender_id);
create index sync_runs_started_idx on public.sync_runs (started_at desc);
create index sync_runs_success_idx on public.sync_runs (finished_at desc) where status = 'success';

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger tenders_set_updated_at before update on public.tenders
for each row execute function public.set_updated_at();
create trigger categories_set_updated_at before update on public.categories
for each row execute function public.set_updated_at();
create trigger tender_items_set_updated_at before update on public.tender_items
for each row execute function public.set_updated_at();
create trigger rubrics_set_updated_at before update on public.rubrics
for each row execute function public.set_updated_at();

insert into public.rubrics (slug, name, display_order) values
  ('tecnologia-informatica', 'Tecnología e informática', 10),
  ('desarrollo-software', 'Desarrollo de software', 20),
  ('telecomunicaciones', 'Telecomunicaciones', 30),
  ('construccion-infraestructura', 'Construcción e infraestructura', 40),
  ('salud-insumos-medicos', 'Salud e insumos médicos', 50),
  ('transporte-logistica', 'Transporte y logística', 60),
  ('alimentacion', 'Alimentación', 70),
  ('educacion', 'Educación', 80),
  ('consultoria-servicios-profesionales', 'Consultoría y servicios profesionales', 90),
  ('seguridad', 'Seguridad', 100),
  ('energia', 'Energía', 110),
  ('equipamiento-industrial', 'Equipamiento industrial', 120),
  ('aseo-mantenimiento', 'Aseo y mantenimiento', 130),
  ('mobiliario-oficina', 'Mobiliario y oficina', 140),
  ('otros', 'Otros', 150)
on conflict (slug) do update set name = excluded.name, display_order = excluded.display_order;

insert into public.rubric_unspsc_rules (rubric_id, code_prefix, priority, note)
select r.id, v.code_prefix, v.priority, v.note
from (values
  ('tecnologia-informatica', '43', 10, 'Segmento UNSPSC de tecnología de información'),
  ('desarrollo-software', '4323', 100, 'Software'),
  ('desarrollo-software', '811115', 110, 'Ingeniería de software'),
  ('desarrollo-software', '811116', 110, 'Programación'),
  ('telecomunicaciones', '8311', 100, 'Servicios de telecomunicaciones'),
  ('telecomunicaciones', '4319', 90, 'Dispositivos de comunicaciones'),
  ('construccion-infraestructura', '72', 10, 'Construcción y mantenimiento'),
  ('salud-insumos-medicos', '42', 10, 'Equipos y suministros médicos'),
  ('salud-insumos-medicos', '85', 10, 'Servicios de salud'),
  ('transporte-logistica', '78', 10, 'Transporte y almacenaje'),
  ('alimentacion', '50', 10, 'Alimentos y bebidas'),
  ('educacion', '86', 10, 'Servicios educativos'),
  ('consultoria-servicios-profesionales', '80', 10, 'Servicios de gestión y profesionales'),
  ('consultoria-servicios-profesionales', '81', 10, 'Servicios de ingeniería e investigación'),
  ('seguridad', '92', 10, 'Seguridad y orden público'),
  ('seguridad', '4617', 100, 'Vigilancia y seguridad'),
  ('energia', '26', 10, 'Generación y distribución de energía'),
  ('energia', '39', 10, 'Sistemas e iluminación eléctrica'),
  ('equipamiento-industrial', '23', 10, 'Maquinaria de fabricación'),
  ('equipamiento-industrial', '24', 10, 'Manipulación y almacenamiento'),
  ('aseo-mantenimiento', '47', 10, 'Equipos y suministros de limpieza'),
  ('aseo-mantenimiento', '7611', 100, 'Servicios de aseo'),
  ('mobiliario-oficina', '56', 10, 'Muebles y mobiliario'),
  ('mobiliario-oficina', '44', 10, 'Equipos y suministros de oficina')
) as v(slug, code_prefix, priority, note)
join public.rubrics r on r.slug = v.slug
on conflict (rubric_id, code_prefix) do update
set priority = excluded.priority, note = excluded.note;

alter table public.tenders enable row level security;
alter table public.categories enable row level security;
alter table public.tender_items enable row level security;
alter table public.tender_categories enable row level security;
alter table public.rubrics enable row level security;
alter table public.rubric_unspsc_rules enable row level security;
alter table public.tender_rubrics enable row level security;
alter table public.sync_runs enable row level security;

create policy tenders_public_read on public.tenders for select to anon, authenticated using (true);
create policy categories_public_read on public.categories for select to anon, authenticated using (true);
create policy tender_items_public_read on public.tender_items for select to anon, authenticated using (true);
create policy tender_categories_public_read on public.tender_categories for select to anon, authenticated using (true);
create policy rubrics_public_read on public.rubrics for select to anon, authenticated using (active);
create policy rubric_rules_public_read on public.rubric_unspsc_rules for select to anon, authenticated using (true);
create policy tender_rubrics_public_read on public.tender_rubrics for select to anon, authenticated using (true);

revoke all on all tables in schema public from anon, authenticated;
grant select on public.tenders, public.categories, public.tender_items, public.tender_categories,
  public.rubrics, public.rubric_unspsc_rules, public.tender_rubrics to anon, authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

create or replace function public.search_tenders(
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
  description text,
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
security invoker
set search_path = public
as $$
  with filtered as (
    select t.*
    from public.tenders t
    where t.published_at is not null
      and timezone('America/Santiago', t.published_at)::date between p_published_from and p_published_to
      and (p_q is null or t.search_document @@ websearch_to_tsquery('simple', p_q)
        or t.external_code ilike '%' || p_q || '%')
      and (p_code is null or t.external_code ilike '%' || p_code || '%')
      and (p_region is null or t.region = p_region)
      and (p_commune is null or t.commune = p_commune)
      and (p_organization is null or t.organization_name = p_organization)
      and (p_status is null or lower(t.status) = lower(p_status))
      and (p_min_amount is null or t.estimated_amount >= p_min_amount)
      and (p_max_amount is null or t.estimated_amount <= p_max_amount)
      and (p_currency is null or t.currency = upper(p_currency))
      and (p_tender_type is null or t.tender_type = upper(p_tender_type))
      and (p_closing_from is null or timezone('America/Santiago', t.closing_at)::date >= p_closing_from)
      and (p_closing_to is null or timezone('America/Santiago', t.closing_at)::date <= p_closing_to)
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
    select f.*, count(*) over () as row_count
    from filtered f
    order by
      case when p_sort = 'closing' then f.closing_at end asc nulls last,
      case when p_sort = 'amount_desc' then f.estimated_amount end desc nulls last,
      case when p_sort = 'amount_asc' then f.estimated_amount end asc nulls last,
      case when p_sort not in ('closing', 'amount_desc', 'amount_asc') then f.published_at end desc,
      f.external_code asc
    limit least(greatest(p_page_size, 1), 50)
    offset (greatest(p_page, 1) - 1) * least(greatest(p_page_size, 1), 50)
  )
  select
    p.id, p.external_code, p.title, p.description, p.status, p.status_code, p.tender_type,
    p.organization_code, p.organization_name, p.region, p.commune, p.published_at, p.closing_at,
    p.estimated_amount, p.currency, p.official_url, p.enrichment_status, p.last_synced_at,
    coalesce((
      select jsonb_agg(jsonb_build_object('slug', r.slug, 'name', r.name) order by r.display_order)
      from public.tender_rubrics tr join public.rubrics r on r.id = tr.rubric_id
      where tr.tender_id = p.id
    ), '[]'::jsonb) as rubrics,
    coalesce((
      select jsonb_agg(jsonb_build_object('code', c.unspsc_code, 'name', c.name) order by c.unspsc_code)
      from public.tender_categories tc join public.categories c on c.id = tc.category_id
      where tc.tender_id = p.id
    ), '[]'::jsonb) as categories,
    p.row_count as total_count
  from paged p;
$$;

create or replace function public.get_tender_metrics()
returns table (recent bigint, open bigint, closing_soon bigint)
language sql
stable
security invoker
set search_path = public
as $$
  with windowed as (
    select * from public.tenders
    where published_at is not null
      and timezone('America/Santiago', published_at)::date
        between timezone('America/Santiago', now())::date - 6 and timezone('America/Santiago', now())::date
  )
  select
    count(*)::bigint,
    count(*) filter (where status_code = 5 and (closing_at is null or closing_at > now()))::bigint,
    count(*) filter (where status_code = 5 and closing_at > now() and closing_at <= now() + interval '48 hours')::bigint
  from windowed;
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
        between timezone('America/Santiago', now())::date - 6 and timezone('America/Santiago', now())::date
  )
  select jsonb_build_object(
    'rubrics', coalesce((select jsonb_agg(jsonb_build_object('value', slug, 'label', name) order by display_order)
      from public.rubrics where active), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('value', unspsc_code, 'label', unspsc_code || ' · ' || name) order by unspsc_code)
      from public.categories c where exists (
        select 1 from public.tender_categories tc join recent r on r.id = tc.tender_id where tc.category_id = c.id
      )), '[]'::jsonb),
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
    (select finished_at from public.sync_runs where status = 'success' order by finished_at desc nulls last limit 1),
    (select started_at from public.sync_runs order by started_at desc limit 1),
    coalesce((select sr.status from public.sync_runs sr order by sr.started_at desc limit 1), 'never');
$$;

create or replace function public.get_tender_detail(p_code text)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select jsonb_build_object(
    'id', t.id, 'external_code', t.external_code, 'title', t.title, 'description', t.description,
    'status', t.status, 'status_code', t.status_code, 'tender_type', t.tender_type,
    'organization_code', t.organization_code, 'organization_name', t.organization_name,
    'region', t.region, 'commune', t.commune, 'published_at', t.published_at,
    'closing_at', t.closing_at, 'estimated_amount', t.estimated_amount, 'currency', t.currency,
    'official_url', t.official_url, 'enrichment_status', t.enrichment_status,
    'last_synced_at', t.last_synced_at,
    'rubrics', coalesce((select jsonb_agg(jsonb_build_object('slug', r.slug, 'name', r.name) order by r.display_order)
      from public.tender_rubrics tr join public.rubrics r on r.id = tr.rubric_id where tr.tender_id = t.id), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('code', c.unspsc_code, 'name', c.name) order by c.unspsc_code)
      from public.tender_categories tc join public.categories c on c.id = tc.category_id where tc.tender_id = t.id), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
      'id', i.id, 'external_item_code', i.external_item_code, 'product_code', i.product_code,
      'product_name', i.product_name, 'description', i.description, 'quantity', i.quantity,
      'unit_of_measure', i.unit_of_measure,
      'category', case when c.id is null then null else jsonb_build_object('code', c.unspsc_code, 'name', c.name) end
    ) order by i.external_item_code nulls last)
      from public.tender_items i left join public.categories c on c.id = i.category_id where i.tender_id = t.id), '[]'::jsonb)
  )
  from public.tenders t
  where t.external_code = p_code
    and t.published_at is not null
    and timezone('America/Santiago', t.published_at)::date
      between timezone('America/Santiago', now())::date - 6 and timezone('America/Santiago', now())::date;
$$;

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
    last_enriched_at, last_synced_at
  ) values (
    p_tender->>'external_code', p_tender->>'title', nullif(p_tender->>'description', ''),
    coalesce(nullif(p_tender->>'status', ''), 'Sin estado'), (p_tender->>'status_code')::integer,
    nullif(p_tender->>'tender_type', ''), nullif(p_tender->>'organization_code', ''),
    nullif(p_tender->>'organization_name', ''), nullif(p_tender->>'region', ''),
    nullif(p_tender->>'commune', ''), (p_tender->>'published_at')::timestamptz,
    nullif(p_tender->>'closing_at', '')::timestamptz,
    nullif(p_tender->>'estimated_amount', '')::numeric, nullif(upper(p_tender->>'currency'), ''),
    p_tender->>'official_url', coalesce(p_tender->>'enrichment_status', 'complete'),
    p_tender->>'detail_hash', now(), now()
  )
  on conflict (external_code) do update set
    title = excluded.title, description = excluded.description, status = excluded.status,
    status_code = excluded.status_code, tender_type = excluded.tender_type,
    organization_code = excluded.organization_code, organization_name = excluded.organization_name,
    region = excluded.region, commune = excluded.commune, published_at = excluded.published_at,
    closing_at = excluded.closing_at, estimated_amount = excluded.estimated_amount,
    currency = excluded.currency, official_url = excluded.official_url,
    enrichment_status = excluded.enrichment_status, detail_hash = excluded.detail_hash,
    last_enriched_at = now(), last_synced_at = now()
  returning id into v_tender_id;

  delete from public.tender_items where tender_id = v_tender_id;
  delete from public.tender_categories where tender_id = v_tender_id;
  delete from public.tender_rubrics where tender_id = v_tender_id;

  for v_item in select value from jsonb_array_elements(coalesce(p_tender->'items', '[]'::jsonb)) loop
    v_category_id := null;
    v_category_code := nullif(regexp_replace(coalesce(v_item->>'category_code', ''), '[^0-9]', '', 'g'), '');
    if v_category_code is not null then
      insert into public.categories (unspsc_code, name)
      values (v_category_code, coalesce(nullif(v_item->>'category_name', ''), 'Categoría UNSPSC ' || v_category_code))
      on conflict (unspsc_code) do update set name = excluded.name
      returning id into v_category_id;
    end if;

    insert into public.tender_items (
      tender_id, external_item_code, product_code, category_id, product_name,
      description, quantity, unit_of_measure
    ) values (
      v_tender_id, nullif(v_item->>'external_item_code', ''), nullif(v_item->>'product_code', ''),
      v_category_id, coalesce(nullif(v_item->>'product_name', ''), 'Producto o servicio sin nombre'),
      nullif(v_item->>'description', ''), nullif(v_item->>'quantity', '')::numeric,
      nullif(v_item->>'unit_of_measure', '')
    );

    if v_category_id is not null then
      insert into public.tender_categories (tender_id, category_id)
      values (v_tender_id, v_category_id) on conflict do nothing;
    end if;
  end loop;

  insert into public.tender_rubrics (tender_id, rubric_id, classification_source, matched_code)
  select distinct v_tender_id, rr.rubric_id, 'unspsc', c.unspsc_code
  from public.tender_categories tc
  join public.categories c on c.id = tc.category_id
  join public.rubric_unspsc_rules rr on c.unspsc_code like rr.code_prefix || '%'
  where tc.tender_id = v_tender_id
  on conflict (tender_id, rubric_id) do nothing;

  -- Si existen códigos UNSPSC pero ninguno coincide con una regla configurable,
  -- la licitación pertenece a "Otros". Sin categorías permanece "Sin clasificar".
  if exists (select 1 from public.tender_categories where tender_id = v_tender_id)
    and not exists (select 1 from public.tender_rubrics where tender_id = v_tender_id) then
    insert into public.tender_rubrics (tender_id, rubric_id, classification_source, matched_code)
    select v_tender_id, r.id, 'unspsc', min(c.unspsc_code)
    from public.rubrics r
    join public.tender_categories tc on tc.tender_id = v_tender_id
    join public.categories c on c.id = tc.category_id
    where r.slug = 'otros'
    group by r.id;
  end if;

  return v_tender_id;
end;
$$;

create or replace function public.cleanup_old_tenders(p_retention_days integer default 30)
returns bigint
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_deleted bigint;
begin
  if p_retention_days < 7 or p_retention_days > 3650 then
    raise exception 'La retención debe estar entre 7 y 3650 días';
  end if;
  delete from public.tenders
  where published_at < now() - make_interval(days => p_retention_days);
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.search_tenders(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,integer,integer) from public;
revoke all on function public.get_tender_metrics() from public;
revoke all on function public.get_filter_options() from public;
revoke all on function public.get_sync_status() from public;
revoke all on function public.get_tender_detail(text) from public;
revoke all on function public.ingest_tender(jsonb) from public;
revoke all on function public.cleanup_old_tenders(integer) from public;

grant execute on function public.search_tenders(text,text,text,text,text,text,text,text,numeric,numeric,text,text,date,date,date,date,text,integer,integer) to anon, authenticated;
grant execute on function public.get_tender_metrics() to anon, authenticated;
grant execute on function public.get_filter_options() to anon, authenticated;
grant execute on function public.get_sync_status() to anon, authenticated;
grant execute on function public.get_tender_detail(text) to anon, authenticated;
grant execute on function public.ingest_tender(jsonb) to service_role;
grant execute on function public.cleanup_old_tenders(integer) to service_role;
