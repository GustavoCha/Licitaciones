# Checklist de despliegue · Fases 0 y 1

El código de las Fases 0 y 1 se subió a `main` el 21-dic-2026. Ningún paso de Vercel ni de Supabase se ejecutó desde aquí. Los pasos marcados como pendientes los ejecuta una persona con acceso a GitHub, Vercel y Supabase.

## Estado al 22-dic-2026

| Componente | Versión | Nota |
| --- | --- | --- |
| Base de datos Supabase | **Nueva**: migraciones 0001–0011 aplicadas (0006 el 21-dic-2026 para el rediseño; 0007, 0008 y 0009 el 22-dic-2026 para Compra Ágil, la búsqueda más amplia y su rendimiento; 0010 y 0011 el 23-dic-2026 para cuentas, avisos y sus recordatorios con pg_cron) | Ver [MIGRATIONS.md](MIGRATIONS.md). La web anterior no usa `search_facets`. Las RPC llamadas sin `p_mechanism`, sin `p_q_alt` y sin `p_source` responden como antes, así que 0006, 0007 y 0008 no la afectan. |
| Rediseño y Compra Ágil | **Sólo local, sin commit** | Antes de cargar compras ágiles en producción hay que seguir la sección 7. |
| GitHub Action "Data sync" | **Nueva** desde la primera ejecución posterior al push | El código anterior también funcionaba con el esquema nuevo: 285 actualizaciones a las 19:02 UTC. |
| Vercel (web) | Según la integración Git de Vercel | Si Vercel despliega `main` automáticamente, producción ya corre el código nuevo. Si no, sigue el anterior: sus RPC responden 200, pero los filtros de categoría, comuna y organismo aparecen **vacíos** porque `get_filter_options` ya no entrega esas listas. |
| Código nuevo | En `main` | Ver [IMPLEMENTATION_REPORT.md](IMPLEMENTATION_REPORT.md). |

Si producción no se desplegó sola, conviene desplegar pronto para salir del estado degradado de los filtros.

## 1. Antes de subir (hecho el 21-dic-2026)

- [x] Revisar el diff completo. Incluye el bloque que `next dev` agrega a AGENTS.md ("This block is written and re-added by `next dev`"); no cambia las reglas.
- [x] Confirmar que no se suben `.env.local` ni archivos de credenciales; `.gitignore` los excluye y se revisó el diff en busca de claves, tickets y datos personales.
- [x] Ejecutar la puerta de calidad (resultados en [TEST_RESULTS.md](TEST_RESULTS.md)):

  ```powershell
  npm run lint
  npm run typecheck
  npm test            # unitarias + base de datos con PGlite
  npm run build
  npm audit --omit=dev --audit-level=high
  npm run test:e2e -- --project=chromium --project=mobile
  ```

- [x] Subir a `main`. Revisar en GitHub Actions el resultado del CI (audit, lint, tipos, pruebas, build y Playwright).

## 2. Secretos y variables nuevos

Genera un secreto de revalidación de al menos 32 caracteres:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

| Dónde | Nombre | Tipo | Valor |
| --- | --- | --- | --- |
| GitHub → Settings → Secrets → Actions | `REVALIDATE_SECRET` | Secret | El valor generado |
| GitHub → Settings → Variables → Actions | `SITE_URL` | Variable | URL pública https de producción, sin `/` final |
| Vercel → Project → Environment Variables (Production y Preview) | `REVALIDATE_SECRET` | Secret | **El mismo** valor generado |
| Vercel | `SITE_URL` | Variable | La misma URL pública |
| Vercel | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `DEMO_MODE=false` | — | Sin cambios |

Se mantienen los secretos de GitHub `SUPABASE_URL`, `SUPABASE_SECRET_KEY` y `MERCADO_PUBLICO_TICKET`. **Nunca** agregues `MERCADO_PUBLICO_TICKET` ni `SUPABASE_SECRET_KEY` a Vercel.

Si `REVALIDATE_SECRET` falta en cualquiera de los dos lados, el sistema sigue funcionando. `/api/revalidate` responde 404, el sync registra `revalidation: "skipped"` y la caché se renueva sola en 5 minutos.

## 3. Desplegar

1. [x] Código en `main`. Desde la siguiente hora (minuto 17), el Action usa el código nuevo.
2. [ ] En Vercel, confirmar si `main` se desplegó solo a **Production**. Si no, revisar el despliegue y promoverlo de forma manual.
3. [ ] Recorrer la sección 4 sobre la URL de producción.

No hace falta migrar nada más: la base ya está al día.

## 4. Verificación después del despliegue

Sobre la URL de producción:

