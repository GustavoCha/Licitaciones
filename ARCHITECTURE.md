# Arquitectura de LicitaFoco

## Principios

1. **La navegación nunca llama a ChileCompra.** Toda lectura pública proviene de Supabase.
2. **Publicación significa `Fechas.FechaPublicacion`.** La fecha de creación de la respuesta es sólo metadato de consulta.
3. **Los fallos parciales no invalidan datos sanos.** Cada detalle se ingresa de forma transaccional y `sync_runs` distingue éxito, parcial y fallo.
4. **La clasificación es trazable.** Cada rubro deriva de una regla de prefijo UNSPSC y conserva el código coincidente.
5. **Los secretos tienen un solo ámbito.** El ticket y la Secret Key viven únicamente en el proceso ETL.

## Componentes

| Componente | Responsabilidad |
| --- | --- |
| Next.js App Router | Server Components, validación de URL, SEO, exportaciones (CSV, Atom, iCalendar) y presentación |
| Supabase PostgreSQL | Persistencia, RLS, búsqueda en español, métricas, sugerencias, detección de cambios y transacciones de ingesta |
| `ChileCompraClient` | API v1 de licitaciones: autenticación por query string, timeout, cuota, rate gate, backoff y errores tipados |
| `CompraAgilClient` | API v2 de Compra Ágil: ticket en el header, la misma cola serial y el mismo presupuesto, y la respuesta `{success, payload, errors}` tipada |
| `sync-tenders.ts` | Licitaciones: extract, transform, load, checkpoint, reanudación, retención y revalidación de la caché web |
| `sync-compra-agil.ts` | Compras ágiles: listado incremental por cursor, foto diaria de las publicadas, detalle de las abiertas y retención propia |
| GitHub Actions | CI (audit, lint, tipos, pruebas, build, E2E) y sincronización cada hora (minuto 17): primero licitaciones, después compras ágiles |
| Vercel | Hosting del frontend, Route Handlers y `/api/health` |
| Supabase Auth | Cuentas con Google o enlace al correo. La sesión vive en cookies `httpOnly` que sólo leen los Route Handlers (`@supabase/ssr`); el navegador nunca habla con Supabase |

## Modelo de datos

| Tabla | Contenido |
| --- | --- |
| `tenders` | Entidad principal: estado, fechas, comprador, monto, visibilidad del monto y moneda. |
| `categories` | Catálogo UNSPSC observado en la API. |
| `tender_items` | Productos o servicios solicitados, con UPSERT por `(tender_id, external_item_code)` para que los ids sean estables. |
| `tender_categories` | Relación muchos-a-muchos derivada de los ítems. |
| `rubrics`, `rubric_unspsc_rules`, `tender_rubrics` | Taxonomía amigable configurable por prefijos UNSPSC y clasificación materializada con el código que coincidió. |
| `tender_events` | Cambios detectados (`closing_extended`, `closing_changed`, `status_changed`, `amount_changed`, `items_changed`, `awarded`, `revoked`), con valor anterior, valor nuevo y fuente. Un índice único impide duplicados. |
| `sync_runs` | Auditoría, contadores, cuota, error resumido, checkpoint y métricas en `metadata`. `source` distingue `licitaciones` de `compra_agil`. |
| `source_cursors` | Cursor incremental de Compra Ágil: hasta dónde se leyó, último éxito y última foto completa. Sólo para `service_role`. |
| `private.sync_lock` | Candado que impide dos sincronizaciones simultáneas. |
| `private.tender_raw` | Copia cruda opcional del detalle, sin datos personales y con retención de 14 días. |
| `follows`, `dismissals` | Seguidas (con etapa y nota) y descartes de cada cuenta, con clave `(user_id, external_code)`. RLS sólo para la persona dueña; máximo 100 y 500. |
| `notifications` | Avisos de cada cuenta: cambio de plazo, de monto o de estado de una seguida, y recordatorio de cierre a 48, 24 y 3 h. Copia el código y el título para seguir legible cuando la licitación sale de la base. |

