# Configuración y despliegue

## Requisitos

- Node.js 22 o superior.
- Cuenta de GitHub.
- Proyecto Supabase (el plan gratuito es suficiente para el MVP).
- Ticket personal de la API de Mercado Público.
- Cuenta Vercel para el despliegue web.

## Solicitar el ticket de ChileCompra

1. Entra al [sitio oficial de la API](https://www.chilecompra.cl/api/).
2. Selecciona **Pide tu ticket**.
3. Acepta las condiciones e ingresa mediante ClaveÚnica.
4. Completa el formulario con datos reales y la opción de solicitud de ticket.
5. Guarda el ticket recibido por correo en un gestor de secretos.

ChileCompra entrega un ticket por persona y limita el uso normal a 10.000 solicitudes diarias. No publiques el valor ni lo uses en variables `NEXT_PUBLIC_*`.

## Crear Supabase

1. Crea un proyecto y anota:
   - Project URL;
   - publishable key;
   - secret key.
2. Aplica todas las migraciones versionadas de `supabase/migrations/` en orden. El detalle de cada una y cómo verificarla está en [docs/MIGRATIONS.md](docs/MIGRATIONS.md).
3. Revisa que las tablas tengan RLS habilitado.
4. Con la publishable key, confirma tres cosas:
   - no puede leer ni insertar directamente en `tenders` (permiso denegado);
   - sí puede ejecutar `search_tenders`;
   - sí puede ejecutar `get_tender_metrics`.

También puedes usar Supabase CLI:

```powershell
supabase link --project-ref TU_PROJECT_REF
supabase db push
```

## Variables locales

```powershell
Copy-Item .env.example .env.local
```

Completa:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://tu-proyecto.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SECRET_KEY=sb_secret_...
MERCADO_PUBLICO_TICKET=...
DEMO_MODE=false
SITE_URL=http://localhost:3000
# Opcional: revalidación de la caché tras cada carga (mínimo 32 caracteres).
REVALIDATE_SECRET=
```

- **Frontend.** Necesita sólo la URL y la publishable key.
- **Script de sincronización.** Necesita además la secret key y el ticket.
- **Variables `SYNC_*`.** Sus valores por defecto y su explicación están en [.env.example](.env.example). Qué variable va en cada entorno (local, Vercel o GitHub Actions) está en [.env.complete.example](.env.complete.example). Las más relevantes:

  | Variable | Por defecto | Qué controla |
  | --- | --- | --- |
  | `SYNC_USE_ACTIVE_LISTING` | `true` | Usar el listado `activas` |
  | `SYNC_DETAIL_REFRESH_HOURS` | `72` | Cada cuánto se refresca un detalle sin cambios |
  | `SYNC_STORE_RAW` | `false` | Guardar la copia cruda saneada |

## Carga inicial

```powershell
npm install
npm run sync:initial
```

La carga lee el listado `activas`, consulta siete listados diarios, deduplica y pide el detalle de cada código priorizado. Revisa `sync_runs` en Supabase. Un estado `partial` conserva los datos correctos y programa automáticamente los fallos con espera exponencial. También puede reanudarse manualmente desde su checkpoint:

```powershell
npm run sync -- --resume=UUID_DEL_RUN
```

## Desarrollo y pruebas

```powershell
npm run dev
npm run lint
npm run typecheck
npm test            # unitarias + base de datos
npm run test:db     # sólo migraciones y RPC, sobre PGlite (PostgreSQL en memoria)
npx playwright install chromium
npm run test:e2e
```

Las pruebas de base de datos no necesitan Docker ni `supabase start`: aplican las migraciones reales sobre PGlite.

Para correr las E2E contra el build de producción, en otro puerto y con un Chromium ya instalado:

```powershell
npm run build
$env:E2E_PORT="3100"; $env:E2E_SERVER="start"
# Opcional: $env:PLAYWRIGHT_CHROMIUM_EXECUTABLE="C:\ruta\a\chrome.exe"
npx playwright test --project=chromium --project=mobile --workers=4
```

En equipos con pocos núcleos, limita `--workers` para evitar falsos fallos por tiempo de espera.

Para trabajar sin credenciales:

```powershell
$env:DEMO_MODE="true"
npm run dev
```

## GitHub Actions

En el repositorio, abre **Settings → Secrets and variables → Actions** y crea:

| Secret | Valor |
| --- | --- |
| `SUPABASE_URL` | URL del proyecto Supabase |
| `SUPABASE_SECRET_KEY` | Secret Key |
| `MERCADO_PUBLICO_TICKET` | Ticket de ChileCompra |
| `REVALIDATE_SECRET` | Opcional: el mismo valor configurado en Vercel |

En **Variables**, crea `SITE_URL` con la URL pública https de producción. El sync la usa para llamar a `/api/revalidate`.

No necesitas guardar la publishable key para el workflow de datos.

`data-sync.yml` se ejecuta en el minuto 17 de cada hora:

1. Lee primero el listado `activas`, que con una solicitud actualiza estado y cierre de todas las abiertas.
2. Reconsulta una ventana móvil de tres días.
3. Sólo pide detalle de lo nuevo, de lo que cambió y de lo que lleva más de 72 horas sin refrescarse. También recupera la cola persistente completa, incluidos los pendientes que ya salieron de esa ventana. Tiene un presupuesto máximo de 300 solicitudes por ejecución (7.200 al día como techo teórico) y separa las llamadas por al menos tres segundos. También admite ejecución manual con 1, 3, 7 o 14 días. Cada solicitud fallida tiene un solo reintento inmediato; un `HTTP 429` espera al menos 60 segundos y, si persiste, detiene limpiamente el run para continuarlo después.

Antes de habilitar el cron, ejecuta **Data sync → Run workflow → 3** y confirma:

- estado `success`, o `partial` cuando el presupuesto deja pendientes para la hora siguiente;
- `api_requests <= 300`;
- registros con `published_at` real;
- categorías e ítems en licitaciones enriquecidas.

## Desplegar en Vercel desde GitHub

1. Sube el repositorio a GitHub.
2. En Vercel selecciona **Add New → Project** e importa el repositorio.
3. Vercel detectará Next.js. No cambies el Build Command (`next build`).
4. Configura sólo estas variables para Production/Preview:
   - `NEXT_PUBLIC_SUPABASE_URL`;
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`;
   - `SITE_URL=https://tu-dominio`;
   - `DEMO_MODE=false`;
   - `REVALIDATE_SECRET`, opcional y con el mismo valor que en GitHub.
5. No agregues `MERCADO_PUBLICO_TICKET` ni `SUPABASE_SECRET_KEY` a Vercel: la web no los necesita.
6. Despliega y visita `/api/health`.
7. Actualiza `SITE_URL` al dominio definitivo y vuelve a desplegar para canonical, Open Graph, robots y sitemap.

## Retención

- **Licitaciones.** `DATA_RETENTION_DAYS=30` es el valor inicial. Cada sincronización llama a `cleanup_old_tenders`, y las claves foráneas eliminan ítems, relaciones y eventos.
- **Registros base.** Los que nunca recibieron `FechaPublicacion` se borran tras `SYNC_STUB_RETENTION_DAYS=14`.
- **Copia cruda.** Si está activa, se borra tras `SYNC_RAW_RETENTION_DAYS=14`.
- **Ventana pública.** La interfaz siempre vuelve a limitar a 7 días, independientemente de la retención.

## Solución de problemas

- **HTTP 429:** el cliente espera al menos 60 segundos y realiza un reintento. Si persiste, conserva el checkpoint y finaliza como `partial`; la siguiente ejecución retoma la cola sin descartar los listados que sí respondieron.
- **Detalle sin publicación:** queda pendiente; no se muestra públicamente hasta obtener `Fechas.FechaPublicacion`.
- **Métricas en cero:** confirma migración, carga y `DEMO_MODE=false`.
- **Error de RLS:** verifica que la migración completa se ejecutó y que Vercel usa la publishable key, no una clave administrativa.
- **Run parcial:** los datos válidos siguen publicados y los códigos fallidos se reintentan automáticamente; usa `--resume` sólo si necesitas forzar una recuperación manual.
- **HTTP 500 con `Codigo 10000`:**
  - es un error de ChileCompra al construir el detalle de ese código y suele repetirse durante días;
  - no se reintenta en el mismo run y va al final de la cola;
  - pasa a `abandoned` tras `SYNC_MAX_ENRICHMENT_ATTEMPTS`.
- **`/api/health` responde 503 (`stale`):** no hubo un sync útil en `SYNC_STALE_AFTER_HOURS`. Revisa la última ejecución de **Data sync** y la tabla `sync_runs`.
- **Filtros de categoría, comuna u organismo vacíos:** la web en producción usa un código anterior a la migración 0003. Despliega la versión actual (ver [docs/DEPLOYMENT_CHECKLIST.md](docs/DEPLOYMENT_CHECKLIST.md)).