- [ ] `GET /api/health` responde 200 con `status: "ok"` o `"degraded"`, `database: "ok"` y `sync.lastSuccessfulAt` reciente.
- [ ] Portada:
  - [ ] métricas visibles;
  - [ ] atajos (Abiertas, Cierran hoy…);
  - [ ] orden "Más recientes" sin búsqueda y "Más relevantes" con búsqueda.
- [ ] Buscar `construccion`: aparecen resultados con "construcción" y el extracto con la palabra resaltada.
- [ ] Buscar `aseo -arriendo` y `"aseo industrial"`.
- [ ] Filtros:
  - [ ] el organismo y la comuna sugieren opciones al escribir;
  - [ ] la comuna depende de la región;
  - [ ] las regiones van de norte a sur.
- [ ] 50 por página conserva los filtros; un enlace antiguo con `vista=tabla` muestra la lista.
- [ ] Ficha de una licitación:
  - [ ] hitos con "Próximo hito";
  - [ ] condiciones;
  - [ ] cambios detectados;
  - [ ] similares;
  - [ ] "Agregar al calendario" descarga un `.ics`.
- [ ] `/licitaciones/NO-EXISTE` responde 404.
- [ ] Rediseño:
  - [ ] la agenda de cierres muestra 14 días; un día filtra el listado y su conteo calza con el total;
  - [ ] las facetas de región, área y tipo muestran conteos y se pueden quitar;
  - [ ] el título en el listado abre la vista rápida; Esc vuelve al listado; recargar muestra la ficha completa;
  - [ ] en `/seguidas`, cambiar la etapa y escribir una nota sobrevive a una recarga;
  - [ ] "Agregar todos los plazos a mi calendario" descarga `licitafoco-seguidas.ics`;
  - [ ] en móvil, el botón "Filtros" abre la hoja y elegir una faceta la cierra;
  - [ ] "Ocultar" pliega la agenda y sigue plegada al recargar; "Mostrar" la vuelve a abrir;
  - [ ] el menú de orden y "Guardar o compartir" se cierran al hacer clic afuera o con Esc;
  - [ ] con datos de más de `SYNC_STALE_AFTER_HOURS`, el punto de estado de la cabecera es ámbar.
- [ ] Seguir una licitación y verla en `/seguidas` después de recargar.
- [ ] `/api/exportar?q=aseo` descarga un CSV que se abre bien en Excel (separador `;` y acentos correctos).
- [ ] `/feed.xml?q=aseo` es un Atom válido.
- [ ] `/sitemap.xml` incluye fichas; `/metodologia` responde 200.
- [ ] La cabecera `Content-Security-Policy` incluye `connect-src 'self'` y `frame-ancestors 'none'`.
- [ ] `POST /api/revalidate` con un secreto incorrecto responde 401. No pruebes el secreto real desde un navegador.

## 5. Primer sync con el código nuevo

1. [ ] GitHub → Actions → **Data sync** → Run workflow → `1`.
2. [ ] En Supabase, revisar la última fila de `sync_runs`:

   ```sql
   select status, api_requests, metadata->'activeListing' as activas, metadata->'outcomes' as outcomes,
          metadata->'detailsAvoided' as evitados, metadata->'errorsByKind' as errores,
          metadata->'coverage' as cobertura, metadata->'revalidation' as revalidacion,
          metadata->'requestsToday' as hoy
   from public.sync_runs order by started_at desc limit 1;
   ```

   Valores esperados:

   - `activas.received` cerca de 4.000;
   - `revalidacion` = `"ok"` si se configuró el secreto;
   - `errores` sin `ticket_invalid`;
   - `hoy` muy por debajo de 10.000.
3. [ ] `select kind, count(*) from public.tender_events group by 1;` muestra eventos nuevos.

## 6. Observar durante 48 horas

- [ ] `requestsToday` diario por debajo de 7.200 (techo teórico: 300 × 24). Si el listado `activas` funciona, debería quedar bastante por debajo.
- [ ] `errorsByKind`:
  - `upstream_record` agrupa los `Codigo 10000` de ChileCompra y es esperable en pocos códigos;
  - `rate_limited` debería ser excepcional.
- [ ] `coverage.items` y `coverage.keyDates` cerca de 100 %. `coverage.amount` refleja los montos que el organismo publica: en el sync real fue 25 %.
- [ ] `/api/health` nunca pasa a `stale`, que responde 503.
- [ ] Dependabot abre sus primeros PR el lunes a las 08:00 (hora de Chile). Revisarlos antes de unirlos.

## 7. Compra Ágil

**El orden importa.** El ETL de licitaciones que hoy está en `main` no filtra por mecanismo. Si encuentra compras ágiles en la tabla, las pide a la API v1 y gasta su presupuesto en ellas. Por eso las compras ágiles se cargan sólo después de subir el código que filtra `mechanism = 'licitacion'`. Hoy la base tiene 0 compras ágiles: las 300 de la prueba de escritura se borraron.

