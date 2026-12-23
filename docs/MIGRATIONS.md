# Migraciones

Las migraciones viven en `supabase/migrations/` y se aplican en orden de nombre. Ninguna borra licitaciones ni ítems. Una migración aplicada **no se edita**: un cambio posterior va en un archivo nuevo, y la prueba DB1 "las migraciones nuevas van después de las aplicadas" vigila el orden.

## Estado en el proyecto Supabase (23-dic-2026)

| Versión | Archivo | Aplicada en Supabase | Probada con PGlite |
| --- | --- | --- | --- |
| 202612180001 | `initial_schema` | Sí (antes de esta iteración) | Sí, como base |
| 202612180002 | `hourly_sync_and_classification` | Sí (antes de esta iteración) | Sí, como base |
| 202612210001 | `phase0_security_and_data_quality` | Sí | DB0 (18 pruebas) |
| 202612210002 | `change_detection` | Sí | DB1 |
| 202612210003 | `search_and_public_api` | Sí | DB1 |
| 202612210004 | `tender_updated_at` | Sí | DB1 |
| 202612210005 | `search_snippet_source` | Sí | DB1 (24 pruebas en total) |
| 202612210006 | `search_facets` | Sí | `tests/db/facets.test.ts` (5 pruebas) |
| 202612220007 | `compra_agil` | Sí (22-dic-2026) | `tests/db/compra-agil.test.ts` (9 pruebas) |
| 202612220008 | `broader_search` | Sí (22-dic-2026) | `tests/db/broader-search.test.ts` (8 pruebas) |
| 202612220009 | `search_query_once` | Sí (22-dic-2026) | `tests/db/broader-search.test.ts` (2 pruebas más) |
| 202612230010 | `accounts` | Sí (23-dic-2026) | `tests/db/accounts.test.ts` (16 pruebas) |
| 202612230011 | `notification_cron` | Sí (23-dic-2026) | DB1 (orden); en PGlite no hace nada porque no hay pg_cron |

Cada migración quedó registrada en `supabase_migrations.schema_migrations`, así que `supabase db push` no las vuelve a aplicar.

## Cómo aplicar

Con Supabase CLI:

```powershell
supabase link --project-ref TU_PROJECT_REF
supabase db push
```

Sin CLI, cada archivo se aplica en una sola transacción, en orden:

```powershell
psql "$env:DATABASE_URL" -1 -v ON_ERROR_STOP=1 -f supabase/migrations/202612210001_phase0_security_and_data_quality.sql
# … 0002, 0003, 0004, 0005, 0006, 0007, 0008, 0009, 0010, 0011
psql "$env:DATABASE_URL" -c "insert into supabase_migrations.schema_migrations(version, name, statements) values ('202612210001','phase0_security_and_data_quality','{}') on conflict do nothing"
psql "$env:DATABASE_URL" -c "notify pgrst, 'reload schema'"
```

Con `psql -c`, usa sólo ASCII en los literales: en Windows, los acentos dentro de `-c` fallan con "invalid byte sequence".

Para probar todas las migraciones sin Docker:

```powershell
npm run test:db   # PGlite en memoria con las migraciones reales, 82 pruebas
```

## Detalle por migración

### 202612210001 · Fase 0: seguridad y calidad de datos

- **Hallazgos:** S-1, S-4, D-3, D-4, D-5/B-8, D-12, F-2, F-12 y D-2 (ejecuciones superpuestas).
- **Hace:**
  - **Esquema privado.** Crea el esquema `private`, que PostgREST no expone, junto con `private.sync_lock`.
  - **Calidad de datos.** Agrega `amount_visibility` y el estado `abandoned`.
  - **Montos.** Convierte `estimated_amount = 0` en `NULL`.
  - **Ventana pública exacta.** Crea `public_window_start/end` e `is_publicly_visible`.
  - **Permisos de `anon` y `authenticated`.** Les revoca el acceso a todas las tablas y los privilegios por defecto. Deja políticas RLS con la regla temporal como defensa en profundidad.
  - **RPC públicas.** Las redefine como `SECURITY DEFINER` con `search_path = ''`.
  - **ETL.** Crea `acquire_sync_lock`, `release_sync_lock` y `close_orphan_sync_runs`.
  - **Limpieza.** Amplía `cleanup_old_tenders` para borrar stubs sin publicación.
