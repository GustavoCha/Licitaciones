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
| Next.js App Router | Server Components, validación de URL, SEO y presentación |
| Supabase PostgreSQL | Persistencia, RLS, búsqueda, métricas, filtros y transacciones de ingesta |
| `ChileCompraClient` | Autenticación por query string, timeout, cuota, rate gate y backoff |
| `sync-tenders.ts` | Extract, transform, load, checkpoint, reanudación y retención |
| GitHub Actions | CI y sincronización diaria nocturna |
| Vercel | Hosting del frontend y Route Handler de salud |

## Modelo de datos

- `tenders`: entidad principal, estado, fechas, comprador, monto, moneda y control de enriquecimiento.
- `categories`: catálogo UNSPSC observado en la API.
- `tender_items`: productos o servicios solicitados.
- `tender_categories`: relación muchos-a-muchos derivada de ítems.
- `rubrics`: taxonomía amigable configurable.
- `rubric_unspsc_rules`: prefijos oficiales que alimentan cada rubro.
- `tender_rubrics`: clasificación materializada y trazable.
- `sync_runs`: auditoría, contadores, cuota, error resumido y checkpoint.

Las relaciones dependientes usan `ON DELETE CASCADE`, de modo que la retención elimina ítems y clasificaciones en la misma transacción.

## Pipeline

### Extract

- Consulta una vez por fecha (`fecha=DDMMAAAA`).
- Deduplica por `CodigoExterno`.
- Prioriza registros nuevos o con `enrichment_status != complete`.
- Añade licitaciones recientes con detalle antiguo para refrescar estado y cierre.
- Limita ráfagas a menos de 4 solicitudes por segundo mediante `SYNC_REQUEST_INTERVAL_MS=350`.
- Cada intento, incluidos reintentos, consume el presupuesto de `SYNC_REQUEST_BUDGET`.

### Transform

- Zod valida la envoltura, listado y detalle con campos opcionales.
- Fechas sin offset se interpretan como hora local de `America/Santiago` y se guardan en UTC.
- Texto externo se convierte a texto plano y se acota por longitud.
- Estado se conserva desde la glosa oficial o se normaliza desde el código conocido.
- `CodigoCategoria` o, en su ausencia, `CodigoProducto` alimentan UNSPSC.
- El monto oculto o ausente queda `NULL`; nunca se convierte a cero.
- Se genera un SHA-256 del detalle normalizado para trazabilidad futura.

### Load

- Los listados crean o actualizan un stub idempotente.
- `ingest_tender(jsonb)` ejecuta en una transacción el UPSERT, reemplazo de ítems, categorías y rubros.
- El checkpoint almacena códigos pendientes cada 25 detalles.
- `--resume=<id>` vuelve a procesar sólo `remainingCodes`.
- Tras una carga, `cleanup_old_tenders` aplica la retención configurable.

## Consultas públicas

`search_tenders` ejecuta todos los filtros, orden y paginación en PostgreSQL. No usa SQL dinámico. La ventana de 7 días se vuelve a imponer en servidor aunque el usuario modifique la URL.

`get_tender_metrics`, `get_filter_options` y `get_tender_detail` sólo exponen campos públicos. `get_sync_status` es `SECURITY DEFINER`, pero retorna exclusivamente fechas y estado; nunca errores internos ni secretos.

## Seguridad y RLS

Las tablas públicas autorizadas permiten `SELECT` a `anon` y `authenticated`. No existe política de `INSERT`, `UPDATE` o `DELETE` para esos roles. `sync_runs` no tiene lectura directa pública. La Secret Key opera con el rol `service_role` para la ingesta y omite RLS en el backend.

No se persisten nombres, correos, teléfonos ni RUT de personas responsables aunque la API histórica los documente, porque no son necesarios para el producto.

## Caché

Las consultas server-side se almacenan hasta 300 segundos con tags de Next.js. Esto reduce carga sin presentar la API externa en tiempo real. La frescura real siempre se comunica con `lastSuccessfulAt`.

## Decisiones UX de la skill de diseño

Se aplicó la dirección **Framed sheet**, seed `2064781559`: marco verde grisáceo, hoja blanca con borde fino y sin sombra, densidad media y color concentrado en datos y acción. La “cara” elegida es el marco derivado del verde petróleo de la marca; el elemento propio es el logotipo radar/brújula y la ventana móvil de siete días. La pregunta principal de la portada es “¿qué licitación reciente encaja con mi negocio?”.