1. [x] Migración 0007 aplicada en Supabase (22-dic-2026).
2. [ ] Subir el código a `main`. El mismo commit trae el filtro del ETL v1, el ETL de Compra Ágil, el paso nuevo del workflow y la interfaz.
3. [ ] Confirmar que el workflow **Data sync** tiene el paso "Sincronizar compras ágiles" y estas variables, con sus valores por defecto ya en el YAML:

   | Variable | Valor | Para qué |
   | --- | --- | --- |
   | `CA_REQUEST_BUDGET` | 250 | Solicitudes a la v2 por run |
   | `CA_REQUEST_INTERVAL_MS` | 8000 | Tiempo mínimo entre inicios de solicitudes; la v2 responde 429 a las ráfagas |
   | `CA_REQUEST_TIMEOUT_MS` | 20000 | Timeout de cada solicitud; la v2 tarda ~5,6 s en la mediana y a veces más de 10 s |
   | `CA_MAX_MINUTES` | 25 | Duración máxima del run, para que quepa con el de licitaciones en los 55 min del job |
   | `CA_RETENTION_DAYS` | 10 | Días que se conservan las compras ágiles |
   | `CA_OVERLAP_MINUTES` | 15 | Solape del cursor incremental |
   | `CA_SNAPSHOT_HOURS` | 24 | Cada cuánto se repite la foto de las publicadas |
   | `SYNC_DAILY_REQUEST_CAP` | 9000 | Tope diario de ambas fuentes juntas |

   No hacen falta secretos nuevos: la v2 usa el mismo `MERCADO_PUBLICO_TICKET`.
4. [x] **Primer run** (22-dic-2026, a mano con `npm run sync:compra-agil`):
   - foto completa: 89 páginas y 4.402 compras ágiles;
   - 121 detalles completos;
   - 137 borradas por retención (publicadas hace más de 10 días);
   - estado `partial` por 9 timeouts;
   - duró 67 minutos, por 13 respuestas 429 con espera de 60–120 s cada una y 27 timeouts de 10 s. Por eso se agregaron `CA_MAX_MINUTES` y `CA_REQUEST_TIMEOUT_MS` y se subió el intervalo a 8 s.
5. [ ] Revisar la ejecución:

   ```sql
   select status, api_requests, metadata from public.sync_runs
   where source = 'compra_agil' order by started_at desc limit 1;
   select synced_until, last_success_at, last_snapshot_at, last_error from public.source_cursors;
   select mechanism, count(*) from public.tenders group by 1;
   ```

   Valores esperados:
   - `status` = `success` o `partial`;
   - `errorsByKind` sin `ticket_invalid`;
   - `last_snapshot_at` con fecha cuando la foto termina.
6. [ ] En producción:
   - [ ] el selector "Tipo de compra" muestra conteos en las tres opciones;
   - [ ] "Compras ágiles" lista filas con la marca "Compra Ágil";
   - [ ] la ficha de una compra ágil muestra "Monto disponible", llamado, entrega y productos;
   - [ ] **el botón "Ver en Mercado Público" abre la ficha correcta** (`buscador.mercadopublico.cl/ficha?code=…`; no se pudo verificar de forma automática).
7. [ ] Observar 48 horas:
   - [ ] `requestsToday` de ambas fuentes por debajo de 9.000;
   - [ ] `rate_limited` excepcional;
   - [ ] la cabecera sigue midiendo sólo las licitaciones.

## 8. Cuentas y avisos

Etapa 1 de [perfil-alertas-prediccion-2026-12-23.md](perfil-alertas-prediccion-2026-12-23.md). Sin los pasos pendientes de esta sección, la web funciona igual que antes: "Ingresar" ofrece sólo el enlace por correo, y ese correo llega sólo a miembros del equipo del proyecto en Supabase.

**Ya hecho (23-dic-2026):**

- [x] Migración 0010 aplicada y registrada.
- [x] Migración 0011: `pg_cron` crea los recordatorios de cierre cada 15 minutos, aunque GitHub Actions se atrase.
- [x] Supabase Auth → URL Configuration:
  - **Site URL:** `https://licitaciones-gules-one.vercel.app`;
  - **Redirect URLs:** la de producción con `/**`, `http://localhost:3000/**`, `http://127.0.0.1:3000/**` y `http://127.0.0.1:3100/**`.

  Si la web cambia de dominio, hay que agregar el nuevo dominio con `/**`.
