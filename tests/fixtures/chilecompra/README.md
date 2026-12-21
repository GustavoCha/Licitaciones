# Fixtures de contrato de la API de Mercado Público (B-9)

| Archivo | Origen | Caso |
| --- | --- | --- |
| `ticket-invalid.json` | **Observado** el 21-dic-2026 con un ticket falso (HTTP 203). | Ticket inválido o revocado |
| `concurrent-10500.json` | Forma reportada por la comunidad (sin grabación propia). | Peticiones simultáneas |
| `record-error-10000.json` | **Observado** el 21-dic-2026 (HTTP 500) en 36 códigos, repetible durante días. | ChileCompra no logra generar el detalle de un código |
| `listing-empty.json` | Forma documentada en el diccionario oficial. | Listado legítimamente vacío |
| `listing-date.json` | Forma documentada; códigos y nombres ficticios. | Listado por fecha |
| `listing-active.json` | Forma documentada para `estado=activas`; datos ficticios. | Listado de activas |
| `listing-count-mismatch.json` | Construido para la prueba. | `Cantidad` distinta del largo de `Listado` |
| `detail-complete.json` | Campos del diccionario oficial (2015, reeditado en 2026); datos ficticios. Incluye campos personales que **no** deben persistirse. | Detalle completo |
| `detail-hidden-amount.json` | Ídem. | `VisibilidadMonto = 0` |
| `detail-zero-amount.json` | Ídem. | `MontoEstimado = 0` con monto visible |
| `detail-no-items.json` | Ídem. | Detalle sin ítems |
| `detail-missing-fields.json` | Ídem. | Campos opcionales ausentes y tipos alternativos |

El 21-dic-2026 se verificó con el ticket real que `estado=activas` entrega exactamente los cuatro
campos de `listing-active.json` (3.917 filas, todas con `CodigoEstado = 5`) y que el detalle trae
los campos de `detail-complete.json`. Los fixtures marcados como "forma documentada" pueden
reemplazarse por respuestas reales anonimizadas (ver docs/IMPLEMENTATION_PLAN.md, B-9).
Ningún fixture contiene credenciales ni datos de personas reales.
