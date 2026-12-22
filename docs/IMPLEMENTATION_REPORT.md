# Informe de implementación · Fases 0 y 1

Fecha: 21-dic-2026. Base: `main` en `11d4777`, integrado con `69cb5b4` (inventario de variables del equipo). Subido a `main` en commits por área. Documentos relacionados:

- [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md): estado por ID.
- [TEST_RESULTS.md](TEST_RESULTS.md): evidencia.
- [DEPLOYMENT_CHECKLIST.md](DEPLOYMENT_CHECKLIST.md): pasos manuales.
- [PRODUCT_DECISIONS.md](PRODUCT_DECISIONS.md): lo que no se implementó por requerir aprobación.

## Resumen

De los 71 hallazgos del recon:

| Estado | Cantidad | IDs |
| --- | ---: | --- |
| ✅ Validado | 54 | D-7, B-2 y S-7 están validados en local o en el repositorio, pero aún no en producción. |
| 🟡 Pendiente de validación | 2 | S-2, UX-8 |
| ◐ Parcial | 7 | S-5, S-6, UX-1, L-3, L-4, L-6, G-5 |
| ⏳ Pendiente | 6 | D-13, B-7, B-10, Q-5, UX-5, G-7 |
| ⚖ Decisión de producto | 2 | Q-6, Q-7 |

Dentro del alcance pedido para la Fase 1 quedaron sin completar:

- **B-10 (Modular):** no hay un código Modular conocido para hacer la prueba.
- **UX-5 (árbol UNSPSC):** falta un catálogo oficial en español de segmentos, familias y clases. La base sólo conoce las categorías observadas en los ítems.
- **Parciales:** UX-1, UX-6 (el panel móvil no muestra el conteo), L-3, L-4 y G-5. Lo que falta en cada uno está detallado en el plan.

La puerta de calidad final pasó completa:

- lint y tipos sin errores;
- 159/159 pruebas (117 unitarias y 42 de base de datos);
- build correcto y `npm audit` sin vulnerabilidades;
- Playwright: 43 aprobadas y 1 omitida, en dos corridas consecutivas.

La base de datos real ya tiene las migraciones 0001–0005. El Action usa el código nuevo desde su siguiente ejecución. La web depende de la integración Git de Vercel (ver el checklist).

## Rediseño de la interfaz (21-dic-2026, posterior a las Fases 0 y 1)

Pedido después de revisar producción: la portada se veía genérica y no daba razones para preferirla frente a otros buscadores de licitaciones. Se tomaron referencias visuales de 21st.dev (paneles de filtros con conteos, hojas laterales, tableros por etapa) y se rehízo la interfaz completa sin cambiar el stack.

| Área | Qué hay ahora |
| --- | --- |
| Portada | Título condensado y una frase con las métricas de la ventana; buscador grande con atajo `/`; **agenda de cierres** de 14 días (cada barra filtra por ese día) |
| Filtros | Facetas con conteo para región (de norte a sur), área de negocio y tipo; el resto queda en "Más filtros", "Monto" y "Fechas" de un solo formulario. En móvil es una hoja que se cierra al elegir una faceta |
| Resultados | Fila con bloque de fecha (día grande, cuenta regresiva y borde de urgencia), área, organismo, región corta, monto y acciones. Sin vista de tabla (ver más abajo) |
| Vista rápida | El título abre la ficha en un panel lateral (ruta interceptada); Esc vuelve al listado; la URL recargada es la ficha completa |
| Ficha | Cabecera con plazo, monto, publicación y ubicación; enlace a las otras licitaciones del organismo; áreas enlazadas al filtro |
| Seguidas | Tablero por etapa (por revisar, preparando oferta, oferta enviada), nota por licitación y un `.ics` con todos los plazos |
| Marca | Logotipo y favicon nuevos; tipografía Archivo; paleta tinta azul y violeta de acción |

Piezas técnicas:

- Migración `202612210006_search_facets` (aplicada en Supabase) y su espejo en modo demo (`facetsDemo`). Ver [MIGRATIONS.md](MIGRATIONS.md).
- Rutas nuevas: `@modal/(.)licitaciones/[codigo]` y `GET /api/seguidas/calendario`.
- Se eliminaron `metrics-strip.tsx` y `source-footer.tsx`; la atribución de la fuente pasó al pie del sitio.
- Las pruebas quedaron en [TEST_RESULTS.md](TEST_RESULTS.md#rediseño-de-la-interfaz-21-dic-2026).

Ajustes tras la primera revisión (22-dic-2026):

- **Sin vista de tabla.** Se eliminó (`tender-table.tsx`, el parámetro `vista` y su selector): no aportaba frente a la lista. Los enlaces antiguos con `vista=tabla` siguen funcionando y muestran la lista.
- **Menús que se cierran solos.** "Orden" y "Guardar o compartir" se cierran al hacer clic o mover el foco afuera, con Esc y al elegir una opción (`dropdown.tsx`, sobre `<details>`).
- **Agenda plegable.** Botón "Ocultar"/"Mostrar"; plegada deja un resumen ("Hoy cierran 12 y mañana 47."). La preferencia va en la cookie `lf-agenda` para que la portada llegue plegada sin parpadeo.
- **Estado de datos coherente.** El punto de la cabecera pasa a ámbar cuando el aviso de datos desactualizados está visible.

Segunda revisión (22-dic-2026):

- **"Ver más" al final.** Al abrir una faceta larga, el botón "Ver menos" queda después de la última opción y no arriba.
- **Regiones plegables.** Muestran las 6 con más resultados, más la elegida, y un "Ver N más".
- **Compra Ágil y "Tipo de compra"** (ver la sección siguiente).

Tercera revisión (22-dic-2026, con datos reales de compras ágiles):

- **Resultados en la primera pantalla.** En una pantalla de 1425×880, el primer resultado empezaba en el píxel 874 y quedaba fuera; ahora empieza en el 778. Los cambios:
  - el aviso de datos atrasados ocupa una línea;
  - la ayuda de sintaxis del buscador aparece al escribir, sin mover la página;
  - la agenda es más baja.
- **Selector "Tipo de compra" a todo el ancho**, en tres partes iguales.
- **Menos ruido en Compra Ágil.**
  - Las filas ya no dicen "Productos pendientes de actualización": casi todas lo estaban, porque los productos sólo se descargan para parte de las abiertas.
  - Un grupo de facetas sin opciones se oculta.
- **Corregido:**
  - "Limpiar todo" y "Quitar todos los filtros" ya no devuelven a licitaciones;
  - las búsquedas recientes no se repiten e indican el tipo de compra ("“pagina web” (compras ágiles)");
  - las etiquetas accesibles de la agenda usan el sustantivo del mecanismo.

## Compra Ágil (22-dic-2026)

Pedido: separar "Licitaciones, compras ágiles o todas", y que ese sea el filtro más importante de la página. Resuelve la [decisión 2](PRODUCT_DECISIONS.md#2-compra-ágil-v2).

| Área | Qué hay ahora |
| --- | --- |
| Portada | Selector "Tipo de compra" sobre el título: Licitaciones, Compras ágiles y Todas, cada una con su conteo y una explicación corta. El título, el buscador, el conteo de resultados y el estado vacío cambian según el mecanismo |
| Filtros | "Tipo de compra" es el primer grupo del panel, en escritorio y en móvil. "Tipo de licitación" se oculta con compras ágiles. El campo de código acepta `1234-5-LE26` y `2676-1008-COT26` |
| Resultados | Marca "Compra Ágil" en cada fila. Muestra "Monto disponible" en vez de "Monto estimado", y "Productos pendientes de actualización" mientras falta el detalle |
| Ficha | Llamado (primero o segundo), cierre del primer y segundo llamado, ofertas recibidas, dirección y plazo de entrega. El enlace oficial va al buscador de Mercado Público y la miga de pan vuelve a "Todas las compras ágiles" |
| Exportaciones | CSV y feed respetan el mecanismo; en el CSV, la columna Tipo dice "Compra Ágil" |

Piezas técnicas:

- **Migración `202612220007_compra_agil`** (aplicada en Supabase):
  - columna generada `tenders.mechanism`;
  - `p_mechanism` en las RPC públicas, con `licitacion` por defecto para el frontend desplegado;
  - `source_cursors` y `sync_runs.source`;
  - `cleanup_compras_agiles`.
  - Ver [MIGRATIONS.md](MIGRATIONS.md).
- **Cliente y normalizador v2:** `src/lib/chilecompra/compra-agil.ts`.
- **Plan de sincronización:** `src/lib/sync/compra-agil-plan.ts`.
- **ETL:** `scripts/sync-compra-agil.ts`. Comparte con el de licitaciones el candado, la redacción de secretos y el tope diario (`scripts/sync-common.ts`).
- **Workflow:** paso "Sincronizar compras ágiles" después de las licitaciones, con `timeout-minutes: 55`.
- **ETL de licitaciones:** al elegir qué detallar, filtra `mechanism = 'licitacion'`. Sin ese filtro, pediría compras ágiles a la v1.
- **Modo demo:** 3 compras ágiles ficticias (abierta con productos, abierta sin detalle y con proveedor seleccionado).
- **Pruebas:** en [TEST_RESULTS.md](TEST_RESULTS.md#compra-ágil-y-selector-tipo-de-compra-22-dic-2026).

Límites conocidos:

- **Detalle parcial.** Con 250 solicitudes por run, no todas las compras ágiles abiertas alcanzan a tener sus productos.
- **Enlace oficial sin verificar** en un navegador.
- **Cuota.** No se sabe si la v2 comparte la cuota diaria con la v1.
- **Producción aún sin compras ágiles.** La base no las tendrá hasta subir este código a `main` y que corra el primer sync.

## Búsqueda más amplia (22-dic-2026)

Pedido: entender por qué otro buscador mostraba 22 compras ágiles para «pagina web» y LicitaFoco ninguna, y ampliar la búsqueda. El diagnóstico, con datos reales, encontró cuatro causas:

- Sólo el nombre de 4.135 de las 4.265 compras ágiles. Por ejemplo, la de vacunación aparece allá porque su producto dice «pagina web».
- Una sincronización programada que GitHub casi no ejecutó.
- La ventana de 7 días.
- La búsqueda exige todas las palabras.

Este cambio resuelve la última; las demás están en [PRODUCT_DECISIONS.md](PRODUCT_DECISIONS.md#j-búsqueda-más-amplia-22-dic-2026).

| Área | Qué hay ahora |
| --- | --- |
| Sinónimos | 29 grupos de equivalencias de compras públicas en `src/lib/search-query.ts`, como «página web», «sitio web» y «portal web», o «aseo» y «limpieza». Se arman variantes de lo escrito, como máximo 8, que SQL combina con OR. Lo escrito entre comillas, lo excluido con guion y los códigos no se tocan |
| Orden | Lo que calza con lo escrito va antes que lo que calza sólo por un sinónimo (+1 de relevancia) |
| Respaldo | Si nada tiene todas las palabras, la portada, las facetas, la agenda y la exportación muestran lo que tiene alguna; el feed no |
| Aviso | Bajo el título de resultados se nombran los sinónimos sumados y, si corresponde, que se muestran las que tienen alguna palabra; también se explica cómo buscar lo exacto con comillas |
| Pestañas | En el respaldo, cada pestaña anuncia lo que mostrará al abrirla |
| Actualización | La cabecera y el aviso de datos atrasados usan el estado del tipo de compra que se ve; en «Todas», el más atrasado |
| Ayuda | "Cómo funciona" explica sinónimos, respaldo, el orden y que de muchas compras ágiles sólo hay nombre |

Piezas técnicas:

- **Migración `202612220008_broader_search`**, aplicada en Supabase:
  - `private.search_query`;
  - `p_q_alt` en las funciones de búsqueda;
  - `get_sync_status(p_source)`.

  Es compatible con la versión anterior de la aplicación. Ver [MIGRATIONS.md](MIGRATIONS.md).
- **Datos:**
  - `filterArgs` envía las variantes y el modo "alguna" (`src/lib/data/live.ts`);
  - `looseView` decide el respaldo (`src/lib/data/index.ts`);
  - `looseMechanismCounts` arma las pestañas (`src/lib/mechanism.ts`).
- **Demo:** las mismas variantes y el mismo respaldo (`src/lib/data/demo.ts`).

Efecto medido sobre datos reales (todas / compras ágiles; exacta y luego con sinónimos):

| Búsqueda | Todas | Compras ágiles |
| --- | --- | --- |
| limpieza | 87 → 177 | 37 → 109 |
| mantenimiento | 201 → 407 | 62 → 227 |
| fumigacion | 1 → 14 | 1 → 13 |
| basura | 8 → 79 | 5 → 43 |
| uniformes | 13 → 42 | 6 → 18 |

Con «pagina web», en compras ágiles el respaldo muestra las que dicen «web» en el nombre. La compra de vacunación sólo aparecerá cuando se descargue su detalle, y la de INAPI está fuera de la ventana.

## Qué cambió

### Ingesta (ETL)

- **Errores tipados** (`src/lib/chilecompra/errors.ts`):
  - ticket inválido, que es fatal;
  - concurrencia 10500, que se reintenta;
  - límite de tasa;
  - contrato de la respuesta;
  - y un tipo nuevo, `upstream_record`, para el HTTP 500 con `Codigo 10000`, que ChileCompra devuelve siempre para ciertos códigos.

  El cuerpo de las respuestas con error se interpreta, pero nunca se registra.
- **Listado `estado=activas` en cada ejecución.** Una sola solicitud actualiza estado, cierre y nombre de todas las abiertas, registra los eventos y marca para detalle sólo lo que cambió (B-2, B-3). El re-detalle por antigüedad baja de 12 h a 72 h, con un respaldo de 12 h si el listado falla.
- **Ingesta incremental.**
  - Si el hash del detalle no cambió, no se reescribe nada.
  - Los ítems se actualizan con UPSERT por un id estable.
  - Los eventos (`closing_extended`, `status_changed`, `amount_changed`, `items_changed`, `awarded`, `revoked`) no se duplican.
  - `updated_at` sólo avanza con cambios de contenido (migración 0004).
- **Copia cruda saneada.** Es opcional y quita los datos personales a cualquier profundidad (B-6). Está apagada por defecto.
- **Métricas por ejecución** en `sync_runs.metadata`:
  - resultados (insertadas, actualizadas, sin cambios) y escrituras y detalles evitados;
  - eventos por tipo, errores por tipo y cobertura por campo;
  - solicitudes del run y del día;
  - estado de la revalidación.
- **Candado en base de datos** contra ejecuciones simultáneas, cierre de ejecuciones huérfanas y limpieza de stubs sin publicación (D-2, D-5).
- **Revalidación de la caché** de la web tras una carga con cambios (`POST /api/revalidate`). Usa un secreto compartido, sólo se llama por https y sólo si hubo inserciones o actualizaciones.

### Base de datos

Ver [MIGRATIONS.md](MIGRATIONS.md).

- **Acceso.** `anon` ya no lee tablas: todo pasa por RPC `SECURITY DEFINER` con `search_path` vacío y la ventana impuesta dentro de cada función.
- **Búsqueda en español sin acentos** (`es_unaccent`), con pesos:

  | Peso | Campo |
  | --- | --- |
  | A | título |
  | B | ítems |
  | C | descripción |
  | D | organismo y código |

  Admite frases, exclusiones y `or`. Entrega un extracto tomado del campo que coincide (migración 0005) y el "por qué aparece".
- **RPC nuevas, con topes:**

  | RPC | Tope |
  | --- | --- |
  | `export_tenders` | 1.000 filas |
  | `get_tenders_by_codes` | 100 códigos |
  | `get_filter_suggestions` | Sugerencias bajo demanda |
  | `get_similar_tenders` | — |
  | `get_sitemap_entries` | — |

### Web

- **Un solo formulario** para la búsqueda y los filtros, con chips, orden visible y atajos de un clic. En móvil se abre como panel emergente con la API `popover`, sin JavaScript propio.
- **Sugerencias bajo demanda** con `<datalist>` para organismo, comuna (que depende de la región) y categoría. Las regiones van de norte a sur.
- **Vista tabla y 25/50 por página.** Las tarjetas muestran insignias de eventos, el extracto resaltado, "Coincide en …" y acciones por fila: seguir, descartar, copiar código y compartir.
- **Funciones sin cuenta**, guardadas en el navegador:
  - Seguidas (`/seguidas`, máximo 100);
  - descartadas con "Deshacer";
  - búsquedas recientes;
  - novedades desde la última visita.
- **Salidas:**
  - CSV protegido contra inyección de fórmulas;
  - feed Atom por búsqueda;
  - `.ics` por licitación, con alarmas;
  - imagen Open Graph por licitación;
  - sitemap dinámico;
  - página `/metodologia`.
- **Ficha.**
  - Hitos ordenados con "Próximo hito".
  - Condiciones: estimación, modalidad de pago, duración y subcontratación.
  - Adjudicación sin datos personales.
  - Cambios detectados y licitaciones similares.
  - Acciones: Seguir, Copiar, Compartir, WhatsApp y Calendario.
- **Correcciones de la Fase 0:**
  - F-1: la búsqueda ya no borra los filtros.
  - F-2: el orden de cierre deja las vencidas al final.
  - F-3: una licitación inexistente responde 404 real.
  - F-4: el cierre muestra la hora de Chile.
  - F-5: "UF" en vez de "CLF".
  - F-6: controles de 44 px.
  - F-8: fechas en español natural.
  - F-9: métricas honestas.
  - F-10, L-2: urgencia por color y texto.
  - L-7: monto oculto distinto de no informado.

### Seguridad y CI

- **CSP:** `connect-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `form-action 'self'`, más HSTS y COOP.
- **Errores:** la interfaz sólo muestra un `incidentId`, nunca el mensaje interno.
- **Validación:** los parámetros se validan con topes en todas las rutas nuevas.
- **GitHub Actions:** las actions están fijadas por SHA, Dependabot revisa npm y Actions cada semana, y el CI corre `npm audit` en cada push.
- **Pruebas en Windows:** `scripts/run-vitest.mjs` corrige el fallo según la letra del disco (D-6).

## Hallazgos durante la implementación

1. **HTTP 500 con `Codigo 10000` de ChileCompra.** Es nuevo: el recon no lo había visto. Ciertos códigos fallan siempre con "String or binary data would be truncated", durante días.
   - Antes consumían presupuesto con reintentos.
   - Ahora no se reintentan en el mismo run y van al final de la cola.
   - Al cierre hay 41 registros afectados, que no son públicos porque sin detalle no tienen fecha de publicación (decisión D).
2. **Bug de CSS previo.** Las reglas globales `button, input, select, textarea { font: inherit }` estaban fuera de `@layer`, así que en Tailwind 4 anulaban `text-sm` y `font-medium`: los botones salían con 16 px y peso 400. Se movieron a `@layer base`.
3. **Rangos LP y LQ.** El diccionario oficial define LP entre 1.000 y 2.000 UTM y LQ entre 2.000 y 5.000 UTM. La tabla del §4 del recon agrupaba LP como 1.000–5.000 UTM. El glosario usa el diccionario.
4. **`updated_at` avanzaba sin cambios.** El disparador genérico lo actualizaba en cada `UPDATE`, también cuando sólo se registraba una consulta. La migración 0004 lo restringe a cambios de contenido.
5. **El extracto no marcaba coincidencias en los ítems.** Con datos reales, "construccion" coincidía en los productos, pero el extracto salía de la descripción. Se corrigió en la migración 0005.
6. **Compatibilidad hacia atrás.** El esquema nuevo funciona con el código anterior: se verificó con el Action real y con las RPC del frontend anterior. La web en producción queda degradada (filtros de categoría, comuna y organismo vacíos) hasta desplegar.

## Desviaciones respecto del recon

| Recon | Implementado | Motivo |
| --- | --- | --- |
| UX-6: hoja inferior con `<dialog>` | Panel con la API `popover` | Es semántica nativa, no necesita JavaScript y se degrada a un panel visible. |
| UX-1: aplicar filtros al cambiar cada control | Botón "Aplicar filtros", chips y atajos | Evita recargar la página en cada tecla (decisión F). |
| S-5: eliminar `'unsafe-inline'` | Se mantiene en `script-src` | El nonce exige renderizar dinámicamente todas las páginas (decisión A). |
| G-4: ruta `/rss` | `/feed.xml` (Atom) | El formato es más estricto y la cabecera `<link rel="alternate">` lo anuncia. |
| G-6: ruta `/exportar.csv` | `/api/exportar` | Es un route handler con `Cache-Control: private, no-store`. |
| B-6: copia cruda siempre | Opcional, apagada por defecto | Ahorra espacio del plan gratuito (decisión C). |

## Riesgos y deuda

- **Estado mixto en producción.** Si Vercel no desplegó `main` solo, la base es nueva y la web es anterior: hay que desplegar pronto (ver checklist).
- **Cambio grande subido directo a `main`.** Se separó en commits por área para facilitar la revisión. Los commits intermedios no se probaron por separado; la puerta de calidad corrió sobre el conjunto final.
- **Comentario incorrecto en 0003.** La migración 0003 dice "F-15" donde corresponde F-12. No se editó porque ya está aplicada.
- **AGENTS.md.** Tiene un bloque agregado por `next dev`. No es un cambio mío y no modifica las reglas.
- **Caché.** Las combinaciones válidas de filtros siguen llegando a la base. Si se observa abuso, la mitigación es el firewall de Vercel (decisión B).

## Pendiente

**Manual, antes o durante el despliegue:** secretos `REVALIDATE_SECRET` y `SITE_URL`, PR, Preview, promoción a producción y el primer sync observado. Ver [DEPLOYMENT_CHECKLIST.md](DEPLOYMENT_CHECKLIST.md).

**Para la siguiente iteración, sin decisiones abiertas:**

- B-10, con un código Modular;
- Q-5 junto con L-6: "¿Quisiste decir…?" con `pg_trgm` y "Quita el filtro X para ver N más";
- ampliar la lista de sinónimos con lo que se busque sin resultados (requiere registrar búsquedas, ver decisión 6);
- UX-5, con un catálogo UNSPSC;
- G-5: `.ics` de todas las seguidas;
- G-7: PWA;
- L-4: chip del rubro con su código UNSPSC;
- pruebas E2E de UX-8 y de 44 px en la vista tabla;
- `EXPLAIN` con volumen real.

**Con decisión previa:** ventana "abiertas + 7 días", Compra Ágil, histórico, tipo de cambio, fuentes OCDS, PAC y Convenio Marco, cuentas y analítica, e IA. Ver [PRODUCT_DECISIONS.md](PRODUCT_DECISIONS.md).

## Archivos principales

- **ETL:**
  - `scripts/sync-tenders.ts`
  - `src/lib/chilecompra/{client,errors,normalizer,schemas,retry}.ts`
  - `src/lib/sync/policy.ts`
- **Base de datos:** `supabase/migrations/202612210001` a `202612210005`.
- **Datos (servidor):**
  - `src/lib/data/{index,live,demo}.ts`
  - `src/lib/export/{csv,ics,feed}.ts`
  - `src/lib/{search-params,url,site,time,glossary,types,env}.ts`
- **Navegador:** `src/lib/browser-store.ts`.
- **Rutas:**
  - `src/app/(inicio)/`
  - `src/app/licitaciones/[codigo]/` (página, `not-found`, `calendario.ics`, `opengraph-image`)
  - `src/app/seguidas/`
  - `src/app/metodologia/`
  - `src/app/feed.xml/`
  - `src/app/api/{exportar,opciones,seguidas,revalidate,health}/`
  - `src/app/sitemap.ts`
- **Componentes:**
  - Listado: `tender-list`, `tender-table`, `tender-actions`, `event-badges`, `snippet`.
  - Búsqueda: `filters-panel`, `suggest-input`, `shortcuts`, `sort-menu`, `view-controls`, `search-tools(-client)`.
  - Ficha: `tender-detail`, `detail-actions`.
  - Otros: `followed-list`, `app-shell`, `metrics-strip`, `data-notice`, `missing-tender-help` y `ui/*`.
- **Configuración:** `next.config.ts`, `.github/workflows/{ci,data-sync}.yml`, `.github/dependabot.yml`, `.env.example`, `vitest.config.mts`, `scripts/run-vitest.mjs` y `playwright.config.ts`.
- **Pruebas:** `tests/unit/*`, `tests/db/*`, `tests/e2e/*` y `tests/fixtures/chilecompra/*`.