- [x] No hacen falta variables nuevas en Vercel. Las rutas de cuenta usan `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, que ya están. Con `DEMO_MODE=true` las cuentas se apagan solas.

**Pendiente: ingreso con Google.**

1. [ ] En Google Cloud Console → APIs & Services:
   - configurar la pantalla de consentimiento (externa, nombre "LicitaFoco", sólo los alcances `email`, `profile` y `openid`);
   - crear un **OAuth client ID** de tipo *Web application*.
2. [ ] En ese cliente, en *Authorized redirect URIs*, poner `https://<project-ref>.supabase.co/auth/v1/callback` (el `project-ref` está en Supabase → Project Settings). En *Authorized JavaScript origins* va la URL de producción.
3. [ ] En Supabase → Authentication → Sign In / Providers → Google: activar el proveedor y pegar el *Client ID* y el *Client Secret*. El secreto no va ni a Vercel ni al repositorio.
4. [ ] Verificar: en `/ingresar` aparece "Continuar con Google" (la lista de proveedores se renueva en 10 minutos). El ingreso vuelve a `/seguidas`.

**Pendiente: correo con Resend (plan gratis: 100 correos al día y 3.000 al mes).**

1. [ ] Crear la cuenta en Resend y **verificar un dominio propio** (por ejemplo `licitafoco.cl`), con los registros DNS que indica Resend. Un subdominio de `vercel.app` no se puede verificar.
2. [ ] Crear una API key con permiso *Sending access*, limitada a ese dominio.
3. [ ] En Supabase → Authentication → Emails → SMTP Settings, activar *Custom SMTP* con:

   | Campo | Valor |
   | --- | --- |
   | Host | `smtp.resend.com` |
   | Puerto | `465` |
   | Usuario | `resend` |
   | Contraseña | la API key |
   | Remitente | `noreply@<dominio>`, con nombre "LicitaFoco" |

4. [ ] Subir el límite en Authentication → Rate Limits → *Emails sent per hour* (por ejemplo a 30). Supabase deja 2 por hora mientras no haya SMTP propio.
5. [ ] Plantillas en español, con el enlace por `token_hash`, que funciona aunque se abra en otro navegador. Se cambian en Authentication → Emails → Templates. Con SMTP activo, también se pueden cambiar por la API de administración.
   - **Magic Link** y **Confirm signup**. Las dos usan el mismo enlace, porque la primera vez Supabase envía "Confirm signup":

     ```html
     <h2>Ingresa a LicitaFoco</h2>
     <p>Usa este enlace para ingresar. Vence en una hora y sirve una sola vez.</p>
     <p><a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email">Ingresar a LicitaFoco</a></p>
     <p>Si no lo pediste, ignora este correo.</p>
     ```

   - **Asuntos:** "Tu enlace para ingresar a LicitaFoco" y "Confirma tu correo en LicitaFoco".

   `{{ .RedirectTo }}` es `https://<sitio>/auth/confirmar`: la aplicación lo envía al pedir el enlace.
6. [ ] Verificar: pedir un enlace en `/ingresar` con una cuenta que no sea del equipo. El correo llega en español, y el enlace abre la sesión incluso en otro navegador.

**Después del despliegue:**

- [ ] `GET /api/cuenta` responde `enabled: true` y `Cache-Control: private, no-store`.
- [ ] Ingresar, seguir una licitación y ver la estrella llena en otro equipo con la misma cuenta.
- [ ] Tras el siguiente sync, `metadata->'notifications'` de `sync_runs` informa `reminders` y `purged`:

  ```sql
  select source, started_at, metadata->'notifications', metadata->'followedRecheck'
  from public.sync_runs order by started_at desc limit 4;
  ```

- [ ] Reversión de la interfaz: Vercel *Instant Rollback*. Las tablas de cuentas pueden quedar, porque la web anterior no las usa. La reversión de la base está en [MIGRATIONS.md](MIGRATIONS.md#202612230010--cuentas-seguidas-en-la-cuenta-y-avisos).

## Reversión

| Qué | Cómo | Riesgo |
| --- | --- | --- |
| Web | Vercel → Deployments → *Instant Rollback* al despliegue anterior | Bajo: se verificó que el código anterior funciona con el esquema nuevo, aunque con los filtros vacíos. |
| Sync | Revertir el commit en `main`, o desactivar temporalmente el workflow | Bajo: el ETL anterior es compatible con el esquema. |
| Base | No hace falta revertir. Cada migración describe su recuperación en [MIGRATIONS.md](MIGRATIONS.md). | El cambio de montos 0 → `NULL` es intencional e irreversible. |
| Compra Ágil | Desactivar el paso "Sincronizar compras ágiles" del workflow y ejecutar `select public.cleanup_compras_agiles(8);` con la clave de servicio, o `delete from public.tenders where mechanism = 'compra_agil';` | Bajo: la interfaz muestra 0 en "Compras ágiles" y las licitaciones no cambian. |
| Caché | Sin `REVALIDATE_SECRET`, la caché expira sola en 5 minutos (búsqueda y ficha) o en 15 (opciones y similares). | — |