- **Impacto:** el cambio de 0 a `NULL` es intencional y no es reversible, porque 0 nunca fue un monto conocido. `amount_visibility` queda `NULL` hasta el siguiente detalle de cada licitación.
- **Recuperación:** las funciones anteriores pueden recrearse desde 0001 y 0002. Volver a abrir las tablas a `anon` no se recomienda.

### 202612210002 · Detección de cambios e ingesta incremental

- **Hallazgos:** B-2 a B-6 y B-9.
- **Hace:**
  - **Nuevas columnas en `tenders`:** `key_dates`, `conditions`, `award` e `items_text`.
  - **`public.tender_events`.** Tabla con índice único para no duplicar eventos y sin acceso para `anon`.
  - **`private.tender_raw`.** Tabla opcional para la copia cruda.
  - **`ingest_tender`.** Ahora retorna `jsonb` (antes `uuid`). No escribe nada si el hash no cambió, hace UPSERT de ítems por `(tender_id, external_item_code)` y registra los eventos.
  - **Funciones nuevas:** `apply_listing_snapshot`, `mark_vanished_tenders` y `cleanup_raw_payloads`.
- **Compatibilidad:** se hace `drop` y `create` de `ingest_tender` porque cambia el tipo de retorno. El ETL anterior ignora el valor retornado. Se verificó con el Action del 21-dic-2026 a las 19:02 UTC, que corrió con el código viejo: 285 actualizaciones sin errores de esquema.
- **Recuperación:** las columnas y tablas nuevas pueden quedar aunque no se usen. Para volver al comportamiento anterior, se recrea `ingest_tender` desde 0001.

### 202612210003 · Búsqueda en español y API pública

- **Hallazgos:** D-9, D-10, D-11, Q-1 a Q-4, G-1, G-6, UX-4 y SEO.
- **Hace:**
  - **Extensión y configuración.** Activa `unaccent` y crea la configuración `public.es_unaccent`.
  - **Documento de búsqueda.** Reemplaza la columna generada `search_document` con pesos A–D, y su índice GIN.
  - **Núcleo de búsqueda.** Crea `private.tender_search`.
  - **`search_tenders`.** Nueva firma, que agrega `p_vigencia`, `p_with_amount` y `p_seen_after`, todos con valor por defecto.
  - **Funciones nuevas:** `export_tenders`, `get_tenders_by_codes`, `get_similar_tenders`, `get_filter_suggestions` y `get_sitemap_entries`.
  - **Funciones redefinidas:** `get_filter_options` y `get_tender_detail`.
- **Impacto:** reescribe la tabla `tenders` una vez al regenerar la columna. Con ~3.000 filas tomó segundos.
- **Compatibilidad con el frontend anterior:** se verificó el 21-dic-2026 con la clave publicable. Las cuatro llamadas RPC del código de `HEAD` (`search_tenders` con sus 19 parámetros con nombre, `get_tender_metrics`, `get_filter_options` y `get_sync_status`) responden 200. Hay dos diferencias:
  - `search_tenders` ya no entrega `description`; el frontend anterior no la mostraba.
  - `get_filter_options` entrega vacías las listas de categorías, comunas y organismos, porque esas opciones ahora van por sugerencias bajo demanda. Hasta desplegar el código nuevo, esos tres filtros aparecen vacíos en producción.
- **Nota:** el comentario de la sección 4 de este archivo dice "F-15", pero el hallazgo correcto es F-12. No se corrigió porque la migración ya está aplicada.
- **Recuperación:** volver a la búsqueda anterior requiere recrear `search_document` con la configuración `simple`, tal como está en 0001.

### 202612210004 · `updated_at` sólo con cambios de contenido

- **Hallazgos:** B-5 y D-8.
- **Hace:**
  - Crea `private.set_tender_updated_at()`, que compara la fila nueva con la anterior sin contar las columnas de seguimiento (`last_synced_at`, `next_enrichment_at`, intentos, etc.).
  - Reemplaza el disparador `tenders_set_updated_at`.
- **Verificación real:** al re-ingerir `4486-49-LE26` sin cambios, `updated_at` no se movió.
- **Recuperación:** recrear el disparador con `public.set_updated_at()`.

### 202612210005 · Extracto desde el campo que coincide

