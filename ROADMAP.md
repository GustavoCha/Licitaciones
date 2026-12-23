# Roadmap

El estado detallado por hallazgo está en [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md).

## Entregado

**MVP**

- Ingesta de licitaciones v1, detalle e ítems UNSPSC.
- Persistencia, RLS, retención, búsqueda y métricas.
- Rubros configurables por código oficial.
- Interfaz responsive de exploración y detalle.
- CI y sincronización programada.

**Fase 0: correcciones, seguridad y calidad de datos**

- Errores tipados de ChileCompra.
- Candado contra ejecuciones simultáneas.
- Montos desconocidos como `NULL`.
- Ventana exacta en hora de Chile.
- `anon` sin acceso a tablas.
- `/api/health` con frescura de datos.
- Correcciones de interfaz F-1 a F-12, L-2 y L-7.

**Fase 1: ingesta incremental y producto sin cuentas**

- **Ingesta:** listado `activas`, re-detalle sólo con cambios, eventos de cambio y escrituras evitadas.
- **Búsqueda:** en español con ítems, relevancia y extracto.
- **Filtros y vistas:** sugerencias bajo demanda, atajos y vista tabla.
- **Sin cuenta:** seguidas, descartadas y novedades desde la última visita.
- **Exportaciones:** CSV, Atom y `.ics`.
- **Ficha y SEO:** ficha ampliada, sitemap dinámico, Open Graph y `/metodologia`.
- **Plataforma:** revalidación bajo demanda, actions fijadas por SHA y Dependabot.

**Compra Ágil y búsqueda más amplia (22-dic-2026)**

- Compra Ágil (API v2) como tipo de compra principal, junto a las licitaciones.
- Sinónimos y "alguna de las palabras" en la búsqueda.

**Cuentas y avisos, etapa 1 (23-dic-2026)**

Ver [docs/perfil-alertas-prediccion-2026-12-23.md](docs/perfil-alertas-prediccion-2026-12-23.md).

- Cuenta con Google o enlace al correo.
- Seguidas, etapas, notas y descartes en la cuenta, importados desde el navegador.
- Avisos en la app por cambios de plazo, de monto o de estado, y recordatorios de cierre.
- Las seguidas se conservan después de la retención y se revisan una vez al día hasta su resultado.

## Siguiente iteración (sin decisiones pendientes)

- Desplegar la Fase 1 y observar 48 horas de sincronización (ver [docs/DEPLOYMENT_CHECKLIST.md](docs/DEPLOYMENT_CHECKLIST.md)).
- Activar Google y el correo con Resend para las cuentas (sección 8 de la checklist).
- Cuentas, etapa 2: búsquedas guardadas con frecuencia, resumen por correo (Resend, plan gratis) y "nuevas parecidas a lo que sigo".
- Predicción, v1: historial del organismo (adjudicadas, desiertas y número de ofertas) con agregados OCDS conservados más allá de la ventana, como autorizó el dueño el 23-dic-2026.
- B-10: prueba de humo de Mercado Público Modular con un código conocido.
- Q-5 y L-6: "¿Quisiste decir…?" con `pg_trgm` y un empty state que sugiera qué filtro quitar.
- UX-5: árbol UNSPSC (segmento, familia y clase), a partir de un catálogo oficial en español.
- G-5: `.ics` con todas las seguidas.
- G-7: PWA instalable.
- L-4: chip del rubro con su código UNSPSC.
- L-3: insignia "2º llamado", si existe un campo documentado.
- Medir `EXPLAIN (ANALYZE, BUFFERS)` con volumen real y repetir Lighthouse sobre el despliegue.
- Monitor gratuito que consulte `/api/health` y avise si responde 503.

## Sujeto a decisión del dueño

Ver [docs/PRODUCT_DECISIONS.md](docs/PRODUCT_DECISIONS.md).

1. Ventana pública "abiertas + publicadas en 7 días" (requiere cambiar AGENTS.md).
2. Respaldos de la base (el histórico agregado para la predicción ya está autorizado).
3. Tipo de cambio para comparar montos en CLP.
4. Fuentes OCDS, Plan Anual de Compras y Convenio Marco.
5. Analítica de uso.
6. IA (resúmenes, búsqueda semántica), API o MCP y planes comerciales.

No se activarán pagos, servicios de IA, publicidad ni infraestructura de pago sin aprobación explícita.