`tenders` guarda además:

- el control de enriquecimiento (`enrichment_status`, intentos, próximo intento, último error resumido);
- los datos documentados del detalle: `key_dates`, `conditions` y `award`, este último sin personas;
- `items_text` desnormalizado para la búsqueda;
- `search_document`, una columna generada y ponderada;
- `mechanism`, una columna generada desde el código oficial: `compra_agil` si termina en `-COTaa` y `licitacion` en otro caso.

`updated_at` sólo avanza cuando cambia un campo de contenido.

Las relaciones dependientes usan `ON DELETE CASCADE`, así que la retención elimina ítems, clasificaciones y eventos en la misma transacción. El esquema `private` no lo expone PostgREST.

## Pipeline

### Extract

1. **Listado `estado=activas`.** Una solicitud trae unas 4.000 filas con código, nombre, estado y cierre de todas las abiertas. `apply_listing_snapshot` actualiza lo que cambió, registra los eventos y marca esas licitaciones para un detalle. `mark_vanished_tenders` marca para revisión las publicadas que salieron de la lista.
2. **Listados por fecha** (`fecha=DDMMAAAA`) de la ventana móvil, por defecto 3 días. Crean registros base para los códigos nuevos.
3. **Detalle.** Se pide si la licitación es nueva, si el listado detectó un cambio o si pasaron `SYNC_DETAIL_REFRESH_HOURS` (72 h). Si el listado `activas` falló en ese run, el umbral es `SYNC_FALLBACK_REFRESH_HOURS` (12 h).
4. **Prioridad de la cola:**
   1. los pendientes;
   2. los que tienen menos intentos;
   3. los más antiguos.

   Así, los códigos que fallan de forma persistente no bloquean a los nuevos.

El cliente serializa las solicitudes (`SYNC_CONCURRENCY=1`, separadas por `SYNC_REQUEST_INTERVAL_MS=3000`) y cada intento consume el presupuesto `SYNC_REQUEST_BUDGET`. Los errores tipados determinan qué pasa después:

| Error | Efecto |
| --- | --- |
| `TicketInvalidError` (203) | Detiene el run. |
| `ConcurrentRequestError` (10500) | Espera larga y reintento. |
| `ChileCompraHttpError` 429 (`rate_limited`) | Espera al menos 60 s y, si persiste, detiene el run. |
| `ChileCompraRecordError` (500 con `Codigo 10000`) | No se reintenta y no afecta al resto. |
| `ApiPayloadError` | La respuesta no cumple el contrato, por ejemplo cuando `Cantidad` no coincide con `Listado`. |

### Transform

- Zod valida la envoltura, el listado y el detalle con campos opcionales.
- Las fechas sin offset se interpretan como hora local de `America/Santiago` (con horario de verano) y se guardan en UTC.
- El texto externo se convierte a texto plano y se acota por longitud.
- El estado se conserva desde la glosa oficial o se normaliza desde el código conocido.
- `CodigoCategoria` o, en su ausencia, `CodigoProducto` alimentan UNSPSC.
- El monto oculto (`VisibilidadMonto = 0`), ausente o no positivo queda `NULL`; nunca se convierte a cero.
- Las fechas clave, las condiciones y la adjudicación se toman sólo de campos documentados. No se guardan nombres, RUT, correos ni teléfonos de personas.
- Se calcula un SHA-256 del detalle normalizado (`detail_hash`).

### Load

- `ingest_tender(jsonb)` trabaja en una transacción:
  - **Sin cambios.** Si el hash es igual, sólo actualiza el seguimiento.
  - **Con cambios.** Hace UPSERT de la licitación y de sus ítems, actualiza categorías y rubros, y registra los eventos.
  - Retorna el resultado: `inserted`, `updated` o `unchanged`.
