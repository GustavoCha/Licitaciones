# Plan de implementación · Fases 0 y 1

Origen: [recon del 21-dic-2026](recon-2026-12-21.md), auditado sobre el commit `953e63c`. El trabajo se hizo sobre `main` a partir de `11d4777`; ese commit del equipo, "Make ChileCompra sync resilient to rate limits", se conservó sin revertir nada. Los IDs son los del recon.

Fecha de corte: 21-dic-2026. Resultados de pruebas: [TEST_RESULTS.md](TEST_RESULTS.md). Decisiones abiertas: [PRODUCT_DECISIONS.md](PRODUCT_DECISIONS.md).

## Leyenda

| Estado | Significado |
| --- | --- |
| ✅ Validado | Implementado y verificado con pruebas automáticas o contra Supabase y ChileCompra reales. |
| 🟡 Pendiente de validación | Implementado y probado localmente; falta verlo en producción, porque Vercel y el Action siguen con el código anterior hasta el despliegue. |
| ◐ Parcial | Una parte está implementada; la columna "Dependencias" explica lo que falta. |
| ⏳ Pendiente | No se implementó en esta iteración. |
| ⚖ Decisión | Requiere una decisión de producto antes de implementarse. |

Abreviaturas de pruebas:

- **U**: `tests/unit/*.test.ts`
- **DB0** y **DB1**: `tests/db/phase0.test.ts` y `tests/db/phase1.test.ts`, ejecutadas con PGlite sobre las migraciones reales.
- **E2E**: `tests/e2e/*.spec.ts`, con Playwright en Chromium de escritorio y móvil.
- **Real**: verificación contra el proyecto Supabase y la API de ChileCompra.

## 3.1 Datos e ingesta (D)

