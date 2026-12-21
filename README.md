# LicitaFoco

**Tu próxima oportunidad comienza aquí.**

LicitaFoco es una aplicación web para explorar licitaciones de Mercado Público publicadas durante los últimos 7 días calendario en `America/Santiago`. El frontend consulta Supabase; la API de ChileCompra sólo se consume desde el proceso de ingesta.

## Estado del MVP

Incluye:

- **Datos de ChileCompra**:
  - integración real con la API v1 de licitaciones de Mercado Público;
  - errores tipados (ticket inválido, 10500, límite de tasa, `Codigo 10000`).
- **Sincronización horaria**:
  - el listado `estado=activas` actualiza estado y cierre de todas las abiertas con una sola solicitud;
  - el detalle se pide sólo si algo cambió o pasaron 72 horas;
  - se detectan cambios: plazo extendido, estado, monto, ítems, adjudicación y revocación.
- **PostgreSQL/Supabase**:
  - migraciones versionadas;
  - acceso público sólo por RPC `SECURITY DEFINER` con la ventana impuesta en SQL;
  - RLS y candado contra ejecuciones simultáneas.
- **Búsqueda en español sin acentos**:
  - incluye los productos solicitados;
  - admite frases (`"aseo industrial"`), exclusiones (`-arriendo`) y `or`;
  - ordena por relevancia, con extracto resaltado y "por qué aparece".
- **Filtros**:
  - vigencia, monto informado y novedades desde la última visita;
  - sugerencias bajo demanda para organismo, comuna y categoría;
  - atajos de un clic, chips, vista tabla y 25/50 por página.
- **Funciones sin cuenta**, guardadas en el navegador: Seguidas, descartadas, búsquedas recientes, enlace para compartir.
- **Exportaciones**: CSV (máximo 1.000 filas), feed Atom por búsqueda y `.ics` por licitación.
- **Ficha**: hitos, condiciones, adjudicación sin datos personales, cambios detectados y licitaciones similares.
- **SEO**: sitemap dinámico, Open Graph por licitación y página [`/metodologia`](src/app/metodologia/page.tsx).
- **Modo demo** separado y claramente identificado.
- **Calidad y despliegue**: CI con auditoría de dependencias, actions fijadas por SHA, Dependabot, sincronización cada hora, Vitest, pruebas de base de datos con PGlite, Playwright y configuración para Vercel.

El estado de cada mejora del [recon](docs/recon-2026-12-21.md) está en [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md).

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
2. Aplica **todas** las migraciones de [`supabase/migrations/`](supabase/migrations/) en orden (`supabase db push`). Ver [docs/MIGRATIONS.md](docs/MIGRATIONS.md).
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
| `npm test` | Pruebas unitarias y de base de datos con Vitest |
| `npm run test:unit` | Sólo unitarias |
| `npm run test:db` | Migraciones y RPC sobre PGlite, PostgreSQL en memoria (no requiere Docker) |
| `npm run test:e2e` | Pruebas E2E con Playwright |
| `npm run sync:initial` | Carga inicial de 7 días |
| `npm run sync -- --days=3` | Sincronización incremental |
| `npm run sync -- --resume=<run-id>` | Reanuda los códigos pendientes de un checkpoint |
| `npm run check` | Lint, tipos, unitarias y build |

## Flujo de datos

```text
GitHub Actions (cada hora) / ejecución local
        │
        ▼
API Mercado Público ── estado=activas (1 solicitud) ──► estado, cierre y nombre de todas las abiertas
        │           ── listado por fecha ─────────────► códigos nuevos (registro base)
        │                                                  │
        │                       ¿nuevo, cambió o > 72 h? ◄─┘
        └──────── detalle por código ◄─────────────────────┘
                         │
                         ▼
             validación + normalización + hash
                         │
                         ▼
     ingest_tender: sin cambios → no escribe; con cambios → UPSERT + eventos
                         │
                         ▼
                Supabase (RPC + RLS)
                         │
                         ▼
     Next.js Server Components (caché de 5 min, revalidada tras cada carga)
```

- **Fecha de publicación.** Se toma exclusivamente de `Fechas.FechaPublicacion` del detalle; `FechaCreacion` no se utiliza como publicación.
- **Cobertura de cada ejecución horaria.** Lee el listado `activas`, una ventana móvil de tres días y una cola persistente, así que los pendientes no se pierden al salir de esa ventana.
- **Reintentos.** Los errores repetidos usan espera exponencial de hasta 24 horas.
- **Errores que detienen el run.** Un `HTTP 429` o un ticket inválido lo detienen limpiamente.
- **Errores por licitación.** Un `Codigo 10000` (ChileCompra no puede construir ese detalle) se aparta sin gastar más cuota en ese run.