- El checkpoint guarda los códigos pendientes cada 25 detalles, y `--resume=<id>` procesa sólo `remainingCodes`.
- Al terminar se ejecutan:
  - `cleanup_old_tenders`: retención y stubs sin publicación;
  - `cleanup_raw_payloads`;
  - `POST /api/revalidate`, si hubo cambios y `REVALIDATE_SECRET` y `SITE_URL` (https) están configurados.
- Cada run guarda en `sync_runs.metadata`:
  - los resultados (insertadas, actualizadas, sin cambios);
  - las escrituras y los detalles evitados;
  - los eventos por tipo y los errores por tipo;
  - la cobertura por campo;
  - las solicitudes del run y del día.

### Compra Ágil (API v2)

`npm run sync:compra-agil` corre en el mismo workflow, después de las licitaciones, con su propio presupuesto (`CA_REQUEST_BUDGET`, 250), un tope de duración (`CA_MAX_MINUTES`, 25) y el mismo candado. Pasado ese tope, `RequestBudget` responde como si se hubiera gastado el presupuesto y el run termina ordenado: guarda lo hecho y deja el resto para la hora siguiente. Antes de empezar suma las solicitudes del día de ambas fuentes y no pasa de `SYNC_DAILY_REQUEST_CAP` (9.000).

1. **Plan** (`src/lib/sync/compra-agil-plan.ts`):
   - **Incremental.** Pide las compras que cambiaron desde el cursor, con un solape de `CA_OVERLAP_MINUTES` (15).
   - **Foto inicial.** Sin cursor, o con un cursor de más de 72 h, pide las compras en estado publicada de los últimos 30 días.
   - **Foto diaria.** Cada `CA_SNAPSHOT_HOURS` (24) repite esa foto como respaldo. Sólo empieza si quedan al menos 100 solicitudes, para no dejar el cursor atrás.
   - **Ventanas grandes.** Una ventana con más de 9.500 resultados se parte en dos, porque la API entrega hasta 10.000.
2. **Listado.** 50 por página. Los códigos conocidos se actualizan con `apply_listing_snapshot`; los nuevos se crean con `ingest_tender` (fuente `listing`).
3. **Detalle.** Se pide sólo para las abiertas que cierran en más de 30 minutos. Primero van las que no tienen detalle y luego las que cierran más tarde. Trae productos, dirección y plazo de entrega, llamado y ofertas recibidas. No se guardan los proveedores que cotizan.
4. **Cursor.** Avanza sólo si las ventanas del incremental terminaron, y `last_snapshot_at` sólo si la foto terminó.
5. **Retención.** `cleanup_compras_agiles(CA_RETENTION_DAYS)` (10 días), y luego la revalidación de la caché.

La v2 entrega hora de Chile aunque termine en "Z". `parseCompraAgilDate` la lee como `America/Santiago` y `formatCompraAgilInstant` arma los parámetros con el mismo formato.

Ante un 429 por ráfaga, el cliente espera de 60 a 120 s y reintenta una vez. Un 403 es un ticket inválido y detiene el run.

El ETL de licitaciones filtra `mechanism = 'licitacion'` al elegir qué detallar, y `mark_vanished_tenders` ignora las compras ágiles: el listado `activas` de la v1 no las trae.

## Consultas públicas

Todas las RPC públicas son `SECURITY DEFINER`, usan `search_path = ''` y nombres calificados, imponen la ventana pública dentro de la función y no usan SQL dinámico.

