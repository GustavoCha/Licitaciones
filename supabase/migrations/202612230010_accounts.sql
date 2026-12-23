-- LicitaFoco · cuentas, etapa 1 (docs/perfil-alertas-prediccion-2026-12-23.md §4).
--
-- Cada persona con sesión guarda sus seguidas (con etapa y nota) y sus descartes, y recibe avisos
-- en la app cuando cambia algo de lo que sigue. Sólo se guarda el vínculo con auth.users (correo);
-- ningún otro dato personal.
--
-- Reglas:
-- - RLS: cada persona ve y edita sólo lo suyo. anon no tiene permisos; no hay escritura anónima.
-- - Los avisos se crean desde tender_events (disparador) y por recordatorio de cierre
--   (refresh_notifications, llamado al final de cada sincronización). Guardan su propia copia de
--   código, título y valores, porque las licitaciones y sus eventos se borran por retención.
-- - Las licitaciones seguidas por alguien quedan fuera de la limpieza por antigüedad, para poder
--   avisar su adjudicación semanas después. La ventana pública de 7 días no cambia: búsqueda,
--   fichas y /api/seguidas siguen limitadas a esa ventana.

-- 1. Seguidas por cuenta (máximo 100, como en el navegador).
create table if not exists public.follows (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  external_code text not null check (external_code ~ '^[A-Z0-9][A-Z0-9-]{2,39}$'),
  stage text not null default 'revisar' check (stage in ('revisar', 'preparando', 'enviada')),
  note text check (note is null or char_length(note) <= 280),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, external_code)
);
create index if not exists follows_code_idx on public.follows (external_code);

-- 2. Descartes por cuenta (máximo 500, como en el navegador).
create table if not exists public.dismissals (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  external_code text not null check (external_code ~ '^[A-Z0-9][A-Z0-9-]{2,39}$'),
  created_at timestamptz not null default now(),
  primary key (user_id, external_code)
);

-- 3. Avisos. Sin clave foránea a tenders: deben sobrevivir a la limpieza.
create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  external_code text not null check (char_length(external_code) between 3 and 100),
  title text check (title is null or char_length(title) <= 300),
  mechanism text check (mechanism is null or mechanism in ('licitacion', 'compra_agil')),
  kind text not null check (kind in (
    'closing_extended', 'closing_changed', 'amount_changed', 'status_changed', 'closing_soon'
  )),
  old_value text check (old_value is null or char_length(old_value) <= 200),
  new_value text check (new_value is null or char_length(new_value) <= 200),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
-- Un mismo cambio nunca genera dos avisos para la misma persona.
create unique index if not exists notifications_dedupe_idx on public.notifications (
  user_id, external_code, kind, coalesce(old_value, ''), coalesce(new_value, '')
);
create index if not exists notifications_user_recent_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_unread_idx on public.notifications (user_id) where read_at is null;

-- 4. Límites por cuenta. Una fila que ya existe no cuenta (deja pasar ON CONFLICT DO NOTHING).
create or replace function private.enforce_account_limits()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
  v_limit integer;
begin
  if tg_table_name = 'follows' then
    v_limit := 100;
    if exists (select 1 from public.follows f where f.user_id = new.user_id and f.external_code = new.external_code) then
      return new;
    end if;
    select pg_catalog.count(*) into v_count from public.follows f where f.user_id = new.user_id;
  else
    v_limit := 500;
    if exists (select 1 from public.dismissals d where d.user_id = new.user_id and d.external_code = new.external_code) then
      return new;
    end if;
    select pg_catalog.count(*) into v_count from public.dismissals d where d.user_id = new.user_id;
  end if;
  if v_count >= v_limit then
    raise exception 'Se alcanzó el máximo de % por cuenta', v_limit using errcode = 'P0001', hint = 'account_limit';
  end if;
  return new;
end;
$$;

drop trigger if exists follows_limit on public.follows;
create trigger follows_limit before insert on public.follows
  for each row execute function private.enforce_account_limits();
drop trigger if exists dismissals_limit on public.dismissals;
create trigger dismissals_limit before insert on public.dismissals
  for each row execute function private.enforce_account_limits();

create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists follows_touch on public.follows;
create trigger follows_touch before update on public.follows
  for each row execute function private.touch_updated_at();

-- 5. RLS: dueño únicamente. `(select auth.uid())` se evalúa una vez por consulta.
alter table public.follows enable row level security;
alter table public.dismissals enable row level security;
alter table public.notifications enable row level security;

drop policy if exists follows_owner_select on public.follows;
drop policy if exists follows_owner_insert on public.follows;
drop policy if exists follows_owner_update on public.follows;
drop policy if exists follows_owner_delete on public.follows;
create policy follows_owner_select on public.follows for select to authenticated
  using (user_id = (select auth.uid()));
create policy follows_owner_insert on public.follows for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy follows_owner_update on public.follows for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy follows_owner_delete on public.follows for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists dismissals_owner_select on public.dismissals;
drop policy if exists dismissals_owner_insert on public.dismissals;
drop policy if exists dismissals_owner_delete on public.dismissals;
create policy dismissals_owner_select on public.dismissals for select to authenticated
  using (user_id = (select auth.uid()));