| ID | Prioridad | Descripción | Estado | Archivos | Pruebas | Evidencia | Dependencias / decisión |
| --- | --- | --- | --- | --- | --- | --- | --- |
| D-1 | Alta | Errores de la API con HTTP 2xx tratados como lista vacía. | ✅ | `src/lib/chilecompra/errors.ts`, `client.ts`, `schemas.ts` | U `client.test.ts`, `chilecompra-errors.test.ts`, `normalizer.test.ts` | El 203 lanza `TicketInvalidError`, que es fatal. Si `Cantidad ≠ Listado.length`, se lanza `ApiPayloadError`. | — |
| D-2 | Alta | Error 10500 por concurrencia. | ✅ | `.github/workflows/data-sync.yml` (`SYNC_CONCURRENCY=1`, grupo `concurrency`), migración 0001 (`acquire_sync_lock`), `retry.ts` | U `client.test.ts`, `retry.test.ts`; DB0 "impide dos ejecuciones simultáneas" | El 10500 lanza `ConcurrentRequestError` y se reintenta con espera; además se detectó dentro del cuerpo de un 429. | — |
| D-3 | Media | `MontoEstimado: 0` se guardaba como 0. | ✅ | `normalizer.ts`, migración 0001 | U `normalizer.test.ts`; DB0 "corrigen montos cero", "guarda montos no positivos como NULL" | La migración convierte los montos 0 existentes en `NULL`. El cambio es intencional y no es reversible. | — |
| D-4 | Media | Un texto de relleno pisaba el nombre real de una categoría UNSPSC. | ✅ | `ingest_tender` (0001 y 0002) | DB0 "no reemplaza un nombre UNSPSC real" | — | — |
| D-5 | Media | Los stubs sin `FechaPublicacion` nunca se limpiaban. | ✅ | `cleanup_old_tenders` (0001), `SYNC_STUB_RETENTION_DAYS` | DB0 "limpia stubs sin FechaPublicacion antiguos" | Lo mismo que B-8. | — |
| D-6 | Media | Las pruebas fallaban en Windows según la letra del disco (`c:` frente a `C:`). | ✅ | `scripts/run-vitest.mjs`, `package.json`, `vitest.config.mts` | `npm test` | Se ejecuta desde VS Code con la ruta `c:\pluz\…`. | — |
| D-7 | Media | La ingesta gastaba cuota de más (re-detalle completo cada 12 h). | ✅ (local) · 🟡 (producción) | `scripts/sync-tenders.ts`, `src/lib/sync/policy.ts`, migración 0002 | U `sync-policy.test.ts` | Sync real: listado `activas` con 3.837 filas y 902 coincidencias; `detailsAvoided` = 223 en un solo run. | Medir varios días con el Action ya desplegado. |
| D-8 | Media | No se distinguía qué cambió; los ítems se borraban y se reinsertaban. | ✅ | migraciones 0002 y 0004 | DB1 "un detalle idéntico no reescribe ítems", "updated_at sólo avanza…", "detecta plazo extendido, conserva ids" | Re-ingesta real de `4486-49-LE26`: resultado "unchanged", mismo hash y `updated_at` intacto. | — |
| D-9 | Media | No se podía buscar en los ítems. | ✅ | migraciones 0002 (`items_text`) y 0003 | DB1 "busca en ítems y explica por qué aparece" | — | — |
| D-10 | Media | La búsqueda no entendía español. | ✅ | migración 0003 (`es_unaccent`) | DB1 "ignora acentos y usa raíces en español" | En vivo, "construccion" devuelve 97 resultados y "computadores" 12. | — |
| D-11 | Baja | El filtro de monto mezclaba monedas. | ✅ | `private.tender_search` (0003) | DB0 "compara montos sólo dentro de una moneda" | Si no se elige otra moneda, se compara en CLP. | La conversión de monedas depende de la decisión 4. |
| D-12 | Baja | Predicados de fecha que no usaban índices. | ✅ | migraciones 0001 y 0003 (límites calculados como `timestamptz`) | DB0 "incluye la medianoche de hace 6 días…", "la ventana empieza a medianoche de Chile…" | Los límites de la ventana son instantes UTC (`public_window_start/end`). | Falta medir `EXPLAIN (ANALYZE, BUFFERS)` con volumen real. |
| D-13 | Baja | Riesgo de la Plataforma Modular. | ⏳ | — | — | Los 3.027 códigos guardados en Supabase siguen el formato estándar `n-n-XX`; no hay forma de saber cuáles vienen de Modular. | Igual que B-10: se necesita un código Modular conocido para consultarlo en la v1. |

## 3.2 Seguridad (S)

