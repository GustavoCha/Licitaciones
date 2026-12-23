# Resultados de pruebas · Fases 0 y 1

Fechas: 21 al 23-dic-2026. Todos los números de este documento salen de ejecuciones reales. Lo que no se ejecutó está en "No verificado".

## Entorno

- Windows 11 Enterprise, Node 24.24.0 y npm 11.21.3. El CI usa Node 22 en Ubuntu.
- Bibliotecas:

  | Paquete | Versión |
  | --- | --- |
  | Next.js | 16.5.3 |
  | React | 19.3.1 |
  | TypeScript | 6.0.3 |
  | Vitest | 5.1.2 |
  | Playwright | 1.66.1 |
  | PGlite | 0.6.4 |
  | supabase-js | 2.120.1 |
  | @supabase/ssr | 0.12.7 |
  | Zod | 4.6.7 |
  | Tailwind | 4.3.5 |

- Las pruebas de base de datos usan PGlite (PostgreSQL en memoria) con las migraciones reales del repositorio. No se usó Docker ni `supabase start`.
- Supabase real: PostgreSQL 17.12 (us-east-1), al que se accede con el pooler de sesión.

## Cuentas y avisos, etapa 1 (23-dic-2026)

Puerta completa sobre el árbol local con cuentas, seguidas en la cuenta, avisos y recordatorios:

| Paso | Comando | Resultado |
| --- | --- | --- |
| Lint | `npm run lint` | ✅ 0 errores y 0 warnings |
| Tipos | `npm run typecheck` | ✅ sin errores |
| Pruebas | `npm test` | ✅ **278/278** en 22 archivos: 196 unitarias y 82 de base de datos |
| Build | `npm run build` | ✅ 30 rutas; `/avisos`, `/cuenta` y `/seguidas` estáticas, `/ingresar` dinámica |
| E2E | Playwright con escritorio y móvil, modo demo, `next start` | ✅ **75 aprobadas, 2 omitidas, 1 fallo intermitente** (39 pruebas × 2 proyectos) |

- **El fallo intermitente fue distinto en cada corrida completa.** En una fue `UX-1/UX-2` (el clic en el chip no navegó en 5 s); en otra fue `F-4/L-7` (`net::ERR_ABORTED` en el primer `goto`). Ninguno toca cuentas. Corridas solas, con `--repeat-each=5`, pasaron 20 de 20. Ocurren sólo con los workers en paralelo de la máquina local: con `--workers=2`, después del rediseño de `/ingresar`, pasaron **76 de 76** (más las 2 omitidas de siempre). El CI usa 1 worker y 2 reintentos.
- **Después del panel de la campana y de la migración 0011:**
  - `npm run test:db`: 82 de 82;
  - Playwright con `--workers=2`: 76 de 76, más las 2 omitidas de siempre;
  - panel revisado con capturas en escritorio y celular, y con avisos simulados: Esc lo cierra, y elegir un aviso abre su ficha en la vista rápida;
  - en Supabase, `cron.job` muestra los dos trabajos activos.
- **Pruebas nuevas:**
  - **16 de base (`tests/db/accounts.test.ts`), con un `auth.uid()` simulado y `set local role authenticated`:**
    - **Acceso por cuenta.** Cada cuenta ve y cambia sólo lo suyo, y `anon` no ve nada. No se puede crear una fila a nombre de otra cuenta. Los avisos sólo los crea el sistema, y de ellos sólo se puede marcar `read_at`. En las seguidas se pueden cambiar la etapa y la nota, pero no el código ni la cuenta. El límite es de 100 seguidas.
    - **Avisos por cambios.** Una ampliación de plazo avisa sólo a quien sigue la licitación. Pasar a Cerrada no avisa. Una adjudicación deja un único aviso de estado.
    - **Recordatorios de 48, 24 y 3 h.** Se crean una sola vez y respetan la fecha de la seguida y la etapa "enviada".
    - **Revisión diaria y limpieza.** La lista de revisión diaria sale bien. La limpieza no borra licitaciones ni compras ágiles seguidas.
    - **Importación y eliminación.** La importación suma lo nuevo, deja ganar a la cuenta y cuenta lo omitido. `delete_my_account` borra en cascada.
  - **15 unitarias (`tests/unit/accounts.test.ts`):**
    - textos de cada aviso;
    - esquemas de las rutas;
    - error de límite;
    - `safeReturnPath` (rechaza rutas externas, `/auth` y `/api`);
    - `requestOrigin` y `isSameOrigin`;
    - `withFollowedFirst`;
    - `applyAccountOps`, que reaplica los cambios hechos mientras carga la cuenta.
  - **1 caso más en la prueba de tiempo:** "hace un momento" en vez de "hace 0 min".
  - **4 E2E en modo demo (`tests/e2e/accounts.spec.ts`), con las cuentas apagadas:**
    - `/api/cuenta` responde `{ enabled: false }` sin caché;
    - el encabezado no ofrece ingresar ni avisos;
    - Seguidas, Ingresar, Avisos y Cuenta explican que se guarda sólo en el navegador o que no está disponible;
    - `/auth/google` redirige a `/ingresar?error=no-disponible`, el enlace por correo responde 503 y seguir en la cuenta responde 401.

