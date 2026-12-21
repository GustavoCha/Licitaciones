# Resultados de pruebas · Fases 0 y 1

Fecha: 21-dic-2026. Todos los números de este documento salen de ejecuciones reales. Lo que no se ejecutó está en "No verificado".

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
  | Zod | 4.6.7 |
  | Tailwind | 4.3.5 |

- Las pruebas de base de datos usan PGlite (PostgreSQL en memoria) con las migraciones reales del repositorio. No se usó Docker ni `supabase start`.
- Supabase real: PostgreSQL 17.12 (us-east-1), al que se accede con el pooler de sesión.

## Puerta de calidad final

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

- **Despliegue en Vercel y Action con el código nuevo.** No se desplegó: ver [DEPLOYMENT_CHECKLIST.md](DEPLOYMENT_CHECKLIST.md).
- **CI en GitHub y Dependabot.** El código se subió a `main`; el resultado del CI se revisa en GitHub Actions y Dependabot abre sus PR el lunes siguiente.
- **`/api/revalidate` con secreto real contra producción.** Localmente se probó el 404 sin secreto. La comparación con `timingSafeEqual` está revisada en el código, pero no tiene una prueba automática con secreto.
- **Lighthouse.** No se volvió a medir. Las cifras antiguas del README eran de la versión anterior y se retiraron.
- **Altura de 44 px en la vista tabla.** La prueba F-6 recorre sólo la vista tarjetas.
- **Paginación E2E con varias páginas.** El modo demo tiene 8 licitaciones; la paginación está cubierta por `url.test.ts` y `search-params.test.ts`.
- **Búsquedas recientes y "Copiar enlace" (UX-8).** No tienen una prueba E2E propia.
- **`EXPLAIN (ANALYZE, BUFFERS)` con volumen real.** Con PGlite sólo se comprobó que la búsqueda usa el índice GIN.
- **Prueba de humo de Modular (B-10).** No hay un código conocido.
