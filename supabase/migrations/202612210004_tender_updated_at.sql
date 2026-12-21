-- LicitaFoco · Fase 1 · `updated_at` refleja cambios de contenido (B-4)
--
-- El disparador genérico `public.set_updated_at()` actualizaba `updated_at` en cada UPDATE, incluso
-- cuando `ingest_tender` sólo registraba que un detalle idéntico se volvió a consultar. Eso hacía
-- de `updated_at` un dato poco útil ("¿cambió algo?") y escondía las escrituras evitadas.
-- Desde ahora, en `tenders`, `updated_at` sólo avanza si cambia un campo de contenido.
--
-- No destructiva: reemplaza un disparador; no toca datos. Ver docs/MIGRATIONS.md.

create or replace function private.set_tender_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  -- Campos de seguimiento del ETL y columnas generadas (aún no calculadas en un BEFORE).
  v_tracking constant text[] := array[
    'updated_at', 'last_synced_at', 'last_enriched_at', 'last_enrichment_attempt_at',
    'next_enrichment_at', 'last_enrichment_error', 'enrichment_attempts', 'search_document'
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

drop trigger if exists tenders_set_updated_at on public.tenders;
create trigger tenders_set_updated_at before update on public.tenders
for each row execute function private.set_tender_updated_at();