create policy dismissals_owner_insert on public.dismissals for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy dismissals_owner_delete on public.dismissals for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists notifications_owner_select on public.notifications;
drop policy if exists notifications_owner_update on public.notifications;
drop policy if exists notifications_owner_delete on public.notifications;
create policy notifications_owner_select on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy notifications_owner_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notifications_owner_delete on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.follows, public.dismissals, public.notifications from public, anon, authenticated;
grant select, insert, delete on public.follows to authenticated;
grant update (stage, note) on public.follows to authenticated;
grant select, insert, delete on public.dismissals to authenticated;
-- Los avisos los crea el sistema; la persona sólo los lee, los marca como leídos o los borra.
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant all on public.follows, public.dismissals, public.notifications to service_role;
grant usage, select on sequence public.notifications_id_seq to service_role;

-- 6. Avisos desde los eventos de cambio. Se omiten los estados de trámite (Cerrada, En evaluación)
--    y los tipos redundantes: cada adjudicación o revocación ya trae su `status_changed`.
create or replace function private.notify_followers()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind not in ('closing_extended', 'closing_changed', 'amount_changed', 'status_changed') then
    return null;
  end if;
  if new.kind = 'status_changed' and coalesce(new.new_value, '') ~* '^(cerrada|en evaluaci)' then
    return null;
  end if;
  insert into public.notifications (user_id, external_code, title, mechanism, kind, old_value, new_value)
  select f.user_id, t.external_code, pg_catalog.left(t.title, 300), t.mechanism, new.kind,
         new.old_value, new.new_value
  from public.tenders t
  join public.follows f on f.external_code = t.external_code
  where t.id = new.tender_id
  on conflict do nothing;
  return null;
end;
$$;

drop trigger if exists tender_events_notify on public.tender_events;
create trigger tender_events_notify after insert on public.tender_events
  for each row execute function private.notify_followers();

-- 7. Recordatorios de cierre y purga de avisos antiguos (al final de cada sincronización).
--    Tramos de 48, 24 y 3 horas; sólo si la persona ya la seguía antes de entrar al tramo y su
--    etapa no es "Oferta enviada". Un cambio de cierre habilita un recordatorio nuevo.
create or replace function public.refresh_notifications(p_keep_days integer default 120)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_reminders integer;
  v_purged integer;
