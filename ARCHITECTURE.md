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
| `ChileCompraClient` | Autenticación por query string, timeout, cuota, rate gate, backoff y errores tipados |
| `sync-tenders.ts` | Extract, transform, load, checkpoint, reanudación, retención y revalidación de la caché web |
| GitHub Actions | CI (audit, lint, tipos, pruebas, build, E2E) y sincronización cada hora (minuto 17) |
| Vercel | Hosting del frontend, Route Handlers y `/api/health` |

## Modelo de datos

| Tabla | Contenido |
| --- | --- |
| `tenders` | Entidad principal: estado, fechas, comprador, monto, visibilidad del monto y moneda. |
| `categories` | Catálogo UNSPSC observado en la API. |
| `tender_items` | Productos o servicios solicitados, con UPSERT por `(tender_id, external_item_code)` para que los ids sean estables. |
| `tender_categories` | Relación muchos-a-muchos derivada de los ítems. |
| `rubrics`, `rubric_unspsc_rules`, `tender_rubrics` | Taxonomía amigable configurable por prefijos UNSPSC y clasificación materializada con el código que coincidió. |
| `tender_events` | Cambios detectados (`closing_extended`, `closing_changed`, `status_changed`, `amount_changed`, `items_changed`, `awarded`, `revoked`), con valor anterior, valor nuevo y fuente. Un índice único impide duplicados. |
| `sync_runs` | Auditoría, contadores, cuota, error resumido, checkpoint y métricas en `metadata`. |
| `private.sync_lock` | Candado que impide dos sincronizaciones simultáneas. |
| `private.tender_raw` | Copia cruda opcional del detalle, sin datos personales y con retención de 14 días. |

`tenders` guarda además:

- el control de enriquecimiento (`enrichment_status`, intentos, próximo intento, último error resumido);
- los datos documentados del detalle: `key_dates`, `conditions` y `award`, este último sin personas;
- `items_text` desnormalizado para la búsqueda;
- `search_document`, una columna generada y ponderada.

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

## Consultas públicas

Todas las RPC públicas son `SECURITY DEFINER`, usan `search_path = ''` y nombres calificados, imponen la ventana pública dentro de la función y no usan SQL dinámico.

| RPC | Uso |
| --- | --- |
| `search_tenders` | Búsqueda, filtros, orden y paginación (máximo 50). Delega en `private.tender_search`. |
| `export_tenders` | Los mismos filtros, máximo 1.000 filas. Alimenta el CSV y el feed. |
| `get_tender_detail` | Ficha con fechas clave, condiciones, adjudicación, categorías, rubros y eventos. |
| `get_tenders_by_codes` | Seguidas, máximo 100 códigos. |
| `get_similar_tenders` | Abiertas que comparten categoría UNSPSC o área. |
| `get_filter_suggestions` | Organismo, comuna o categoría, bajo demanda y con tope. Nunca entrega el catálogo completo. |
| `get_filter_options` | Sólo catálogos pequeños: áreas, regiones, estados, monedas y tipos. |
| `get_tender_metrics`, `get_sync_status`, `get_sitemap_entries` | Métricas, estado (sólo fechas y estado, nunca errores) y sitemap. |

### Búsqueda

- **Configuración.** `public.es_unaccent` es una copia de `spanish` con `unaccent`: "construccion" encuentra "construcción" y "computadores" encuentra "computador".
- **Pesos:**

  | Peso | Campo |
  | --- | --- |
  | A | título |
  | B | ítems |
  | C | descripción |
  | D | organismo y código |

- **Consulta.** Usa `websearch_to_tsquery`, que admite frases entre comillas, `-exclusión` y `or`.
- **Respuesta.** Con `q`, el orden por defecto es la relevancia (`ts_rank_cd`). Cada fila trae un extracto con `ts_headline` del campo que coincidió y la lista `matched_fields`.
- **Montos.** Se comparan sólo dentro de una moneda, CLP si no se elige otra.

## Seguridad y RLS

- **Acceso de `anon` y `authenticated`.** No tienen privilegios sobre tablas ni secuencias, y los privilegios por defecto también están revocados para objetos futuros. Sólo pueden ejecutar las RPC públicas de la tabla anterior.
- **RLS.** Sigue activo como defensa en profundidad: lectura con la misma regla temporal y ninguna política de escritura.
- **ETL.** La Secret Key opera con el rol `service_role`, que es el único que puede ejecutar `ingest_tender`, `apply_listing_snapshot`, `mark_vanished_tenders`, las limpiezas y el candado.
- **Datos personales.** No se persisten nombres, correos, teléfonos ni RUT de personas responsables o proveedores personas naturales. La copia cruda opcional se sanea antes de guardarse.
- **CSP:** `default-src 'self'`, `connect-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'` y `form-action 'self'`. `script-src` mantiene `'unsafe-inline'` (ver la decisión A de [docs/PRODUCT_DECISIONS.md](docs/PRODUCT_DECISIONS.md)).

## Caché

Las consultas server-side usan `unstable_cache` con claves y tiempos separados. Todas llevan el tag `tenders`:

| Consulta | Duración |
| --- | --- |
| Búsqueda | 300 s |
| Métricas | 300 s |
| Ficha | 300 s |
| Seguidas | 300 s |
| Opciones | 900 s |
| Similares | 900 s |
| Sugerencias | 900 s |
| Estado del sync | 60 s |
| Sitemap | 3.600 s |

La clave de la búsqueda es el filtro ya validado y normalizado, así que las variantes de una misma URL comparten la entrada. Tras una carga con cambios, el sync llama a `POST /api/revalidate`, que ejecuta `revalidateTag("tenders", "max")`. Sin secreto configurado, la caché simplemente expira. La frescura real siempre se comunica con `lastSuccessfulAt` y `/api/health`.

## Estado en el navegador

Seguidas (máximo 100), descartadas (máximo 500), búsquedas recientes (máximo 5) y la fecha de la última visita se guardan en `localStorage` (`src/lib/browser-store.ts`, con `useSyncExternalStore`). No hay cuentas ni cookies de seguimiento. Los datos de las seguidas se piden a `/api/seguidas`, que valida y deduplica los códigos.

## Decisiones UX de la skill de diseño

Se aplicó la dirección **Framed sheet**, seed `2064781559`: marco verde grisáceo, hoja blanca con borde fino y sin sombra, densidad media y color concentrado en datos y acción. La “cara” elegida es el marco derivado del verde petróleo de la marca; el elemento propio es el logotipo radar/brújula y la ventana móvil de siete días. La pregunta principal de la portada es “¿qué licitación reciente encaja con mi negocio?”.