### Contra Supabase real

- **Migración 0010 en una transacción con rollback, sobre la base de producción.** Usó una cuenta de prueba en `auth.users`. Un evento de adjudicación creó el aviso, y un paso a Cerrada no creó ninguno. `refresh_notifications` creó 1 recordatorio de 48 h. `followed_codes_to_recheck` respondió. `delete_my_account` borró la cuenta en cascada. Después del rollback quedaron 0 usuarios y 0 avisos.
- **Flujo completo en el navegador: 19 de 19 controles.** Corrió con `next start` y `.env.local`, contra Supabase Auth y la base reales, con Chromium de escritorio y un Pixel 7. El enlace de ingreso se generó con la API de administración, sin enviar correo.

  | # | Control | Resultado |
  | --- | --- | --- |
  | 1 | Sin sesión, la barra muestra "Ingresar" y Seguidas invita a ingresar | ✅ |
  | 2 | Ingresar ofrece el enlace por correo y oculta Google, que está deshabilitado | ✅ |
  | 3 | Al ingresar, importa lo del navegador: "Guardamos en tu cuenta 1 seguida y 1 descartada de este navegador." | ✅ |
  | 4 | Las cookies de sesión son `httpOnly` y `SameSite=Lax`, y `document.cookie` no ve la sesión | ✅ |
  | 5 | La descartada queda en la cuenta, y Seguidas dice que se guarda en la cuenta | ✅ |
  | 6 | Cambiar la etapa y seguir desde la ficha se guardan en la cuenta | ✅ |
  | 7 | Un aviso de adjudicación aparece con la campana en "1 sin leer", y abrir Avisos lo marca como leído | ✅ |
  | 8 | En otro equipo (Pixel 7) aparecen las seguidas de la cuenta | ✅ |
  | 9 | Cerrar sesión borra las seguidas de ese navegador y vuelve "Ingresar" | ✅ |
  | 10 | Eliminar la cuenta borra el usuario y sus seguidas | ✅ |
  | 11 | Sin errores en la consola | ✅ |

  Después quedaron 0 cuentas, 0 seguidas, 0 descartes y 0 avisos en la base.

  En la primera corrida falló "seguir desde la ficha se guarda en la cuenta". Un clic hecho mientras la cuenta cargaba se perdía al reflejar el estado del servidor. Se corrigió guardando esos cambios y aplicándolos después de cargar, lo que cubre `applyAccountOps`.
- **Pruebas de humo de las rutas con `next start`:**
  - `/api/cuenta` responde `{ enabled: true, providers: { google: false, email: true }, user: null }`;
  - un enlace pedido desde otro origen responde 403, y un correo inválido 400;
  - `/auth/google` responde 303 hacia `/auth/v1/authorize` con cookies `httpOnly`.

## Búsqueda con "or" y sinónimos: timeout corregido (22-dic-2026)