begin
  if p_keep_days < 30 or p_keep_days > 730 then
    raise exception 'p_keep_days debe estar entre 30 y 730';
  end if;

  insert into public.notifications (user_id, external_code, title, mechanism, kind, old_value, new_value)
  select x.user_id, x.external_code, x.title, x.mechanism, 'closing_soon', x.bucket::text,
         pg_catalog.to_char(x.closing_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  from (
    select f.user_id, f.created_at as followed_at, t.external_code, pg_catalog.left(t.title, 300) as title,
           t.mechanism, t.closing_at,
           case
             when t.closing_at <= now() + interval '3 hours' then 3
             when t.closing_at <= now() + interval '24 hours' then 24
             else 48
           end as bucket
    from public.follows f
    join public.tenders t on t.external_code = f.external_code
    where f.stage <> 'enviada'
      and t.status_code = 5
      and t.closing_at > now()
      and t.closing_at <= now() + interval '48 hours'
  ) x
  where x.followed_at < x.closing_at - pg_catalog.make_interval(hours => x.bucket)
  on conflict do nothing;
  get diagnostics v_reminders = row_count;

  delete from public.notifications n
  where n.created_at < now() - pg_catalog.make_interval(days => p_keep_days);
  get diagnostics v_purged = row_count;

  return pg_catalog.jsonb_build_object('reminders', v_reminders, 'purged', v_purged);
end;
$$;

-- 8. Licitaciones seguidas cerradas y sin estado final: el ETL vuelve a pedir su detalle una vez
--    al día hasta que se adjudiquen, queden desiertas o se revoquen. Las abiertas ya se revisan con
--    el listado de activas, y Compra Ágil llega por su listado incremental.
create or replace function public.followed_codes_to_recheck(
  p_hours integer default 24,
  p_limit integer default 100
)
returns setof text
language sql
stable
security invoker
set search_path = ''
as $$
  select t.external_code
  from public.tenders t
  where t.mechanism = 'licitacion'
    and exists (select 1 from public.follows f where f.external_code = t.external_code)
    and t.status !~* '^(adjudicada|desierta|revocada|cancelada|proveedor seleccionado|oc emitida)'
    and (t.closing_at is null or t.closing_at < now())
    and (t.last_enriched_at is null
         or t.last_enriched_at < now() - pg_catalog.make_interval(hours => greatest(1, least(p_hours, 168))))
  order by t.last_enriched_at nulls first, t.external_code
  limit greatest(1, least(p_limit, 500))
$$;

-- 9. Importar lo guardado en el navegador al entrar. Lo que ya está en la cuenta se respeta; lo
--    nuevo entra hasta completar los máximos. Devuelve cuántas entraron y cuántas no cupieron.
create or replace function public.import_account_state(p_follows jsonb, p_dismissed text[])
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_room integer;
  v_follows integer := 0;
  v_dismissed integer := 0;
  v_valid integer := 0;
  v_existing integer := 0;
begin
  if v_user is null then
    raise exception 'Se necesita una sesión' using errcode = '42501';
  end if;
  if p_follows is null or pg_catalog.jsonb_typeof(p_follows) <> 'array' or pg_catalog.jsonb_array_length(p_follows) > 100 then
    raise exception 'p_follows debe ser un arreglo de hasta 100 elementos';
  end if;
  if coalesce(pg_catalog.cardinality(p_dismissed), 0) > 500 then
    raise exception 'p_dismissed admite hasta 500 códigos';
  end if;

  select 100 - pg_catalog.count(*) into v_room from public.follows f where f.user_id = v_user;

  with incoming as (
    select distinct on (e.x ->> 'code')
           e.x ->> 'code' as code,
           case when e.x ->> 'stage' in ('revisar', 'preparando', 'enviada') then e.x ->> 'stage' else 'revisar' end as stage,
           nullif(pg_catalog.left(e.x ->> 'note', 280), '') as note,
           e.ord
    from pg_catalog.jsonb_array_elements(p_follows) with ordinality as e(x, ord)
    where pg_catalog.jsonb_typeof(e.x) = 'object'
      and (e.x ->> 'code') ~ '^[A-Z0-9][A-Z0-9-]{2,39}$'
    order by e.x ->> 'code', e.ord
  ), fresh as (
    select i.code, i.stage, i.note, i.ord
    from incoming i
    where not exists (select 1 from public.follows f where f.user_id = v_user and f.external_code = i.code)
    order by i.ord
    limit greatest(v_room, 0)
  ), inserted as (
    insert into public.follows (user_id, external_code, stage, note)
    select v_user, fr.code, fr.stage, fr.note from fresh fr
    on conflict do nothing
    returning 1
  )
  select (select pg_catalog.count(*) from inserted),
         (select pg_catalog.count(*) from incoming),
         (select pg_catalog.count(*) from incoming i
            where exists (select 1 from public.follows f where f.user_id = v_user and f.external_code = i.code))
  into v_follows, v_valid, v_existing;

  with codes as (
    select distinct c.code
    from pg_catalog.unnest(coalesce(p_dismissed, '{}'::text[])) as c(code)
    where c.code ~ '^[A-Z0-9][A-Z0-9-]{2,39}$'
  ), room as (
    select 500 - pg_catalog.count(*) as n from public.dismissals d where d.user_id = v_user
  ), fresh as (
    select c.code from codes c
    where not exists (select 1 from public.dismissals d where d.user_id = v_user and d.external_code = c.code)
    order by c.code
    limit (select greatest(n, 0) from room)
  ), inserted as (
    insert into public.dismissals (user_id, external_code)
    select v_user, fr.code from fresh fr
    on conflict do nothing
    returning 1
  )
  select pg_catalog.count(*) into v_dismissed from inserted;

  return pg_catalog.jsonb_build_object(
    'follows_added', v_follows,
    'follows_skipped', greatest(v_valid - v_existing - v_follows, 0),
    'dismissed_added', v_dismissed
  );
end;
$$;

-- 10. Eliminar la cuenta propia: borra el usuario de auth y, en cascada, seguidas, descartes y avisos.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Se necesita una sesión' using errcode = '42501';
  end if;
  delete from auth.users u where u.id = v_user;
end;
$$;

-- 11. Limpieza: lo que alguien sigue no se borra por antigüedad.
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
  delete from public.tenders t
  where (t.published_at < now() - pg_catalog.make_interval(days => p_retention_days)
         or (t.published_at is null
             and t.created_at < now() - pg_catalog.make_interval(days => p_stub_retention_days)))
    and not exists (select 1 from public.follows f where f.external_code = t.external_code);
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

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
    and coalesce(t.published_at, t.created_at) < now() - pg_catalog.make_interval(days => p_retention_days)
    and not exists (select 1 from public.follows f where f.external_code = t.external_code);
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

-- 12. Permisos de funciones.
revoke all on function private.enforce_account_limits() from public, anon, authenticated;
revoke all on function private.touch_updated_at() from public, anon, authenticated;
revoke all on function private.notify_followers() from public, anon, authenticated;
revoke all on function public.refresh_notifications(integer) from public, anon, authenticated;
revoke all on function public.followed_codes_to_recheck(integer, integer) from public, anon, authenticated;
revoke all on function public.import_account_state(jsonb, text[]) from public, anon, authenticated;
revoke all on function public.delete_my_account() from public, anon, authenticated;
revoke all on function public.cleanup_old_tenders(integer, integer) from public, anon, authenticated;
revoke all on function public.cleanup_compras_agiles(integer) from public, anon, authenticated;

grant execute on function public.refresh_notifications(integer) to service_role;
grant execute on function public.followed_codes_to_recheck(integer, integer) to service_role;
grant execute on function public.import_account_state(jsonb, text[]) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.cleanup_old_tenders(integer, integer) to service_role;
grant execute on function public.cleanup_compras_agiles(integer) to service_role;
