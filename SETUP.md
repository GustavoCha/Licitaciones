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
2. Aplica todas las migraciones versionadas de `supabase/migrations/` en orden.
3. Revisa que las tablas tengan RLS habilitado.
4. En **Settings → API Keys**, confirma que la publishable key no puede insertar en `tenders`.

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
```

El frontend necesita sólo URL + publishable key. El script de sincronización necesita además secret key + ticket.

## Carga inicial

```powershell
npm install
npm run sync:initial
```

La carga consulta siete listados diarios, deduplica y pide el detalle de cada código priorizado. Revisa `sync_runs` en Supabase. Un estado `partial` conserva los datos correctos y programa automáticamente los fallos con espera exponencial. También puede reanudarse manualmente desde su checkpoint:

```powershell
npm run sync -- --resume=UUID_DEL_RUN
```

## Desarrollo y pruebas

```powershell
npm run dev
npm run lint
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
```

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

No necesitas guardar la publishable key para el workflow de datos.

`data-sync.yml` se ejecuta en el minuto 17 de cada hora y reconsulta una ventana móvil de tres días. También recupera la cola persistente completa, incluidos los pendientes que ya salieron de esa ventana. Tiene un presupuesto máximo de 300 solicitudes por ejecución (7.200 al día como techo teórico) y separa las llamadas por al menos tres segundos. También admite ejecución manual con 1, 3, 7 o 14 días. Cada solicitud fallida tiene un solo reintento inmediato; un `HTTP 429` espera al menos 60 segundos y, si persiste, detiene limpiamente el run para continuarlo después.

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
   - `DEMO_MODE=false`.
5. No agregues `MERCADO_PUBLICO_TICKET` ni `SUPABASE_SECRET_KEY` a Vercel: la web no los necesita.
6. Despliega y visita `/api/health`.
7. Actualiza `SITE_URL` al dominio definitivo y vuelve a desplegar para canonical, Open Graph, robots y sitemap.

## Retención

`DATA_RETENTION_DAYS=30` es el valor inicial. Cada sincronización llama `cleanup_old_tenders`; las claves foráneas eliminan ítems y relaciones. La interfaz siempre vuelve a limitar a 7 días independientemente de la retención.

## Solución de problemas

- **HTTP 429:** el cliente espera al menos 60 segundos y realiza un reintento. Si persiste, conserva el checkpoint y finaliza como `partial`; la siguiente ejecución retoma la cola sin descartar los listados que sí respondieron.
- **Detalle sin publicación:** queda pendiente; no se muestra públicamente hasta obtener `Fechas.FechaPublicacion`.
- **Métricas en cero:** confirma migración, carga y `DEMO_MODE=false`.
- **Error de RLS:** verifica que la migración completa se ejecutó y que Vercel usa la publishable key, no una clave administrativa.
- **Run parcial:** los datos válidos siguen publicados y los códigos fallidos se reintentan automáticamente; usa `--resume` sólo si necesitas forzar una recuperación manual.
