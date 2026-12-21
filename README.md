# LicitaFoco

**Tu próxima oportunidad comienza aquí.**

LicitaFoco es una aplicación web para explorar licitaciones de Mercado Público publicadas durante los últimos 7 días calendario en `America/Santiago`. El frontend consulta Supabase; la API de ChileCompra sólo se consume desde el proceso de ingesta.

## Estado del MVP

Incluye:

- integración real con la API v1 de licitaciones de Mercado Público;
- carga inicial e incremental, enriquecimiento por código, reintentos, cuota, checkpoints e idempotencia;
- PostgreSQL/Supabase con migración versionada, funciones RPC, índices y RLS;
- clasificación configurable por prefijos UNSPSC, usando la regla más específica por categoría;
- búsqueda, filtros combinables, orden y paginación en servidor;
- listado y detalle responsive, enlace a la ficha oficial y transparencia de fuente;
- modo demo separado y claramente identificado;
- CI, sincronización incremental cada hora, Vitest, Playwright y configuración para Vercel.

No contiene credenciales reales ni afirma una sincronización o despliegue que no haya sido ejecutado.

## Inicio rápido en modo demo

Requiere Node.js 22 o superior.

```powershell
npm install
$env:DEMO_MODE="true"
npm run dev
```

Abre `http://localhost:3000`. Los códigos `DEMO-*` son ficticios, no se almacenan en Supabase y no enlazan a Mercado Público.

## Puesta en marcha con datos reales

1. Crea un proyecto gratuito en Supabase.
2. Ejecuta [la migración SQL](supabase/migrations/202612180001_initial_schema.sql).
3. Solicita tu ticket personal en el [sitio oficial de la API de ChileCompra](https://www.chilecompra.cl/api/).
4. Copia `.env.example` como `.env.local` y configura Supabase y el ticket.
5. Ejecuta la carga inicial: `npm run sync:initial`.
6. Inicia la aplicación: `npm run dev`.

El procedimiento detallado, incluidos GitHub Secrets y Vercel, está en [SETUP.md](SETUP.md).

## Scripts

| Comando | Uso |
| --- | --- |
| `npm run dev` | Desarrollo local |
| `npm run build` | Build de producción |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript estricto |
| `npm test` | Pruebas unitarias con Vitest |
| `npm run test:e2e` | Pruebas E2E con Playwright |
| `npm run sync:initial` | Carga inicial de 7 días |
| `npm run sync -- --days=3` | Sincronización incremental |
| `npm run sync -- --resume=<run-id>` | Reanuda los códigos pendientes de un checkpoint |
| `npm run check` | Lint, tipos, unitarias y build |

## Flujo de datos

```text
GitHub Actions / ejecución local
        │
        ▼
API Mercado Público ── listado por fecha ──► códigos deduplicados
        │                                       │
        └──────── detalle por código ◄──────────┘
                         │
                         ▼
             validación + normalización
                         │
                         ▼
             UPSERT transaccional + UNSPSC
                         │
                         ▼
                   Supabase/RLS
                         │
                         ▼
                Next.js Server Components
```

La fecha pública se toma exclusivamente de `Fechas.FechaPublicacion` del detalle. `FechaCreacion` de la respuesta no se utiliza como publicación. La ejecución horaria consulta una ventana móvil de tres días y una cola persistente, por lo que los pendientes no se pierden al salir de esa ventana. Los errores repetidos usan espera exponencial hasta 24 horas y un `HTTP 429` detiene limpiamente la ejecución para no insistir desde una IP limitada.

## Seguridad

- El ticket de ChileCompra y la clave secreta de Supabase sólo existen en `.env.local` o GitHub Secrets.
- El navegador recibe únicamente la URL y la clave publicable de Supabase; RLS permite lectura y bloquea escritura.
- Las consultas públicas usan RPC sin SQL dinámico y límites de página.
- React escapa la salida y el pipeline elimina HTML, scripts y caracteres de control.
- La aplicación incorpora CSP, `X-Frame-Options`, `nosniff`, política de referer y Permissions Policy.
- Los errores del cliente API eliminan cualquier `ticket=` antes de registrarse.

## Calidad verificada localmente

- ESLint: aprobado sin warnings.
- TypeScript estricto: aprobado.
- Vitest: 10/10 pruebas aprobadas.
- Playwright: 2/2 flujos aprobados en Chromium de escritorio y 2/2 en móvil.
- `npm audit`: 0 vulnerabilidades.
- Build de producción Next.js: aprobado.

Lighthouse sobre la build de producción en modo demo:

| Página | Performance | Accessibility | Best Practices | SEO |
| --- | ---: | ---: | ---: | ---: |
| Portada | 91 | 100 | 100 | 100 |
| Detalle | 100 | 100 | 100 | 100 |

La portada registró FCP/LCP de 1,8 s, TBT de 330 ms y CLS 0; el detalle, FCP/LCP de 1,3 s, TBT de 10 ms y CLS 0. Son mediciones locales con datos demo: la latencia real de Supabase y Vercel debe medirse después del despliegue.

## Estructura

```text
src/app/                 App Router, páginas, SEO y health check
src/components/          interfaz y componentes shadcn-style
src/lib/chilecompra/     cliente, esquemas y normalización de la API
src/lib/data/            acceso server-side a Supabase y modo demo
scripts/                 sincronización ETL
supabase/migrations/     esquema, RLS, RPC, índices y clasificación
tests/                   pruebas unitarias y end-to-end
.github/workflows/       CI y sincronización programada
```

## Documentación

- [Arquitectura y decisiones](ARCHITECTURE.md)
- [Configuración y despliegue](SETUP.md)
- [Evolución del producto](ROADMAP.md)
- [Guía para agentes](AGENTS.md)
- [Documentación oficial de licitaciones](https://api.mercadopublico.cl/documentos/Documentaci%C3%B3n%20API%20Mercado%20Publico%20-%20Licitaciones.pdf)

## Limitaciones conocidas

- ChileCompra puede entregar campos ausentes o variantes históricas; los esquemas son tolerantes, pero un detalle sin `FechaPublicacion` queda pendiente y no se publica.
- No se descargan adjuntos: el usuario se deriva a la ficha oficial.
- El sitemap contiene la portada. Un sitemap dinámico por licitación puede añadirse cuando exista volumen real estable.
