# Checklist de despliegue · Fases 0 y 1

El código de las Fases 0 y 1 se subió a `main` el 21-dic-2026. Ningún paso de Vercel ni de Supabase se ejecutó desde aquí. Los pasos marcados como pendientes los ejecuta una persona con acceso a GitHub, Vercel y Supabase.

## Estado al 21-dic-2026

| Componente | Versión | Nota |
| --- | --- | --- |
| Base de datos Supabase | **Nueva**: migraciones 0001–0005 aplicadas | Ver [MIGRATIONS.md](MIGRATIONS.md). |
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
- [ ] Vista tabla y 50 por página; los filtros se conservan.
- [ ] Ficha de una licitación:
  - [ ] hitos con "Próximo hito";
  - [ ] condiciones;
  - [ ] cambios detectados;
  - [ ] similares;
  - [ ] "Agregar al calendario" descarga un `.ics`.
- [ ] `/licitaciones/NO-EXISTE` responde 404.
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

## Reversión

| Qué | Cómo | Riesgo |
| --- | --- | --- |
| Web | Vercel → Deployments → *Instant Rollback* al despliegue anterior | Bajo: se verificó que el código anterior funciona con el esquema nuevo, aunque con los filtros vacíos. |
| Sync | Revertir el commit en `main`, o desactivar temporalmente el workflow | Bajo: el ETL anterior es compatible con el esquema. |
| Base | No hace falta revertir. Cada migración describe su recuperación en [MIGRATIONS.md](MIGRATIONS.md). | El cambio de montos 0 → `NULL` es intencional e irreversible. |
| Caché | Sin `REVALIDATE_SECRET`, la caché expira sola en 5 minutos (búsqueda y ficha) o en 15 (opciones y similares). | — |