| RPC | Uso |
| --- | --- |
| `search_tenders` | Búsqueda, filtros, orden y paginación (máximo 50). Delega en `private.tender_search`. |
| `search_facets` | Con los mismos filtros: conteo por región, área, tipo y día de cierre (14 días más "después"). Cada faceta se cuenta sin su propio filtro. |
| `export_tenders` | Los mismos filtros, máximo 1.000 filas. Alimenta el CSV y el feed. |
| `get_tender_detail` | Ficha con fechas clave, condiciones, adjudicación, categorías, rubros y eventos. |
| `get_tenders_by_codes` | Seguidas, máximo 100 códigos. |
| `get_similar_tenders` | Abiertas que comparten categoría UNSPSC o área. |
| `get_filter_suggestions` | Organismo, comuna o categoría, bajo demanda y con tope. Nunca entrega el catálogo completo. |
| `get_filter_options` | Sólo catálogos pequeños: áreas, regiones, estados, monedas y tipos. |
| `get_tender_metrics`, `get_sync_status`, `get_sitemap_entries` | Métricas, estado y sitemap. El estado trae sólo fechas y estado, nunca errores; por defecto es el de las licitaciones y con `p_source => 'compra_agil'` el de Compra Ágil. |

`search_tenders`, `search_facets`, `export_tenders` y `get_tender_metrics` reciben `p_mechanism`. Las tres primeras reciben además `p_q_alt`, con las variantes de la búsqueda (ver Búsqueda). Acepta `licitacion` (valor por defecto), `compra_agil` o `todas`. `search_facets` agrega `mechanisms`, el conteo de cada mecanismo sin su propio filtro, que alimenta el selector "Tipo de compra" de la portada.

### Búsqueda

- **Configuración.** `public.es_unaccent` es una copia de `spanish` con `unaccent`: "construccion" encuentra "construcción" y "computadores" encuentra "computador".
- **Pesos:**

  | Peso | Campo |
  | --- | --- |
  | A | título |
  | B | ítems |
  | C | descripción |
  | D | organismo y código |

- **Consulta.** Usa `websearch_to_tsquery`, que admite frases entre comillas, `-exclusión` y `or`. Exige todas las palabras.
- **Sinónimos.** `src/lib/search-query.ts` tiene una lista corta de equivalencias de compras públicas («página web», «sitio web» y «portal web»; «aseo» y «limpieza»; «mantención» y «mantenimiento»…). Con ella arma variantes de lo escrito y las envía en `p_q_alt`. `private.search_query` las combina con OR, con un máximo de 8, y `private.tender_matches` arma esa consulta una sola vez por búsqueda (migración 0009). Cada variante sigue exigiendo todas sus palabras. Si la búsqueda ya usa "or", cada sinónimo va como una rama más (`"sistema informático or sitio web"`) y no como una copia entera de la búsqueda. Lo escrito entre comillas, lo excluido con guion y los códigos no se cambian. La lista vive en TypeScript para que el modo demo use exactamente las mismas variantes.
- **Alguna de las palabras.** Si nada coincide con todas, `getDashboardData` repite la búsqueda, las facetas y la agenda con `match: "any"`, que envía `"aseo or oficinas"`. La portada lo avisa sobre la lista y la exportación hace lo mismo. Sólo aplica con dos o más palabras con contenido y sin comillas, guiones ni códigos. Si las facetas fallaron y no es la primera página, no se amplía, porque no se sabe si hubo coincidencias exactas. El feed Atom nunca se amplía. Las pestañas anuncian lo que mostrará cada una al abrirla (`looseMechanismCounts`): sus coincidencias exactas si las hay y, si no, las que tienen alguna palabra.
- **Respuesta.** Con `q`, el orden por defecto es la relevancia (`ts_rank_cd`), más 1 para lo que calza con lo escrito: así va antes que lo que calza sólo por un sinónimo. Cada fila trae un extracto con `ts_headline` del campo que coincidió y la lista `matched_fields`.
- **Montos.** Se comparan sólo dentro de una moneda, CLP si no se elige otra.
- **Un solo filtro.** `private.tender_matches` contiene todos los predicados. `tender_search` y `search_facets` filtran con ella, así que la lista, la agenda y las facetas siempre cuentan lo mismo (lo vigila `tests/db/facets.test.ts`).

## Seguridad y RLS