- **Hallazgo:** Q-3.
- **Hace:** `create or replace` de `private.tender_search` con la misma firma. `ts_headline` usa la descripción si coincide, luego los ítems y luego el título.
- **Verificación real:** 50 de 50 resultados de "construccion" con el extracto marcado.
- **Recuperación:** volver a aplicar la definición de 0003.

### 202612210006 · Facetas con conteo y agenda de cierres

- **Para qué:** el rediseño de la portada muestra cuántas licitaciones hay por región, área de negocio, tipo y día de cierre para la búsqueda actual.
- **Hace:**
  - **`private.tender_matches`.** Concentra en una sola función todos los predicados de filtro de la búsqueda (ventana pública, texto, código, región, comuna, organismo, estado, montos, tipo, cierre, novedades, vigencia, rubro y categoría). Retorna sólo `id`.
  - **`private.tender_search`.** `create or replace` con la misma firma y la misma salida; ahora filtra con `tender_matches`, así que la búsqueda y las facetas no pueden divergir.
  - **`public.search_facets`.** `SECURITY DEFINER` con `search_path = ''`, los mismos 19 parámetros que `search_tenders` y salida `jsonb` con `total`, `closing_days` (14 días desde hoy en `America/Santiago`), `closing_later`, `regions`, `rubrics` y `tender_types`. Cada faceta se cuenta sin su propio filtro; la de región además ignora la comuna.
  - **Permisos.** Ninguna de las tres funciones queda para `public`; `anon` y `authenticated` sólo pueden ejecutar `search_facets`.
- **Verificación real (21-dic-2026):** `search_facets()` devolvió `total` 561, igual al `total_count` de `search_tenders` para los mismos filtros, con 16 regiones. Tarda ~150 ms con red incluida, ~280 ms con texto.
- **Recuperación:** quitar `search_facets` y volver a aplicar la definición de `tender_search` de 0005; `tender_matches` puede quedar sin uso.

### 202612220007 · Compra Ágil junto a las licitaciones

- **Para qué:** la portada separa licitaciones, compras ágiles y ambas. Las compras ágiles vienen de la API v2 (`api2.mercadopublico.cl/v2/compra-agil`) y se guardan en `public.tenders`, para que la búsqueda, las facetas, la agenda, la ficha, Seguidas y la exportación sirvan para los dos mecanismos sin duplicar código.
- **Hace:**
  - **`tenders.mechanism`.** Columna generada desde el código oficial: `-COTaa` al final es `compra_agil`, cualquier otro es `licitacion`. La guía de la API v2 (v3.0, mayo 2026) define ese formato y ningún código de licitación lo usa. Lleva el índice `(mechanism, published_at desc)`. El disparador de `updated_at` la excluye, igual que `search_document`.
  - **Enlace oficial.** El check de `official_url` acepta además `https://buscador.mercadopublico.cl/ficha?code=…`, sólo para códigos `-COTaa`.
  - **`public.source_cursors`.** Cursor incremental por fuente (`synced_until`, `last_success_at`, `last_snapshot_at`, `last_error`). Tiene RLS y ningún permiso para `anon` ni `authenticated`; sólo `service_role` lee y escribe.
  - **`sync_runs.source`.** Vale `'licitaciones'` (valor por defecto) o `'compra_agil'`. `get_sync_status()` se recrea para mirar sólo las licitaciones: una sincronización de Compra Ágil exitosa no oculta que la de licitaciones está atrasada.
  - **`p_mechanism`.** Lo reciben `search_tenders`, `export_tenders`, `search_facets` y `get_tender_metrics`. Acepta `'licitacion'` (valor por defecto), `'compra_agil'` o `'todas'`; cualquier otro valor no filtra. Como cambia la firma, las cuatro funciones y las privadas `tender_matches` y `tender_search` se borran y se crean de nuevo. Siguen siendo `SECURITY DEFINER` con `search_path = ''` y con la misma salida.
  - **`search_facets.mechanisms`.** Cuenta cada mecanismo sin su propio filtro, para mostrar los números del selector "Tipo de compra".
  - **`mark_vanished_tenders`.** Sólo considera licitaciones: el listado `activas` de la v1 no trae compras ágiles, y sin este filtro las marcaría como desaparecidas.
  - **`cleanup_compras_agiles(p_retention_days)`.** Borra compras ágiles publicadas hace más de N días; las que no tienen fecha de publicación se miden por `created_at`. Acepta de 8 a 365 días y nunca toca licitaciones. El valor por defecto en SQL es 14; el workflow pasa `CA_RETENTION_DAYS=10`. Sólo la ejecuta `service_role`.