## Seguridad

- El ticket de ChileCompra y la clave secreta de Supabase sólo existen en `.env.local` o GitHub Secrets.
- El navegador nunca habla con Supabase ni con ChileCompra: la CSP fija `connect-src 'self'`. Las páginas consultan Supabase desde el servidor con la clave publicable.
- `anon` no lee tablas. Sólo ejecuta RPC `SECURITY DEFINER` con `search_path` vacío, campos públicos, la ventana de 7 días impuesta en SQL y topes:

  | Consulta | Tope |
  | --- | --- |
  | Búsqueda | 50 por página |
  | CSV | 1.000 filas |
  | Seguidas | 100 códigos |

- Los parámetros se validan en servidor y no hay SQL dinámico.
- Los errores se muestran con un identificador de incidente, nunca con el mensaje interno.
- React escapa la salida y el pipeline elimina HTML, scripts y caracteres de control.
- El CSV se protege contra inyección de fórmulas.
- La aplicación incorpora CSP, HSTS, COOP, `X-Frame-Options`, `nosniff`, política de referer y Permissions Policy.
- Los errores del cliente API eliminan cualquier ticket antes de registrarse, y el cuerpo de las respuestas con error nunca se registra.
- No se guardan nombres, RUT, correos ni teléfonos de funcionarios o proveedores personas naturales.
- `/api/revalidate` exige un secreto compartido que se compara en tiempo constante; sin secreto configurado, responde 404.
- Las GitHub Actions están fijadas por SHA, y Dependabot revisa npm y Actions cada semana.

## Calidad

La puerta de calidad (`lint`, `typecheck`, `test`, `build`, `npm audit`, Playwright en escritorio y móvil) y sus resultados más recientes están en [docs/TEST_RESULTS.md](docs/TEST_RESULTS.md). Las mediciones de Lighthouse anteriores correspondían a la versión previa y deben repetirse sobre el despliegue nuevo.

## Estructura

```text
src/app/                 App Router: portada, ficha, seguidas, metodología, API, feed, sitemap
src/components/          interfaz y componentes shadcn-style
src/lib/chilecompra/     cliente, errores tipados, esquemas y normalización de la API
src/lib/sync/            política de enriquecimiento y cobertura del ETL
src/lib/data/            acceso server-side a Supabase (cachés) y modo demo
src/lib/export/          CSV, iCalendar y Atom
src/lib/browser-store.ts estado local del navegador (seguidas, descartadas, búsquedas)
scripts/                 sincronización ETL y lanzador de Vitest
supabase/migrations/     esquema, RLS, RPC, índices, búsqueda y detección de cambios
tests/                   unitarias, base de datos (PGlite), end-to-end y fixtures
docs/                    recon, plan, decisiones, migraciones, pruebas y despliegue
.github/                 CI, sincronización programada y Dependabot
```

## Documentación

- [Arquitectura y decisiones](ARCHITECTURE.md)
- [Configuración y despliegue](SETUP.md)
- [Evolución del producto](ROADMAP.md)
- [Plan de implementación por hallazgo](docs/IMPLEMENTATION_PLAN.md) · [Informe](docs/IMPLEMENTATION_REPORT.md) · [Resultados de pruebas](docs/TEST_RESULTS.md)
- [Decisiones de producto pendientes](docs/PRODUCT_DECISIONS.md)
- [Migraciones](docs/MIGRATIONS.md) · [Checklist de despliegue](docs/DEPLOYMENT_CHECKLIST.md)
- [Guía para agentes](AGENTS.md)
- [Documentación oficial de licitaciones](https://api.mercadopublico.cl/documentos/Documentaci%C3%B3n%20API%20Mercado%20Publico%20-%20Licitaciones.pdf)

## Limitaciones conocidas

- ChileCompra puede entregar campos ausentes o variantes históricas. Los esquemas toleran esas variaciones, pero un detalle sin `FechaPublicacion` queda pendiente y no se publica.
- Para algunos códigos, ChileCompra responde HTTP 500 con `Codigo 10000` de forma persistente. Esas licitaciones no aparecen hasta que la API entregue su detalle.
- La ventana pública es de 7 días calendario desde la publicación. Una licitación abierta más antigua no se muestra (ver la [decisión 1](docs/PRODUCT_DECISIONS.md)).
- No incluye Compra Ágil, Convenio Marco ni órdenes de compra. Tampoco se sabe aún si la v1 cubre Mercado Público Modular.
- No se descargan adjuntos: el usuario se deriva a la ficha oficial.
