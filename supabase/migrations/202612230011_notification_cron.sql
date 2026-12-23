-- Recordatorios de cierre cada 15 minutos, dentro de la base.
--
-- `refresh_notifications` (0010) crea los recordatorios a 48, 24 y 3 horas del cierre. Hasta
-- ahora sólo la llamaban los ETL al terminar, y el cron de GitHub Actions corre con horas de
-- atraso (el 22 y 23-dic-2026 hubo corridas separadas por 4 a 8 horas). Con ese atraso el
-- recordatorio de 3 horas podía no crearse nunca. pg_cron viene incluido en Supabase y ejecuta la
-- función en la propia base, sin servicios nuevos ni llamadas a ChileCompra.
--
-- Donde pg_cron no existe (PGlite en las pruebas, o un Postgres sin la extensión) la migración no
-- hace nada: los ETL siguen llamando a la función al terminar.

do $migration$
begin
  if not exists (select 1 from pg_catalog.pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron no está disponible: los recordatorios siguen sólo con los ETL.';
    return;
  end if;

  create extension if not exists pg_cron with schema pg_catalog;

  -- `cron.schedule` con nombre actualiza el trabajo si ya existe, así que repetir la migración no
  -- duplica nada.
  perform cron.schedule(
    'licitafoco-recordatorios',
    '*/15 * * * *',
    'select public.refresh_notifications(120)'
  );

  -- El historial de ejecuciones crece con cada corrida (96 al día): se recorta una vez al día y se
  -- conservan 7 días.
  perform cron.schedule(
    'licitafoco-limpiar-historial-cron',
    '40 4 * * *',
    $job$delete from cron.job_run_details where end_time < now() - interval '7 days'$job$
  );
end
$migration$;