- **Compatibilidad con el frontend desplegado:** se verificó el 22-dic-2026 con la clave publicable. Las llamadas sin `p_mechanism` (búsqueda, facetas, exportación, métricas y estado de sincronización) responden igual que antes y devuelven sólo licitaciones. `anon` recibe 401 en `cleanup_compras_agiles` y en `source_cursors`.
- **Orden de despliegue:** el ETL v1 desplegado antes de este cambio no filtra por mecanismo. Si encuentra compras ágiles en la tabla, gasta su presupuesto pidiéndolas a la v1. Por eso no se cargan compras ágiles en producción hasta que `scripts/sync-tenders.ts` con `.eq("mechanism", "licitacion")` esté en `main`. Ver [DEPLOYMENT_CHECKLIST.md](DEPLOYMENT_CHECKLIST.md).
- **Recuperación:**
  1. Borrar las compras ágiles con `cleanup_compras_agiles(8)` o con `delete … where mechanism = 'compra_agil'`.
  2. Recrear las funciones con la firma de 0006; `tender_search` y `search_facets` están en 202612210006, `search_tenders` y `export_tenders` en 202612210003, y `get_tender_metrics` en 202612210001.
  3. La columna, el cursor y `sync_runs.source` pueden quedar sin uso.

### 202612220008 · Búsqueda más amplia y estado por fuente

- **Para qué:** el 22-dic-2026, comparando con otro buscador, «pagina web» no encontraba compras que dicen «sitio web», y una búsqueda de varias palabras sin coincidencias exactas no mostraba nada. Además, la cabecera sólo informaba la actualización de las licitaciones, también en la pestaña de compras ágiles.
- **Hace:**
  - **`private.search_query(p_q, p_alternatives)`.** Arma la consulta: `websearch_to_tsquery` de lo escrito, combinado con OR con cada variante. Usa como máximo 8 variantes de 200 caracteres cada una. Si lo escrito son sólo palabras vacías ("de la"), no suma variantes, para que la búsqueda siga cayendo al nombre (LIKE). No la ejecutan `anon` ni `authenticated`.
  - **`p_q_alt text[]`.** Lo reciben `search_tenders`, `export_tenders` y `search_facets`, y las privadas `tender_matches` y `tender_search`. Lleva las variantes con sinónimos que arma la aplicación (`src/lib/search-query.ts`). La relevancia suma 1 a lo que calza con lo escrito (`ts_rank_cd` con normalización 32 queda bajo 1), así que va antes que lo que calza sólo por un sinónimo. Fuera de eso, los cuerpos son los de 0007: la migración se generó desde ellos y la diferencia se revisó línea por línea.
  - **"Alguna de las palabras".** No tiene SQL propio: la aplicación envía `"aseo or oficinas"` en `p_q`, que `websearch_to_tsquery` ya entiende.
  - **`get_sync_status(p_source)`.** Admite `'licitaciones'` (valor por defecto) o `'compra_agil'`; cualquier otro valor se trata como licitaciones. Sigue devolviendo sólo fechas y estado.
- **Compatibilidad:** `p_q_alt` y `p_source` son opcionales y van al final. Por eso la versión anterior de la aplicación funciona igual con esta base, lo que se verificó como `anon` el 22-dic-2026: búsqueda sin `p_q_alt` y estado sin argumento. A la inversa, la aplicación nueva no envía `p_q_alt` cuando no hay sinónimos y pide el estado de licitaciones sin argumento.
- **Recuperación:** recrear las cinco funciones de búsqueda y `get_sync_status()` con los cuerpos de 0007, y borrar `private.search_query`. No hay datos involucrados.

### 202612220009 · La consulta de texto se arma una vez por búsqueda