| ID | Prioridad | Descripción | Estado | Archivos | Pruebas | Evidencia | Dependencias / decisión |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S-1 | Media | `anon` leía las tablas completas por PostgREST. | ✅ | migración 0001 (revocaciones, privilegios por defecto, RLS con ventana), RPC `SECURITY DEFINER` | DB0 "no puede leer tablas directamente", "no puede escribir", "ningún objeto público nuevo queda concedido" | Aplicada en Supabase real. | — |
| S-2 | Media | Los mensajes internos de la base se mostraban al usuario. | 🟡 | `src/lib/data/index.ts` (`reportDataError` → `incidentId`), `data-notice.tsx`, rutas API | DB0 "el estado de sincronización no expone errores internos" | La UI y las API muestran sólo un `incidentId`; el detalle queda en el log del servidor. | No hay prueba automática del aviso de error en la UI: está verificado por revisión de código. |
| S-3 | Media | La frescura de los datos no se vigilaba. | ✅ | `src/app/api/health/route.ts`, `src/lib/sync-health.ts`, `SYNC_STALE_AFTER_HOURS` | U `sync-health.test.ts` | En vivo, `/api/health` respondió "degraded" porque el último run fue parcial. Devuelve 503 si los datos están vencidos o nunca hubo sync. | Alertas externas: decisión 6. |
| S-4 | Baja | `get_sync_status` usaba `search_path = public`. | ✅ | migración 0001 | DB0 "las funciones SECURITY DEFINER fijan search_path vacío" | Todas las `SECURITY DEFINER` nuevas (0002–0005) usan `search_path = ''`. | — |
| S-5 | Baja | CSP con `'unsafe-inline'` y `connect-src` a Supabase. | ◐ | `next.config.ts` | E2E "S-x: la política de contenido no permite conexiones a terceros" | `connect-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `form-action 'self'`, HSTS y COOP. | `script-src` mantiene `'unsafe-inline'`: un nonce obliga a renderizar todo dinámicamente y pierde ISR (decisión D-A). |
| S-6 | Baja | Cualquiera podía saltarse la caché. | ◐ | `src/lib/data/index.ts` (cachés separadas), `src/lib/search-params.ts` (normalización y topes) | U `search-params.test.ts`, `url.test.ts` | La clave de caché es el filtro ya validado y canónico. Métricas, opciones y estado son globales. `pagina ≤ 400`, montos ≤ 1e15, texto acotado. | Las combinaciones válidas pero distintas siguen consultando la base. Un límite por IP requiere un WAF o servicio aparte (decisión D-B). |
| S-7 | Baja | Cadena de suministro. | ✅ (repo) · 🟡 (GitHub) | `.github/workflows/*.yml` (actions fijadas por SHA), `.github/dependabot.yml`, `npm audit` en CI | CI | `npm audit --omit=dev` sin vulnerabilidades altas (ver TEST_RESULTS). | Dependabot se activa cuando se sube a GitHub. |

## 3.3 Interfaz (F)

| ID | Prioridad | Descripción | Estado | Archivos | Pruebas | Evidencia | Dependencias / decisión |
| --- | --- | --- | --- | --- | --- | --- | --- |
| F-1 | Alta | La búsqueda borraba los filtros activos. | ✅ | `filters-panel.tsx`, `src/app/(inicio)/page.tsx` | E2E "F-1: a new search keeps the active filters" | — | — |
| F-2 | Alta | "Próximas a cerrar" mostraba primero las cerradas. | ✅ | `private.tender_search` | DB0 "ordena 'próximas a cerrar'…"; E2E "F-2" | — | — |
| F-3 | Alta | Licitación inexistente respondía 200 (soft-404). | ✅ | se eliminó `src/app/loading.tsx` y se movió a `(inicio)/loading.tsx`; `licitaciones/[codigo]/not-found.tsx` | E2E "F-3: an unknown tender code answers with a real 404" | En vivo, `/licitaciones/NO-EXISTE` responde 404. | — |
| F-4 | Alta | El cierre se mostraba sin hora. | ✅ | `src/lib/time.ts`, `tender-list.tsx`, `tender-detail.tsx` | U `time.test.ts`; E2E "F-4/L-7" | — | — |
| F-5 | Media | La UF se mostraba como "CLF". | ✅ | `src/lib/time.ts` (`formatMoney`) | U `time.test.ts`; E2E "F-4/L-7 … CLF is shown as UF" | — | La equivalencia en CLP depende de la decisión 4. |
| F-6 | Media | Controles táctiles de menos de 44 px en móvil. | ✅ | `ui/button.tsx`, `input.tsx`, `select.tsx`, `globals.css` | E2E "F-6" (móvil) | Se corrigió además un bug previo: el CSS global sin capa anulaba `text-sm` y la altura de los botones. | La prueba no recorre la vista tabla. |
| F-7 | Media | El formulario de filtros se renderizaba dos veces. | ✅ | `filters-panel.tsx` (un solo formulario; panel emergente con la API `popover` en móvil) | E2E "F-7: there is a single filters form" | Las opciones grandes se piden bajo demanda (UX-4). | — |
| F-8 | Media | Las fechas del encabezado estaban en ISO. | ✅ | `src/lib/time.ts`, `(inicio)/page.tsx` | U `time.test.ts` | — | — |
| F-9 | Media | Una métrica era engañosa ("Abiertas ahora"). | ✅ | `metrics-strip.tsx` | — (revisión visual) | Ahora dice "Reciben ofertas", con la ayuda "Publicadas en 7 días y aún abiertas". | La ventana "abiertas + 7 días" es la decisión 1. |
| F-10 | Baja | Color de acción en información neutra. | ✅ | `tender-list.tsx`, `tender-detail.tsx`, `src/lib/time.ts` | U `time.test.ts` | — | Lo mismo que L-2. |
| F-11 | Baja | Redacción ("1 ítems", "Tipo L1" sin explicar). | ✅ | `src/lib/glossary.ts`, detalle | U `glossary.test.ts`; E2E "detail shows the tender type explanation…" | Los rangos LP (1.000–2.000 UTM) y LQ (2.000–5.000 UTM) siguen el diccionario oficial y corrigen lo que decía el recon. | — |
| F-12 | Baja | El listado traía la descripción completa sin usarla. | ✅ | migraciones 0003 y 0005 (`ts_headline` sobre el campo que coincide) | DB1 "busca en ítems…" (extracto marcado) | En vivo, 50 de 50 resultados de "construccion" traen el extracto marcado. | — |

## Backend (B)

| ID | Prioridad | Descripción | Estado | Archivos | Pruebas | Evidencia | Dependencias / decisión |
| --- | --- | --- | --- | --- | --- | --- | --- |
| B-1 | P0 | Errores tipados de la API. | ✅ | `src/lib/chilecompra/errors.ts` | U `chilecompra-errors.test.ts`, `client.test.ts` | Se agregó `ChileCompraRecordError` para el HTTP 500 con `Codigo 10000`. No se reintenta y no detiene el run. | — |
| B-2 | P1 | Listado `estado=activas` cada hora. | ✅ (local) · 🟡 (producción) | `sync-tenders.ts`, `client.ts` (`listActive`), `apply_listing_snapshot`, `mark_vanished_tenders` (0002) | DB1 "actualiza sólo lo que cambió…", "marca para revisión las publicadas que desaparecen…" | Sync real: 3.837 filas, 9 cambios y 7 eventos `closing_extended`. | El Action desplegado aún corre el código anterior. |
| B-3 | P1 | Re-detalle sólo si hubo cambio o pasaron 72 h. | ✅ | `src/lib/sync/policy.ts`, `SYNC_DETAIL_REFRESH_HOURS=72` | U `sync-policy.test.ts` | — | — |
| B-4 | P1 | Tabla `tender_events`. | ✅ | migración 0002 y `event-badges.tsx` | DB1 "detecta plazo extendido…", "registra cambios de estado, adjudicación…"; E2E "B-4/L-3" | Real: 9 eventos (8 `closing_extended` y 1 `status_changed`). | — |
| B-5 | P1 | Saltar escrituras sin cambios; UPSERT de ítems. | ✅ | migraciones 0002 y 0004 | DB1 "un detalle idéntico no reescribe ítems…", "updated_at sólo avanza…" | Ver D-8. | — |
| B-6 | P1 | Copia cruda saneada. | ✅ (apagada por defecto) | `private.tender_raw` (0002), `sanitizeRawDetail` en `normalizer.ts`, `cleanup_raw_payloads` | U `normalizer.test.ts` ("quita datos personales a cualquier profundidad"); DB1 "guarda la copia cruda sólo si se envía…" | Real: 4 filas, sin claves personales ni "@". | `SYNC_STORE_RAW=false` por defecto (decisión D-C). |
| B-7 | P2 | Adaptadores por fuente (`TenderSource`). | ◐ | `src/lib/chilecompra/compra-agil.ts`, `scripts/sync-compra-agil.ts`, `scripts/sync-common.ts` | `compra-agil*.test.ts`, `tests/db/compra-agil.test.ts` | Local | La decisión 2 se resolvió el 22-dic-2026: Compra Ágil v2 tiene su propio cliente y ETL, que comparten candado, redacción y tope diario. Sin interfaz `TenderSource` común. OCDS (decisión 5) sigue pendiente. |
| B-8 | P0 | Limpieza de stubs y estado terminal. | ✅ | `cleanup_old_tenders` (0001), estado `abandoned` tras `SYNC_MAX_ENRICHMENT_ATTEMPTS` | DB0 "limpia stubs…", "cierra ejecuciones huérfanas…" | — | — |
| B-9 | P1 | Pruebas de contrato con fixtures. | ✅ | `tests/fixtures/chilecompra/*` (incluye `record-error-10000.json`, observado el 21-dic) | U `normalizer.test.ts`, `client.test.ts` | — | — |
| B-10 | P1 | Prueba de humo de Modular. | ⏳ | — | — | Ver D-13. | Se necesita un código de licitación Modular conocido. Si la v1 no lo devuelve, hay que registrar la brecha en `/metodologia`. |

## Búsqueda (Q)

| ID | Prioridad | Descripción | Estado | Archivos | Pruebas | Evidencia | Dependencias / decisión |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Q-1 | P1 | Español real con pesos A–D. | ✅ | migración 0003 | DB1 "ignora acentos…", "pondera el título sobre la descripción" | Ver D-10. | — |
| Q-2 | P1 | Buscar en ítems. | ✅ | migraciones 0002 y 0003 | DB1, E2E "Q-2/Q-3" | — | — |
| Q-3 | P1 | Relevancia por defecto con `q`, extracto y campo que coincidió. | ✅ | 0003, 0005, `snippet.tsx`, `src/lib/url.ts` (`defaultSort`) | DB1; U `url.test.ts`, `demo-search.test.ts`; E2E "Q-2/Q-3" | Ver F-12. | — |
| Q-4 | P1 | Sintaxis avanzada (`-palabra`, `"frase"`, `or`). | ✅ | `websearch_to_tsquery` (0003), ayuda en `filters-panel.tsx` y `/metodologia` | DB1 "respeta frases entre comillas y exclusiones"; U `demo-search.test.ts` | En vivo, "aseo -arriendo" devuelve 29 resultados. | — |
| Q-5 | P2 | "¿Quisiste decir…?" con `pg_trgm`. | ⏳ | — | — | — | Para una iteración siguiente; también alimenta L-6. |
| Q-6 | P2 | `search_log` agregado y tesauro. | ⚖ | — | — | — | Decisión 6 (analítica): aunque sea anónimo y agregado, guarda lo que escriben los usuarios. |
| Q-7 | P3 | Búsqueda semántica (`pgvector`). | ⚖ | — | — | — | Decisión 7. |

## Experiencia (UX)

| ID | Prioridad | Descripción | Estado | Archivos | Pruebas | Evidencia | Dependencias / decisión |
| --- | --- | --- | --- | --- | --- | --- | --- |
| UX-1 | P1 | Un solo formulario, chips y "Limpiar todo". | ◐ | `filters-panel.tsx`, `src/lib/url.ts` (chips) | E2E "UX-1/UX-2", "F-1", "F-7" | Hay formulario único y chips que quitan un filtro, más "Limpiar todos los filtros". | No se aplica automáticamente al cambiar: con las sugerencias bajo demanda, cada tecla recargaría la página. Se mantiene "Aplicar filtros". |
| UX-2 | P1 | Orden visible junto a los resultados. | ✅ | `sort-menu.tsx` | E2E "UX-1/UX-2" | — | — |
| UX-3 | P1 | Atajos de un clic. | ✅ | `shortcuts.tsx` | E2E "UX-3" | Abiertas, Cierran hoy, Cierran en 48 horas, Publicadas hoy y Con monto informado. | — |
| UX-4 | P1 | Combobox con búsqueda para organismo, comuna y categoría. | ✅ | `suggest-input.tsx`, `/api/opciones`, `get_filter_suggestions` (0003), `regionOrder` en `src/lib/glossary.ts` | DB1 "sugiere opciones bajo demanda…"; E2E "UX-4" | Usa `<datalist>` nativo. La comuna depende de la región y las regiones van de norte a sur. | — |
| UX-5 | P2 | Árbol UNSPSC. | ⏳ | — | — | La categoría se sugiere por nombre o código bajo demanda. | Iteración siguiente. |
| UX-6 | P1 | Filtros en móvil en una hoja inferior. | ✅ | `filters-panel.tsx` (API `popover`, sin JavaScript propio) | E2E "F-7" (móvil) | Se usó `popover` en vez de `<dialog>`; si el navegador no lo soporta, el panel queda visible en el flujo normal. | El botón fijo con el conteo "Ver N resultados" no se implementó porque requiere contar en el cliente. |
| UX-7 | P1 | Ayuda de sintaxis. | ✅ | `filters-panel.tsx`, `/metodologia` | — (revisión visual) | La sintaxis misma está probada en Q-4. | — |
| UX-8 | P1 | Búsquedas recientes y "Copiar enlace". | 🟡 | `search-tools-client.tsx`, `src/lib/browser-store.ts` | — | Usan el mismo almacenamiento local que Seguidas (probado en G-1). | Falta una prueba E2E propia de búsquedas recientes y del portapapeles. |

## Listado (L)

| ID | Prioridad | Descripción | Estado | Archivos | Pruebas | Evidencia | Dependencias / decisión |
| --- | --- | --- | --- | --- | --- | --- | --- |
| L-1 | P1 | Vista compacta de tabla y 25/50 por página. | ✅ | `page-size-control.tsx` | E2E "L-1: el tamaño de página conserva los filtros…" | La tabla se implementó y luego se quitó a pedido el 22-dic-2026 (decisión H); queda 25/50 por página y `vista=tabla` se ignora. | — |
| L-2 | P0 | Urgencia semántica. | ✅ | `src/lib/time.ts`, `tender-list.tsx` | U `time.test.ts`; E2E "F-4/L-7" | Neutro si está cerrada, ámbar bajo 72 h y rojo bajo 24 h. | Los recordatorios se obtienen con el `.ics` (G-5). |
| L-3 | P1 | Insignias de evento. | ◐ | `event-badges.tsx`, `tender-actions.tsx` (`NewSinceVisitBadge`) | E2E "B-4/L-3", "G-2" | Nueva, Plazo extendido, Cambió el cierre, Cambió de estado, Cambió el monto, Cambiaron los productos, Adjudicada, Revocada o desierta. | "2º llamado" no se implementó: la v1 no tiene un campo documentado que lo indique. |
| L-4 | P1 | "Por qué aparece". | ◐ | `snippet.tsx` (`Snippet`, `MatchReason`) | E2E "Q-2/Q-3" | Se resalta el extracto y se muestra "Coincide en …". | El chip del rubro con su código UNSPSC (`matched_code`) no se muestra en la tarjeta. |
| L-5 | P1 | Acciones por fila. | ✅ | `tender-actions.tsx` | E2E "G-1", "G-3" | Seguir, Descartar, Copiar código y Compartir. | — |
| L-6 | P2 | Empty state útil. | ◐ | `(inicio)/page.tsx` | — | Explica el límite de 7 días y ofrece limpiar filtros. | "Quita el filtro X para ver N más" y la sugerencia de `pg_trgm` quedan para después (con Q-5). |
| L-7 | P0 | Monto oculto frente a desconocido. | ✅ | `normalizer.ts` (`amount_visibility`), `src/lib/time.ts`, `src/lib/glossary.ts` | U `normalizer.test.ts`; E2E "F-4/L-7" | "No publicado por el organismo" frente a "No informado". | — |

## Funciones gratuitas (G)

| ID | Prioridad | Descripción | Estado | Archivos | Pruebas | Evidencia | Dependencias / decisión |
| --- | --- | --- | --- | --- | --- | --- | --- |
| G-1 | P1 | Seguidas (localStorage y `/seguidas`). | ✅ | `src/lib/browser-store.ts`, `followed-list.tsx`, `/api/seguidas`, `get_tenders_by_codes` (0003) | DB1 "devuelve seguidas sólo dentro de la ventana…"; E2E "G-1" | En vivo, `/api/seguidas` deduplica y limita. Las que salen de la ventana enlazan a la ficha oficial. | Con la ventana de 7 días, las seguidas "desaparecen" (decisión 1). |
| G-2 | P1 | Nuevas desde la última visita. | ✅ | `usePreviousVisit`, `LastVisitLink`, parámetro `desde` | U `search-params.test.ts`, `demo-search.test.ts`; E2E "G-2" | — | — |
| G-3 | P1 | Descartadas recuperables. | ✅ | `DiscardableCard`, `toggleDiscarded` | E2E "G-3" | — | — |
| G-4 | P1 | RSS/Atom por búsqueda. | ✅ | `src/app/feed.xml/route.ts`, `src/lib/export/feed.ts` | U `export.test.ts`; E2E "G-4" | En vivo, 29 entradas para "aseo -arriendo". | — |
| G-5 | P1 | Calendario `.ics`. | ◐ | `licitaciones/[codigo]/calendario.ics/route.ts`, `src/lib/export/ics.ts` | U `export.test.ts`; E2E "§6.4" | Cada licitación tiene fin de preguntas, visita a terreno y cierre. Las alarmas suenan 1 día antes de preguntas y visita, y 2 días y 3 horas antes del cierre. | Falta el `.ics` de todas las seguidas juntas. |
| G-6 | P1 | Exportar CSV (máx. 1.000 filas). | ✅ | `/api/exportar`, `src/lib/export/csv.ts`, `export_tenders` (0003) | U `export.test.ts`; DB1 "…exportación a 1.000 filas"; E2E "G-6" | Protegido contra inyección de fórmulas; `NULL` sale como celda vacía. En vivo, 29 filas. | — |
| G-7 | P2 | PWA instalable. | ⏳ | — | — | — | Iteración siguiente; el push web depende de la decisión 6. |

## Adicionales pedidos en el encargo de la Fase 1

| Tema | Estado | Archivos | Evidencia |
| --- | --- | --- | --- |
| CSP más estricta | ◐ | `next.config.ts` | Ver S-5. |
| Límites de parámetros | ✅ | `src/lib/search-params.ts`, `/api/opciones`, `/api/seguidas`, `src/lib/site.ts` | U `search-params.test.ts`; E2E "rutas públicas nuevas responden con validación". |
| Cachés separadas | ✅ | `src/lib/data/index.ts` | Ver S-6. |
| `/api/revalidate` | ✅ (local) · 🟡 (producción) | `src/app/api/revalidate/route.ts`, `requestRevalidation` en `sync-tenders.ts` | E2E: responde 404 sin secreto. Compara el secreto con `timingSafeEqual`. Requiere `REVALIDATE_SECRET` en Vercel y GitHub. |
| Dependabot y actions por SHA | ✅ | `.github/` | Ver S-7. |
| SEO: sitemap, canonical, Open Graph, `/metodologia` | ✅ | `src/app/sitemap.ts`, `opengraph-image.tsx`, `metodologia/page.tsx` | En vivo: sitemap con 517 URL y PNG de Open Graph de 46 KB. |
| Ficha (§6.4): hitos, condiciones, adjudicación, cambios y similares | ✅ | `tender-detail.tsx`, `detail-actions.tsx` | E2E "§6.4". |
| Errores 500 con `Codigo 10000` de ChileCompra (hallazgo nuevo) | ✅ | `errors.ts`, `client.ts`, `src/lib/sync/policy.ts` (`compareCandidates`) | U `client.test.ts`. Real: 36 códigos fallan de forma determinista y ahora quedan al final de la cola. |
