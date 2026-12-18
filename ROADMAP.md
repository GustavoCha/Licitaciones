# Roadmap

## MVP actual

- Ingesta de licitaciones v1, detalle e ítems UNSPSC.
- Persistencia, RLS, retención, búsqueda y métricas.
- Rubros configurables por código oficial.
- Interfaz responsive de exploración y detalle.
- CI, sincronización diaria y despliegue preparado.

## Siguiente iteración

- Medir volumen real y ajustar índices con `EXPLAIN (ANALYZE, BUFFERS)`.
- Incorporar un sitemap paginado de licitaciones vigentes.
- Añadir pruebas de contrato grabadas con respuestas anonimizadas de ChileCompra.
- Crear panel interno de salud de sincronización sin exponer errores sensibles.
- Refinar reglas UNSPSC con revisión de falsos positivos y cobertura por rubro.
- Añadir revalidación bajo demanda de Vercel después de una carga exitosa.

## Evolución comercial, sujeta a autorización

- Cuentas y búsquedas guardadas.
- Alertas por correo con límites gratuitos.
- Equipos, favoritos y seguimiento.
- Planes y suscripciones.
- Cobertura opcional de Compra Ágil y órdenes de compra mediante APIs oficiales.

No se activarán pagos, servicios de IA, publicidad ni infraestructura de pago sin aprobación explícita.