- **Para qué:** el 22-dic-2026 la búsqueda «software or pagina web or plataforma web or aplicacion movil or desarrollo web» en compras ágiles falló por `statement timeout` (incidente `44a3d00a`). En `private.tender_matches`, el CTE `params` se usa una sola vez, así que Postgres lo integraba a la consulta y evaluaba `private.search_query` en cada fila de la ventana pública (~7.000). Con las 8 variantes de sinónimos eran nueve `websearch_to_tsquery` por fila: 2,3 s en `search_tenders` y 13,3 s en `search_facets`, que llama seis veces a `tender_matches`. El límite de `anon` es 3 s.
- **Hace:** recrea `private.tender_matches` con la misma firma, el mismo cuerpo y los mismos permisos, y sólo cambia `with params as materialized`. `private.tender_search` no lo necesita, porque usa `params` varias veces y Postgres ya lo materializa.
- **Resultado:** la misma búsqueda, como `anon`, tarda 0,2 s en `search_tenders` y 0,25–0,3 s en `search_facets`, con los mismos resultados.
- **En la aplicación:** con "or", los sinónimos ahora se envían como ramas sueltas (`"sistema informático or sitio web or portal web or app móvil"`) y no como 8 copias de la búsqueda entera. La consulta baja de 167 a 33 nodos.
- **Recuperación:** volver a crear la función con el cuerpo de 0008 (sin `materialized`). No hay datos involucrados.

### 202612230010 · Cuentas, seguidas en la cuenta y avisos

- **Para qué:** etapa 1 de [perfil-alertas-prediccion-2026-12-23.md](perfil-alertas-prediccion-2026-12-23.md). Con una cuenta (Google o enlace al correo, vía Supabase Auth), las seguidas, etapas, notas y descartes dejan de vivir sólo en el navegador, y la cuenta recibe avisos cuando cambia el plazo o el estado de lo que sigue y cuando se acerca su cierre.
- **Tablas nuevas**, todas con RLS y políticas sólo para la persona dueña (`user_id = (select auth.uid())`). `anon` no tiene ningún permiso:
  - **`public.follows`.** `user_id` (por defecto `auth.uid()`, borra en cascada con `auth.users`), `external_code` (validado con el formato oficial), `stage` (`revisar`, `preparando` o `enviada`), `note` (máximo 280), `created_at` y `updated_at`. Clave `(user_id, external_code)`.
  - **`public.dismissals`.** Descartes, con clave `(user_id, external_code)`.
  - **`public.notifications`.** Avisos con copia propia del código, el título y los valores anterior y nuevo, sin llave foránea a `tenders`, para que sigan legibles cuando la licitación sale de la base. Un índice único evita duplicados por `(user_id, external_code, kind, old_value, new_value)`.
- **Permisos de `authenticated`:** lee, crea y borra sus seguidas y descartes; en `follows` sólo puede actualizar `stage` y `note`. En `notifications` sólo lee y actualiza `read_at`: los avisos los crea el sistema.
- **Límites:** el disparador `private.enforce_account_limits()` deja hasta 100 seguidas y 500 descartes por cuenta. Responde con `hint = 'account_limit'`, que la aplicación traduce a un 409.
- **Avisos por cambios:** el disparador `tender_events_notify` (`private.notify_followers()`, `SECURITY DEFINER`) crea un aviso para cada cuenta que sigue la licitación cuando llega un evento de cierre ampliado o cambiado, de monto o de estado. No avisa los pasos a Cerrada o En evaluación, que son esperables, ni los eventos de adjudicación o revocación, que ya vienen como cambio de estado.
- **Recordatorios de cierre:** `public.refresh_notifications(p_keep_days = 120)`, sólo para `service_role`, crea un aviso cuando faltan 48, 24 o 3 horas para el cierre. Sólo lo hace si la seguida es anterior a ese umbral y su etapa no es "enviada", y no lo repite. También borra los avisos de más de 120 días. Los dos ETL la llaman al final.
- **Retención de seguidas:** `cleanup_old_tenders` y `cleanup_compras_agiles` se recrean con la misma firma y ya no borran licitaciones ni compras ágiles que alguna cuenta sigue. Esto fue autorizado el 23-dic-2026. La ventana pública de 7 días no cambia: la búsqueda y la portada siguen mostrando sólo esa semana, y la ficha de un código seguido ya resolvía los códigos fuera de la ventana.
- **Revisión diaria:** `public.followed_codes_to_recheck(p_hours, p_limit)`, sólo para `service_role`, entrega las licitaciones seguidas que están cerradas sin resultado final y no se consultaron en las últimas `p_hours` horas. El ETL las pone primero en la cola, para que la adjudicación llegue como aviso.
- **Importación:** `public.import_account_state(p_follows, p_dismissed)` (`SECURITY INVOKER`, para `authenticated`) suma lo guardado en el navegador al entrar por primera vez. Si un código ya está en la cuenta, gana lo de la cuenta. Respeta los límites y devuelve cuánto agregó y cuánto omitió.
- **Eliminar la cuenta:** `public.delete_my_account()` (`SECURITY DEFINER`) borra sólo `auth.users` de quien llama. Las seguidas, descartes y avisos se van en cascada.
- **Datos personales:** sólo el correo, en `auth.users`, que administra Supabase. Las tablas propias guardan el identificador de la cuenta, nunca el correo.
- **Verificación real (23-dic-2026):** se ejecutó una prueba completa dentro de una transacción con rollback (`set local role`). Comprobó el aviso por evento (sin aviso al pasar a Cerrada), un recordatorio de 48 h, la revisión diaria y el borrado en cascada. Después quedaron 0 usuarios y 0 avisos. Luego, el flujo completo en el navegador contra esta base pasó 19 de 19 controles (ver [TEST_RESULTS.md](TEST_RESULTS.md)).
- **Recuperación:**
  1. Borrar el disparador `tender_events_notify` y las tablas `notifications`, `dismissals` y `follows`.
  2. Borrar las funciones nuevas.
  3. Recrear `cleanup_old_tenders` con el cuerpo de 0001 y `cleanup_compras_agiles` con el de 0007.

  Las cuentas en `auth.users` pueden quedar o borrarse desde el panel de Supabase.