- **Síntoma:** «software or pagina web or plataforma web or aplicacion movil or desarrollo web» en compras ágiles mostró "No fue posible cargar esta vista" (incidente `44a3d00a`, `search_tenders: canceling statement due to statement timeout`).
- **Causa:** `private.tender_matches` armaba la consulta de texto en cada fila, no una vez por búsqueda. Con sinónimos son nueve `websearch_to_tsquery` por fila. Detalle en [MIGRATIONS.md](MIGRATIONS.md#202612220009--la-consulta-de-texto-se-arma-una-vez-por-búsqueda).
- **Arreglo:**
  - migración 0009 (`as materialized`), aplicada en Supabase;
  - con "or", los sinónimos se envían como ramas sueltas;
  - el modo demo entiende "or" como SQL.
- **Medido como `anon`, con límite de 3 s, sobre la base real:**

  | Llamada | Antes | Después |
  | --- | --- | --- |
  | `search_tenders` (compras ágiles, abiertas) | 2,3 s | 0,2 s |
  | `search_facets` (compras ágiles, abiertas) | 13,3 s | 0,25–0,3 s |
  | Búsqueda y facetas juntas, por la API como la app | timeout | 0,3–0,7 s con red |

  Resultados iguales con las variantes antiguas y con las nuevas: 25 compras ágiles, 28 licitaciones y 53 en total.
- **Pruebas nuevas:**
  - **5 unitarias de ramas:** separación fuera de comillas, sinónimos como ramas, exclusión dentro de su rama, nada repetido, tope y largo;
  - **1 de demo:** "or" y sinónimos en ramas;
  - **2 de base:** la búsqueda con "or" encuentra lo mismo y `tender_matches` materializa `params`.

## Búsqueda más amplia (22-dic-2026)

Puerta completa sobre el árbol local con sinónimos, "alguna de las palabras" y el estado por tipo de compra:

| Paso | Comando | Resultado |
| --- | --- | --- |
| Lint | `npm run lint` | ✅ 0 errores y 0 warnings |
| Tipos | `npm run typecheck` | ✅ sin errores |
| Pruebas | `npm test` | ✅ **239/239** en 20 archivos: 175 unitarias y 64 de base de datos |
| Build | `npm run build` | ✅ 18 rutas |
| Auditoría | `npm audit --omit=dev` | ✅ 0 vulnerabilidades |
| E2E | Playwright, escritorio y móvil | ✅ **68 aprobadas, 2 omitidas** (35 pruebas × 2 proyectos); las omitidas son las mismas de antes |

Pruebas nuevas:

- **`tests/unit/search-query.test.ts` (13):**
  - variantes con y sin tildes, en plural y sólo con palabras completas;
  - comillas, guion y códigos no se expanden;
  - tope de 8 variantes;
  - ninguna frase repetida entre grupos;
  - "alguna de las palabras";
  - `filterArgs` no envía `p_q_alt` sin sinónimos;
  - conteo de pestañas en el respaldo;
  - demo con sinónimos, respaldo y feed sin ampliar.
- **`tests/db/broader-search.test.ts` (8):**
  - sin variantes se comporta como antes;
  - «sitio web» aparece al buscar «pagina web» y va después de las coincidencias exactas;
  - SQL ignora la variante 9;
  - las facetas cuentan lo mismo que la búsqueda;
  - `or` de websearch funciona;
  - "de la" sigue cayendo al nombre;
  - `get_sync_status` por fuente y con un valor desconocido;
  - `anon` no ejecuta `private.search_query`.
- **`tests/e2e/search.spec.ts` (3 × 2 proyectos):** el aviso de sinónimos, el respaldo con su conteo en la pestaña, y que las comillas desactivan ambos.

Ajuste de una prueba existente: `home.spec.ts` › "searches and opens a tender in demo mode" falló 2 veces en 3 corridas completas, cada una con un síntoma distinto:

- el clic llegó antes de hidratar y abrió la ficha completa en vez de la vista rápida;
- con la máquina cargada, la portada tardó más de 30 s.

Ahora, si el clic abre la ficha completa, vuelve al listado y reintenta. Con 8 repeticiones y 8 workers pasó 16 de 16.

Playwright 1.66.1 pide Chromium 1260 y en esta máquina está el 1248. Se usó `PLAYWRIGHT_CHROMIUM_EXECUTABLE` apuntando al 1248, como en las corridas anteriores.

### Contra la base real

- **Migración 0008** aplicada en Supabase el 22-dic-2026. Como `anon`, las llamadas de la versión anterior funcionan igual: `search_tenders` sin `p_q_alt` (25 resultados para «aseo») y `get_sync_status()` sin argumento.
- **Efecto de los sinónimos**, en la ventana de 7 días, con la ruta de datos de la app (`facetsLive` y `searchLive` con la clave publicable):

  | Búsqueda | Todas: exacta → con sinónimos | Compras ágiles: exacta → con sinónimos |
  | --- | --- | --- |
  | limpieza | 87 → 177 | 37 → 109 |
  | aseo | 112 → 177 | 75 → 109 |
  | mantenimiento | 201 → 407 | 62 → 227 |
  | fumigacion | 1 → 14 | 1 → 13 |
  | basura | 8 → 79 | 5 → 43 |
  | uniformes | 13 → 42 | 6 → 18 |
  | guardias | 18 → 34 | 10 → 13 |

- **Orden:** con 50 resultados por página, las exactas tienen relevancia ≥ 1 y las que entran por sinónimo, < 1. En «fumigacion», la única exacta va primera y las 13 por sinónimo después.
- **App local en modo real** (`next start` con `.env.local`, 1425×880 y Pixel 7):
  - «notebook ambulancia» muestra 10 licitaciones con el aviso "Ninguna licitación tiene todas las palabras…";
  - «vacunacion pagina web» en compras ágiles muestra 7, con las pestañas 7 / 7 / 14, iguales a lo que muestra cada una al abrirla;
  - la cabecera dice "Compras ágiles: última actualización exitosa…" en esa pestaña.

## Compra Ágil y selector "Tipo de compra" (22-dic-2026)


Puerta completa sobre el árbol local, que incluye el rediseño, Compra Ágil y "Ver más" en las facetas:

| Paso | Comando | Resultado |
| --- | --- | --- |
| Lint | `npm run lint` | ✅ 0 errores y 0 warnings |
| Tipos | `npm run typecheck` | ✅ sin errores |
| Pruebas | `npm test` | ✅ **215/215** en 18 archivos: 159 unitarias y 56 de base de datos. Después, 218: `mechanismHome` y el tope de tiempo de `RequestBudget` (2) |
| Build | `npm run build` | ✅ 18 rutas |
| Auditoría | `npm audit --omit=dev` | ✅ 0 vulnerabilidades |
| E2E | Playwright, escritorio y móvil, 4 workers | ✅ **62 aprobadas, 2 omitidas** (32 pruebas × 2 proyectos); las omitidas son las mismas de antes |

Pruebas nuevas:

- **Normalizador y cliente v2** (`tests/unit/compra-agil.test.ts`, 21), con fixtures ficticios en `tests/fixtures/chilecompra/compra-agil-*.json`:
  - las fechas con "Z" se leen como hora de Chile, también en el cambio de horario;
  - región por código, estados y monto ≤ 0 como `NULL`;
  - descripción igual al nombre como `NULL`;
  - clase UNSPSC;
  - no se guardan proveedores ni RUT, aunque vengan en la respuesta;
  - `NOK`, 403 y 404;
  - el ticket va en el header y nunca en la URL ni en los errores;
  - ante un 429 espera al menos 60 s y reintenta una vez;
  - reintenta un 503.
- **Plan de sincronización** (`tests/unit/compra-agil-plan.test.ts`, 8):
  - foto inicial sin cursor o con un cursor de más de 72 h;
  - incremental con solape;
  - foto diaria;
  - partición de ventanas grandes;
  - prioridad del detalle: sin detalle primero, luego las que cierran más tarde, sin las abandonadas ni las que están en espera.
- **Base de datos** (`tests/db/compra-agil.test.ts`, 9):
  - el mecanismo se deriva del código;
  - la búsqueda pública sin `p_mechanism` devuelve sólo licitaciones;
  - las facetas cuentan cada mecanismo sin su propio filtro y su total calza con la búsqueda;
  - las métricas van por mecanismo;
  - `mark_vanished_tenders` no toca compras ágiles;
  - la URL del buscador sólo se acepta para códigos `-COTaa`;
  - la retención no toca licitaciones;
  - `get_sync_status` ignora las ejecuciones de Compra Ágil y `sync_runs.source` rechaza otros valores;
  - `anon` no lee `source_cursors` ni ejecuta la limpieza.
- **Unitarias de interfaz:** `?mecanismo=` en la URL y en el modo demo (5).
- **E2E:**
  - el selector "Tipo de compra" suma los conteos, cambia entre las tres opciones y es el primer grupo del panel, también en móvil;
  - "Tipo de licitación" se oculta con compras ágiles;
  - la búsqueda conserva `mecanismo=todas`;
  - la ficha de una compra ágil muestra monto disponible, entrega y segundo llamado;
  - "Ver más" de regiones deja el botón al final de la lista y "Ver menos" vuelve a 6.

Ajustes durante la puerta:

- El build falló por un tipo en una prueba unitaria: un arreglo literal se infería como unión. Se anotó el tipo.
- La prueba E2E de la faceta de región buscaba Valparaíso, que ahora puede quedar tras "Ver más" porque la lista plegada muestra 6 regiones. La prueba abre la lista primero. No es un defecto de la aplicación.
- **El CI de GitHub falló en E2E** con los commits `a717dd1` y `c2a1b66`, aunque en local pasaban. La máquina del CI es más lenta y las pruebas interactuaban antes de que la página terminara de cargar su JavaScript:
  - **Defecto real:** en móvil, si la hoja de filtros se abría antes de terminar la carga, se cerraba sola al terminar. Se corrigió en `filters-sheet-client.tsx`: ahora sólo se cierra cuando cambia la búsqueda. Se reprodujo con el JavaScript retrasado 2,5 s: la hoja sigue abierta tras la carga y se cierra al elegir una región.
  - **Pruebas:** "Ver más" y el atajo `/` necesitan la página hidratada, así que ahora reintentan el clic o la tecla. La suite del rediseño pasó 3 veces seguidas con 8 workers y sin reintentos.

### Contra la API y la base reales

- **Lectura sin escribir** (`npm run sync:compra-agil -- --dry-run`):
  - 293 compras ágiles leídas, 0 inválidas;
  - todas las regiones y todos los estados se reconocieron;
  - los detalles reales se normalizaron sin datos de proveedores.
- **Migración 0007** aplicada en Supabase. Las 3.286 filas existentes quedaron como `licitacion`.
- **Compatibilidad** con la clave publicable:
  - las llamadas del frontend desplegado, sin `p_mechanism`, siguen respondiendo (búsqueda con 719 resultados, facetas, exportación, métricas y estado);
  - `todas` y `compra_agil` filtran;
  - `anon` recibe 401 en `cleanup_compras_agiles` y en `source_cursors`.
- **Prueba de escritura real.** Con el candado del ETL tomado y los parámetros `--max-pages=6 --max-details=25 --budget=40`:
  - se insertaron 300 compras ágiles;
  - 9 detalles quedaron completos;
  - 1 detalle falló por 429.
- **Limpieza.** Se borraron las 300 filas, el cursor y las categorías de marcador, y se liberó el candado. La base volvió a 3.286 licitaciones. La fila de `sync_runs` con `source = 'compra_agil'` se conservó, porque registra 18 solicitudes del día.
- **Límite de ráfaga de la v2:**
  - tras ~18 solicitudes seguidas con 1 s de separación, la API respondió 429 y se recuperó en menos de un minuto;
  - 25 solicitudes con ~7 s efectivos de separación respondieron todas 200;
  - de ahí salen la espera de 3 s, el reintento único tras 60–120 s y el presupuesto de 250 por run.
- **Primer run completo en producción** (22-dic-2026, 14:19–15:26 UTC, a mano y con el candado):
  - 89 páginas y 4.402 compras ágiles en la foto inicial;
  - 121 detalles completos;
  - 137 borradas por retención;
  - 250 solicitudes: 210 con respuesta, 27 timeouts de 10 s y 13 respuestas 429, todas recuperadas con el reintento;
  - mediana de 5,6 s por solicitud.

  Duró 67 minutos, más que el timeout del workflow. Para que siempre quepa:
  - `CA_MAX_MINUTES=25`: el run termina ordenado al llegar al tope;
  - `CA_REQUEST_TIMEOUT_MS=20000`;
  - 8 s entre solicitudes.

  Un ensayo de 9 solicitudes con 8 s recibió igual 2 respuestas 429, así que el límite de la v2 no es sólo de ráfaga.
- **Revisión visual con datos reales** (`next dev`): portada con Licitaciones, Compras ágiles y Todas, ficha de una compra ágil, y portada y filtros en móvil. En móvil, `scrollWidth` es igual al ancho de la ventana, sin desborde horizontal.

## Rediseño de la interfaz (21-dic-2026)

Puerta completa sobre el árbol del rediseño (después de la de las Fases 0 y 1, que sigue más abajo):

| Paso | Comando | Resultado |
| --- | --- | --- |
| Lint | `npm run lint` | ✅ 0 errores y 0 warnings |
| Tipos | `npm run typecheck` | ✅ sin errores |
| Pruebas | `npm test` | ✅ **172/172** en 15 archivos: 125 unitarias y 47 de base de datos |
| Build | `npm run build` | ✅ 18 rutas; nuevas: `/(.)licitaciones/[codigo]` y `/api/seguidas/calendario` |
| Auditoría | `npm audit --omit=dev --audit-level=high` | ✅ 0 vulnerabilidades |
| E2E | Playwright, escritorio y móvil, 4 workers | ✅ **56 aprobadas, 2 omitidas** (29 pruebas × 2 proyectos). Antes de los ajustes del 22-dic: 52 y 2, en dos corridas |

Las 2 omitidas son intencionales: F-6 (44 px) sólo corre en móvil y el atajo `/` sólo en escritorio.

Pruebas nuevas o cambiadas:

- **Base de datos** (`tests/db/facets.test.ts`, 5): el total de `search_facets` es igual al de la búsqueda con varios filtros; cada faceta se cuenta sin su propio filtro (incluida la comuna al contar regiones); etiquetas de área; la agenda tiene 14 días desde la fecha de Chile y el conteo de un día calza con el listado filtrado por ese día; `anon` no puede ejecutar `private.tender_matches` y `search_facets` es `SECURITY DEFINER` con `search_path` vacío.
- **Unitarias**: `facetsDemo` (3), `followedCalendar`, `deadlineParts`, `closingCountdown`, `describeDateKey`, `regionShortName` y los nuevos textos de tipo.
- **E2E** (`tests/e2e/redesign.spec.ts` y ajustes en `home` y `phase1`):
  - un día de la agenda filtra por cierre y su conteo calza con el listado;
  - la faceta de región se elige y se quita sin perder otros filtros, también en móvil;
  - la vista rápida se abre desde el listado, Esc vuelve a la búsqueda y la recarga muestra la ficha completa;
  - Seguidas: cambiar de etapa, nota que sobrevive a la recarga y enlace al calendario;
  - `/api/seguidas/calendario` valida códigos (400) y entrega `text/calendar`;
  - atajo `/` al buscador;
  - la agenda se oculta, sigue oculta al recargar (cookie) y se vuelve a mostrar;
  - el menú de orden se cierra al hacer clic afuera, con Esc (devuelve el foco) y al elegir una opción;
  - L-1 ahora prueba 25/50 por página y que un enlace antiguo con `vista=tabla` muestre la lista.

Una prueba de base de datos de la Fase 1 ("filtra por vigencia…") fallaba entre las 21:00 y la medianoche de Chile: su licitación S-7 cerraba "en 3 horas", que a esa hora ya es mañana. El predicado SQL no cambió (es el mismo de 0003); se corrigió la prueba para que S-7 cierre antes de la medianoche de Chile a cualquier hora.

Dos defectos que encontró Playwright y se corrigieron: en móvil la hoja de filtros quedaba abierta tapando los resultados después de elegir una faceta, y el enlace "Saltar al contenido" medía 24 px de alto (ahora 44 px al recibir foco).

Revisión visual con datos reales de Supabase (`next start` local): portada, filtro por día y región, vista rápida, ficha, tablero de seguidas con etapa y nota, metodología, y portada y filtros en móvil.

## Puerta de calidad final (Fases 0 y 1)

Ejecutada en secuencia sobre el árbol de trabajo final, con un script en el scratchpad local:

| Paso | Comando | Resultado | Tiempo |
| --- | --- | --- | --- |
| Lint | `npm run lint` (`--max-warnings=0`) | ✅ 0 errores y 0 warnings | 79 s |
| Tipos | `npm run typecheck` | ✅ sin errores | 24 s |
| Pruebas | `npm test` (unitarias + base de datos) | ✅ **159/159** en 14 archivos | 34 s |
| Build | `npm run build` | ✅ 16 rutas | 35 s |
| Auditoría | `npm audit --omit=dev --audit-level=high` | ✅ 0 vulnerabilidades | 7 s |
| E2E, corrida 1 | Playwright con escritorio y móvil, 4 workers | ✅ **43 aprobadas, 1 omitida** | 53 s |
| E2E, corrida 2 | igual | ✅ **43 aprobadas, 1 omitida** | 53 s |

Después de esta puerta sólo cambiaron documentos y un comentario de `next.config.ts`.

Rutas del build:

| Tipo | Rutas |
| --- | --- |
| Dinámicas (ƒ) | `/`, `/api/exportar`, `/api/health`, `/api/opciones`, `/api/revalidate`, `/api/seguidas`, `/feed.xml`, `/licitaciones/[codigo]`, `/licitaciones/[codigo]/calendario.ics`, `/licitaciones/[codigo]/opengraph-image` |
| Estáticas (○) | `/_not-found`, `/icon.svg`, `/metodologia`, `/robots.txt`, `/seguidas`, `/sitemap.xml` (revalidación de 1 h) |

## Unitarias (117)

| Archivo | Pruebas | Cubre |
| --- | ---: | --- |
| `chilecompra-errors.test.ts` | 17 | D-1, B-1: 203, 10500, 500 con `Codigo 10000`, contrato `Cantidad`, el ticket se borra de los mensajes |
| `client.test.ts` | 17 | D-1, D-2: reintentos, 10500 dentro de un 429, un 500 con 10000 no se reintenta y un 500 con HTML sí, el ticket nunca se registra |
| `normalizer.test.ts` | 16 | D-3, L-7, B-9: fechas clave de Chile a UTC, condiciones, adjudicación sin personas, códigos fuera de rango, hash, `sanitizeRawDetail` |
| `search-params.test.ts` | 12 | Validación de URL, límites, `vigencia`, `conMonto`, `desde` |
| `time.test.ts` | 11 | F-4, F-5, F-8, F-10, L-2, L-7 |
| `export.test.ts` | 10 | G-4, G-5, G-6: inyección de fórmulas en CSV, BOM, tope de 1.000 filas; escape y plegado de ICS; Atom |
| `demo-search.test.ts` | 9 | Búsqueda demo equivalente a la SQL: acentos, ítems, exclusiones, ranking, extracto, filtros, sugerencias |
| `sync-policy.test.ts` | 9 | B-3, cobertura por campo y orden de candidatos |
| `url.test.ts` | 8 | Serialización de filtros, chips, orden por defecto |
| `glossary.test.ts` | 4 | F-11 (tipos incluido LQ, plurales), regiones de norte a sur (UX-4), estados cerrados neutros |
| `retry.test.ts` | 2 | Espera exponencial acotada y reintento sólo tras el enfriamiento |
| `sync-health.test.ts` | 2 | S-3: un fallo pasajero no alarma si hay datos recientes; aviso tras 12 h sin actualización útil |

## Base de datos con PGlite (42)

- **`tests/db/phase0.test.ts` (18).** Migraciones desde cero y sobre datos existentes, más:
  - sin lectura ni escritura de `anon` en tablas;
  - ventana exacta, también con horario de verano;
  - `search_path` vacío;
  - privilegios por defecto;
  - orden "próximas a cerrar";
  - montos sólo dentro de una moneda;
  - montos 0 → `NULL`;
  - nombres UNSPSC;
  - limpieza de stubs;
  - candado de sync y ejecuciones huérfanas.
- **`tests/db/phase1.test.ts` (24).**
  - **Ingesta e historial:** ingesta sin cambios, `updated_at` estable, eventos sin duplicados, ids de ítems estables, copia cruda fuera del alcance de `anon`, listados `activas` y por fecha, licitaciones que desaparecen de `activas`.
  - **Búsqueda en español:** acentos y raíces, frases y exclusiones, ítems con extracto marcado, peso del título, filtros nuevos, uso del índice GIN.
  - **Topes de las RPC:** 50 por página, 1.000 filas en la exportación, 100 seguidas.
  - **Otras RPC:** sugerencias, similares, sitemap, detalle sin datos internos.
  - **Permisos y orden:** `anon` sin acceso al núcleo privado; orden de las migraciones.

## E2E con Playwright (22 pruebas × 2 proyectos)

- **Configuración:**
  - build de producción con `next start` en el puerto 3100 y `DEMO_MODE=true`;
  - proyectos `chromium` (Desktop Chrome) y `mobile` (Pixel 7);
  - `retries: 0` en local, por lo que no hay fallos escondidos por reintentos.
- **Comando:**

  ```powershell
  $env:E2E_PORT="3100"; $env:E2E_SERVER="start"
  $env:PLAYWRIGHT_CHROMIUM_EXECUTABLE="<ruta a chrome.exe de ms-playwright>"
  npx playwright test --project=chromium --project=mobile --workers=4
  ```

- **`home.spec.ts` (9):** flujo demo, F-1, UX-1/UX-2, F-7, F-2, F-4/L-7, F-3, F-6 (44 px) y la ficha con el tipo explicado.
- **`phase1.spec.ts` (13):**
  - UX-3, L-1, Q-2/Q-3, G-1, G-3, G-2, G-6, G-4;
  - la ficha (§6.4): hitos, condiciones, cambios, WhatsApp y `.ics`;
  - B-4/L-3 y UX-4;
  - validación de rutas: `/api/opciones` responde 400, un `.ics` inválido 400, `/api/revalidate` 404 sin secreto y `/api/seguidas` deduplica;
  - CSP.
- **Omitida:** F-6 en escritorio, porque la regla de 44 px es sólo para móvil.

Con 15 workers en este equipo, algunas pruebas de escritorio excedían el tiempo límite por la carga. Con 4 workers, las dos corridas consecutivas pasaron completas. En el CI se usa 1 worker y 2 reintentos.

## Verificaciones contra servicios reales

### Supabase y ChileCompra: sync real (21-dic-2026)

- **Parámetros:** presupuesto 40, 1 día, listado `activas` activo, copia cruda activa (sólo para la prueba) y refresco de 72 h.
- **Resultados:**

  | Métrica | Valor |
  | --- | --- |
  | Estado | `partial` |
  | Filas recibidas | 944 |
  | Insertadas | 4 |
  | Fallidas | 17, por HTTP 500 con `Codigo 10000` |
  | `detailsAvoided` | 223 |
  | Solicitudes del día | 344 |

- **Listado `activas`:** 3.837 filas, 902 coincidencias con la base, 9 cambios, 7 eventos y 0 desaparecidas (478 abiertas conocidas).
- **Listado por fecha:** 654 registros base nuevos y 1.939 candidatos pendientes.
- **Cobertura:** ítems 100 %, monto 25 % y fechas clave 100 %.
- **Eventos al cierre:** 9 (8 `closing_extended` y 1 `status_changed`).
- **`private.tender_raw`:** 4 filas, sin claves personales y sin "@".

### Otras verificaciones contra la base real

- **Re-ingesta sin cambios de `4486-49-LE26`.** Resultado "unchanged", mismo hash, sin eventos y `updated_at` intacto, después de la migración 0004.
- **Diagnóstico de los HTTP 500.** `921831-29-LE26` y `1436733-37-LE26` responden 500 con `Codigo 10000`, de forma repetida. Al cierre hay 41 registros sin detalle por HTTP 500, todos con `published_at` nulo, por lo que no son públicos.
- **Compatibilidad con el código anterior.**
  - El Action de las 19:02 UTC, con el código viejo, terminó `partial` con 300 solicitudes y 285 actualizaciones.
  - Las 4 RPC del frontend anterior responden 200 con la clave publicable.
- **Seguridad en la base real.** Las 10 funciones `SECURITY DEFINER` de `public` y `private` tienen `search_path=""` (la consulta de verificación devolvió 0 filas).
- **Formato de los códigos.** Los 3.027 códigos guardados tienen el formato estándar.

### App local en modo real (`next start` con `.env.local`)

- Todas las rutas responden 200 y `/licitaciones/NO-EXISTE` responde 404.
- Conteos de búsqueda:

  | Búsqueda o filtro | Resultados |
  | --- | ---: |
  | Total de la ventana | 561 |
  | "construccion" | 97 |
  | "aseo -arriendo" | 29 |
  | "computadores" | 12 |
  | Cierran en 48 h | 28 |
  | Con monto informado | 267 |

- `/api/opciones` devuelve municipios reales y comunas filtradas por región.
- La exportación trae 29 filas (`X-Total-Count: 29`) y el feed, 29 entradas.
- El `.ics` responde 200 con `text/calendar`; la imagen Open Graph es un PNG de 46 KB; el sitemap tiene 517 URL.
- `/api/health` respondió "degraded" porque el último run fue parcial, que es el comportamiento esperado.
- Después de la migración 0005, 50 de 50 resultados de "construccion" traen el extracto marcado.

### Revisión visual

Capturas de la portada móvil, la tabla en escritorio y en móvil, la ficha en escritorio y la portada con datos reales.

Con ellas se encontraron y corrigieron tres problemas:

- la tabla desbordaba en móvil (ahora `scrollWidth` es 412/412);
- los botones tenían 16 px y peso 400 porque el CSS global sin capa anulaba Tailwind (ahora 14 px, peso 500 y 44 px de alto);
- la columna "Seguir" se cortaba en escritorio.

## No verificado

- **Ingreso con Google y envío real del enlace por correo.** Google sigue deshabilitado en Supabase hasta que se cree el cliente OAuth. Sin SMTP propio, el correo de Supabase sólo llega a miembros del equipo del proyecto, con un máximo de 2 por hora. El flujo se probó con enlaces generados por la API de administración. Pasos en [DEPLOYMENT_CHECKLIST.md](DEPLOYMENT_CHECKLIST.md#8-cuentas-y-avisos).
- **Avisos con un evento real de ChileCompra.** Los avisos se probaron con eventos insertados en la transacción de prueba. El primero real llegará cuando cambie una licitación que alguien siga.
- **Despliegue en Vercel y Action con el código nuevo.** No se desplegó: ver [DEPLOYMENT_CHECKLIST.md](DEPLOYMENT_CHECKLIST.md).
- **CI en GitHub y Dependabot.** El código se subió a `main`; el resultado del CI se revisa en GitHub Actions y Dependabot abre sus PR el lunes siguiente.
- **`/api/revalidate` con secreto real contra producción.** Localmente se probó el 404 sin secreto. La comparación con `timingSafeEqual` está revisada en el código, pero no tiene una prueba automática con secreto.
- **Lighthouse.** No se volvió a medir. Las cifras antiguas del README eran de la versión anterior y se retiraron.
- **Paginación E2E con varias páginas.** El modo demo tiene 8 licitaciones; la paginación está cubierta por `url.test.ts` y `search-params.test.ts`.
- **Búsquedas recientes y "Copiar enlace" (UX-8).** No tienen una prueba E2E propia.
- **`EXPLAIN (ANALYZE, BUFFERS)` con volumen real.** Con PGlite sólo se comprobó que la búsqueda usa el índice GIN.
- **Prueba de humo de Modular (B-10).** No hay un código conocido.
- **Enlace oficial de Compra Ágil.** `https://buscador.mercadopublico.cl/ficha?code=<código>` responde 403 a clientes automáticos, así que falta abrirlo en un navegador.
- **Sincronización completa de Compra Ágil.** La foto inicial (~83 páginas) y el incremental por cursor sólo se probaron con unitarias y con la escritura acotada a 6 páginas. No se cargan compras ágiles en producción antes de subir el filtro del ETL v1 (ver [DEPLOYMENT_CHECKLIST.md](DEPLOYMENT_CHECKLIST.md#7-compra-ágil)).
- **Si la v2 comparte la cuota diaria con la v1.** No se pudo confirmar. El ETL suma ambas fuentes contra `SYNC_DAILY_REQUEST_CAP`.