- **Acceso de `anon` y `authenticated`.** No tienen privilegios sobre tablas ni secuencias, y los privilegios por defecto también están revocados para objetos futuros. Sólo pueden ejecutar las RPC públicas de la tabla anterior.
- **RLS.** Sigue activo como defensa en profundidad: lectura con la misma regla temporal y ninguna política de escritura.
- **ETL.** La Secret Key opera con el rol `service_role`, que es el único que puede ejecutar `ingest_tender`, `apply_listing_snapshot`, `mark_vanished_tenders`, las limpiezas y el candado.
- **Datos personales.** No se persisten nombres, correos, teléfonos ni RUT de personas responsables o proveedores personas naturales. La copia cruda opcional se sanea antes de guardarse. De quien usa una cuenta se guarda sólo el correo, en `auth.users`, que administra Supabase; las tablas propias usan el identificador de la cuenta.
- **Cuentas.** `authenticated` sólo ve y cambia sus filas de `follows`, `dismissals` y `notifications`, con `user_id = (select auth.uid())`. En `follows` sólo puede actualizar `stage` y `note`; en `notifications`, sólo `read_at`. Los avisos los crean un disparador sobre `tender_events` y `refresh_notifications`, que ejecuta el ETL. `delete_my_account` borra la cuenta de quien llama y todo lo suyo en cascada.
- **Rutas de cuenta.** Están bajo `/api/cuenta`, `/api/auth` y `/auth`. Las que cambian algo exigen que el `Origin` sea el mismo sitio, validan el cuerpo con Zod y responden con `Cache-Control: private, no-store`. Ingresar con Google empieza en un enlace (`GET /auth/google`) y no en un formulario, porque la CSP limita `form-action` al propio sitio. La vuelta después de ingresar sólo acepta rutas internas.
- **CSP:** `default-src 'self'`, `connect-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'` y `form-action 'self'`. `script-src` mantiene `'unsafe-inline'` (ver la decisión A de [docs/PRODUCT_DECISIONS.md](docs/PRODUCT_DECISIONS.md)).

## Caché

Las consultas server-side usan `unstable_cache` con claves y tiempos separados. Todas llevan el tag `tenders`:

| Consulta | Duración |
| --- | --- |
| Búsqueda | 300 s |
| Facetas y agenda | 300 s |
| Métricas | 300 s |
| Ficha | 300 s |
| Seguidas | 300 s |
| Opciones | 900 s |
| Similares | 900 s |
| Sugerencias | 900 s |
| Estado del sync | 60 s |
| Sitemap | 3.600 s |

La clave de la búsqueda es el filtro ya validado y normalizado, así que las variantes de una misma URL comparten la entrada. Tras una carga con cambios, el sync llama a `POST /api/revalidate`, que ejecuta `revalidateTag("tenders", "max")`. Sin secreto configurado, la caché simplemente expira. La frescura real siempre se comunica con `lastSuccessfulAt` y `/api/health`.

## Estado en el navegador y en la cuenta

Seguidas (máximo 100), descartadas (máximo 500), búsquedas recientes (máximo 5), la fecha de la última visita, la etapa de cada seguida (por revisar, preparando oferta, oferta enviada) y una nota de hasta 280 caracteres se guardan en `localStorage` (`src/lib/browser-store.ts`, con `useSyncExternalStore`). Dejar de seguir borra la etapa y la nota. Además hay una cookie de interfaz, `lf-agenda` (`src/lib/preferences.ts`), que guarda si la agenda está oculta para que el servidor la respete desde el primer render. Los datos de las seguidas se piden a `/api/seguidas`, que valida y deduplica los códigos; `/api/seguidas/calendario` arma un `.ics` con los plazos futuros de hasta 100 seguidas.

Con sesión (`src/lib/account-client.ts`), la cuenta manda:

- **Carga.** Cada página pide `/api/cuenta` una vez y copia las seguidas, etapas, notas y descartes de la cuenta en `localStorage`, así que el resto de la interfaz no cambia.
- **Cambios.** Cada cambio se guarda en el navegador y se envía a la cuenta. Si falla, se vuelve a copiar el estado de la cuenta y se avisa. Los cambios hechos mientras la cuenta carga se guardan y se aplican después.
- **Primer ingreso.** La primera vez que una cuenta entra desde un navegador, lo que había en él se importa (`import_account_state`). Si un código ya está en la cuenta, gana lo de la cuenta. Ese navegador queda marcado con `licitafoco:cuenta`, un resumen sha256 de la cuenta, para no repetir la importación.
- **Cerrar sesión.** Borra del navegador las seguidas, etapas, notas y descartes.

Las cookies de sesión de Supabase son `httpOnly`, `SameSite=Lax` y `Secure` en producción; además está `lf-volver`, que guarda la ruta de vuelta durante una hora. Con `DEMO_MODE=true` o sin configuración de Supabase, las cuentas se apagan y todo funciona sólo con el navegador.

## Avisos

- **Cambios de una seguida.** Cuando el ETL registra un evento de cierre ampliado o cambiado, de monto o de estado, el disparador `tender_events_notify` crea un aviso para cada cuenta que sigue esa licitación. No avisa los pasos a Cerrada o En evaluación, que son esperables. La adjudicación y la revocación llegan como cambio de estado.
- **Recordatorios de cierre.** `refresh_notifications` crea avisos cuando faltan 48, 24 o 3 horas para el cierre. La ejecuta `pg_cron` en la propia base cada 15 minutos (migración 0011), para no depender de los atrasos del cron de GitHub, y también cada ETL al terminar. Sólo los crea si la seguida es anterior a ese momento y su etapa no es "oferta enviada". Los avisos se borran a los 120 días.
- **Retención y revisión.** Las licitaciones y compras ágiles seguidas no se borran por retención. Las licitaciones seguidas que cerraron sin resultado se vuelven a pedir una vez al día, primero en la cola, para que la adjudicación llegue como aviso. La ventana pública de 7 días no cambia: la ficha de un código seguido ya resolvía los códigos fuera de ella.
- **Interfaz.** La campana del encabezado muestra cuántos avisos hay sin leer y abre un panel con los últimos 20, sin salir de la página (`src/components/notifications-bell.tsx`, sobre el mismo `Dropdown` de los menús). Cada aviso lleva a la ficha de su licitación, y "Ver todos los avisos" lleva a `/avisos`. Abrir el panel o la página los marca como leídos. Los avisos por correo son la etapa 2.

## Vista rápida

Desde un listado, el título abre la ficha en un `<dialog>` lateral sin perder la búsqueda. Usa una ruta paralela `@modal` con la ruta interceptada `(.)licitaciones/[codigo]`: la URL cambia a la ficha, Esc o "Atrás" cierra el panel, y una recarga o un enlace compartido abre la página completa. `@modal/default.tsx` devuelve `null` para el resto de las rutas.

## Dirección visual

Sigue siendo **Framed sheet** (superficies planas, borde fino, sin gradientes ni sombras), rediseñada el 21-dic-2026:

- **Paleta** (`src/app/globals.css`, `@theme`): tinta azul `#16233F` con dos grises (`#46546F`, `#66738B`), papel `#F2F4F7`, líneas `#D6DCE5`, y violeta timbre `#5A2A82` sólo para acciones y selección. El estado tiene tres colores propios: vence (`#B42318`), pronto (`#8F4E07`) y abierta (`#1D6F47`). Todos superan 4,5:1 sobre blanco.
- **Tipografía**: Archivo autoalojada con eje de ancho; los titulares y los días van condensados y en extra negrita, el resto en ancho normal con cifras tabulares.
- **Elemento propio**: la agenda de cierres, una tira de 14 días con barras que filtran por fecha. El plazo es lo que decide si vale la pena postular, así que manda en la portada y en cada fila (bloque de fecha con borde de urgencia). La agenda se puede ocultar.
- **Pregunta de la portada**: “¿qué cierra pronto y encaja con mi negocio?”.