### 202612230011 · Recordatorios de cierre cada 15 minutos con pg_cron

- **Para qué:** hasta ahora `refresh_notifications` (0010) sólo se ejecutaba cuando terminaba un ETL. El cron de GitHub Actions corre con horas de atraso: el 22 y 23-dic-2026 hubo corridas separadas por 4 a 8 horas. Con ese atraso, el recordatorio de 3 horas podía no crearse nunca.
- **Hace:**
  - activa `pg_cron` (incluida en Supabase) en `pg_catalog`;
  - programa `licitafoco-recordatorios`, que ejecuta `select public.refresh_notifications(120)` cada 15 minutos;
  - programa `licitafoco-limpiar-historial-cron`, que todos los días a las 04:40 UTC borra el historial de `cron.job_run_details` de más de 7 días.

  Los dos trabajos corren como `postgres`. `cron.schedule` con nombre actualiza el trabajo si ya existe, así que repetir la migración no lo duplica.
- **Sin pg_cron:** si la extensión no está disponible, como en PGlite, la migración no hace nada. Los ETL siguen llamando a la función al terminar.
- **Sin cambios:** ChileCompra, la detección de cambios y la ventana pública siguen igual; esta migración sólo ejecuta una función que ya existía.
- **Verificación real (23-dic-2026):** `cron.job` muestra los dos trabajos activos. Una ejecución manual como `postgres` devolvió `{"purged": 0, "reminders": 0}`.
- **Recuperación:**

  ```sql
  select cron.unschedule('licitafoco-recordatorios');
  select cron.unschedule('licitafoco-limpiar-historial-cron');
  ```

  La extensión puede quedar instalada.

## Verificaciones útiles después de migrar

```sql
-- Migraciones registradas
select version, name from supabase_migrations.schema_migrations order by version;
-- anon no lee tablas (debe fallar con permiso denegado)
set role anon; select count(*) from public.tenders; reset role;
set role anon; select count(*) from public.follows; reset role;
-- Trabajos de pg_cron y sus últimas ejecuciones
select jobname, schedule, active from cron.job;
select jobid, status, start_time, return_message from cron.job_run_details order by start_time desc limit 5;
-- RLS activa en las tablas de cuentas (debe devolver 3 filas con true)
select relname, relrowsecurity from pg_class where relname in ('follows','dismissals','notifications') and relnamespace = 'public'::regnamespace;
-- Funciones SECURITY DEFINER sin search_path vacío (debe devolver 0 filas)
select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public','private') and p.prosecdef
  and not coalesce(p.proconfig, '{}') @> array['search_path=""'];
```
