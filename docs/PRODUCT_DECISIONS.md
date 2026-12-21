# Decisiones de producto pendientes

Ninguna de estas decisiones se implementó. Cada una cambia una regla de AGENTS.md, agrega un servicio externo o guarda datos que hoy no se guardan, y por eso necesita la aprobación del dueño del producto. Para cada una se indica qué deja preparado la Fase 1, para que decidir no obligue a rehacer trabajo.

Origen: §4, §5 y §9 del [recon](recon-2026-12-21.md). Estado de cada hallazgo: [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).

## Resumen

| # | Decisión | Recomendación | Bloquea |
| --- | --- | --- | --- |
| 1 | Ventana pública "abiertas + publicadas en 7 días" | Adoptarla | F-9, G-1 (las seguidas vencen) |
| 2 | Compra Ágil v2 como producto aparte | Medir primero la cuota; después decidir | B-7 |
| 3 | Retención e histórico de adjudicaciones | Sólo agregados, con respaldo | Fichas de organismo, competencia |
| 4 | Fuente de tipo de cambio (UF, UTM, USD, EUR) | Banco Central o CMF | D-11 (comparar entre monedas), F-5 (equivalencia en CLP) |
| 5 | OCDS, Plan Anual de Compras y Convenio Marco | Empezar por OCDS en agregado | B-7 |
| 6 | Cuentas, correo, analítica y monitoreo | Monitor gratuito ya; cuentas después | Q-6, G-7 (push), alertas |
| 7 | IA, embeddings, MCP y modelo comercial | Calce por reglas antes que IA | Q-7 |
| A | Nonce en la CSP | Mantener `'unsafe-inline'` por ahora | S-5 |
| B | Límite de solicitudes por IP | No por ahora | S-6 |
| C | Copia cruda (`SYNC_STORE_RAW`) | Apagada en producción | B-6 |
| D | Códigos que ChileCompra rechaza con `Codigo 10000` | Abandonarlos antes | — |
| E | Filtro de organismo por nombre | Tabla de organismos con la decisión 3 | UX-4 |
| F | Aplicar filtros al cambiar cada control | No | UX-1 |
| G | Plataforma Modular | Conseguir un código conocido | B-10, D-13 |

## 1. Ventana pública: "abiertas + publicadas en 7 días"

**Problema.** Hoy se muestran las licitaciones publicadas en los últimos 7 días calendario de Chile. Los plazos mínimos (DS 661, art. 46) hacen que las de más monto queden visibles sólo una parte de su vida:

| Tipo | Tiempo visible |
| --- | --- |
| LE | ≤ 70 % |
| LP | ≤ 35 % |
| LR | ≤ 23 % |

Además, una licitación seguida desaparece a los 7 días aunque siga abierta.

**Opciones.**

- **(a) Mantener la regla.** Es lo que está implementado, con mitigaciones:
  - las métricas dicen "Publicadas en 7 días" y "Reciben ofertas";
  - `/seguidas` enlaza a la ficha oficial cuando una licitación sale de la ventana;
  - `/metodologia` explica el límite.
- **(b) Abiertas (estado Publicada y cierre futuro) + publicadas en 7 días.** La portada pasaría a tener pestañas *Abiertas · Nuevas (7 días) · Cerradas recientes*.

**Recomendación:** (b).

**Lo que ya está listo.** El listado `estado=activas` se lee en cada sync (B-2): cuesta una sola solicitud y trae entre 3.837 y 3.917 filas. La ventana está centralizada en `public_window_start()`, `public_window_end()` e `is_publicly_visible()`. Cambiar la regla toca esas tres funciones, las políticas RLS, `src/lib/time.ts`, las pruebas de ventana en DB0 y la regla de AGENTS.md.

**Requiere:** autorización para cambiar AGENTS.md ("Mantén la ventana pública de 7 días…").

## 2. Compra Ágil v2

**Contexto.**

- Concentra el volumen de las pymes: unos 787.000 procesos en 2025.
- Cierra en 1 a 3 días.
- Tiene una API distinta: `api2.mercadopublico.cl/v2/compra-agil`, con el ticket en el header y consulta incremental por `cambio_desde`.
- No se sabe si comparte la cuota de 10.000 solicitudes diarias con la v1.

**Recomendación.**

1. Medir primero, con un script manual que no escriba en la base, si consume la misma cuota.
2. Si se aprueba, guardar en una tabla aparte (`quick_purchases`), con su propia ventana y su propia sección en la interfaz. Nunca mezclar con licitaciones.

**Lo que ya está listo.** Los errores tipados (`errors.ts`) y la cola de reintentos sirven también para otra fuente. El adaptador por fuente (B-7) queda pendiente de esta decisión.

## 3. Retención e histórico

**Contexto.**

- Hoy se guardan 30 días (`DATA_RETENTION_DAYS`) y los eventos de cambio desaparecen con su licitación.
- Las adjudicaciones y las ofertas permitirían ver quién gana, a qué precio y con cuántos oferentes.
- El plan gratuito de Supabase tiene 500 MB y no tiene respaldo en el tiempo (PITR).
- Los proveedores personas naturales están protegidos por la Ley 19.628 y la Ley 21.719.

**Recomendación.** Guardar sólo agregados (UNSPSC × organismo × proveedor persona jurídica) y agregar un `pg_dump` nocturno cifrado en cuanto exista histórico propio que no se pueda reconstruir desde la API.

**Lo que ya está listo.**

- El detalle guarda la adjudicación de la v1 sin personas: fecha, número, cantidad de oferentes y URL del acta.
- `tender_events` registra los cambios.
- La copia cruda saneada (B-6) ya quita los datos personales.

## 4. Tipo de cambio

**Contexto.** El filtro de monto compara sólo dentro de una moneda, CLP por defecto (D-11). La UF se muestra como "UF" sin equivalencia en pesos (F-5), porque inventar una equivalencia violaría la regla "desconocido es NULL".

**Opciones.**

| Fuente | Costo | Observaciones |
| --- | --- | --- |
| API del Banco Central | Gratuita, con registro | Fuente oficial |
| API de la CMF | Gratuita, con registro | Oficial |
| mindicador.cl | Gratuita | No oficial y sin acuerdo de servicio |

**Recomendación.** Banco Central o CMF, consultados una vez al día desde el Action. El resultado se guardaría como `estimated_amount_clp` y `fx_date` usando el valor del día de publicación.

**Requiere:** aprobar un servicio externo nuevo, aunque sea gratuito, y guardar su credencial como secreto.

## 5. OCDS, Plan Anual de Compras y Convenio Marco

| Fuente | Qué aporta | Riesgo |
| --- | --- | --- |
| OCDS `/record/{codigo}` | Ofertas, adjudicación por proveedor y tamaño de empresa. No consume ticket. | Las horas con `Z` son en realidad hora de Chile. Los proveedores personas naturales sólo deben guardarse en agregado. |
| Plan Anual de Compras | Señal temprana de qué planea comprar cada organismo y en qué mes. | Texto libre sin UNSPSC: hay que clasificarlo. |
| Maestras de Convenio Marco | Precio de referencia por producto. | Bajo. |

**Recomendación.** Empezar por OCDS en agregado, junto con la decisión 3.

## 6. Cuentas, correo, analítica y monitoreo

- **Monitoreo de disponibilidad.** `/api/health` ya responde 503 cuando los datos están vencidos (S-3). Sólo falta que algo lo consulte. Opción sin costo: un workflow de GitHub Actions o un monitor gratuito que avise por correo. **Recomendación: activarlo ya.**
- **Analítica.**
  - Opciones: Vercel Web Analytics, o Plausible o Umami autoalojados.
  - Sería un servicio externo nuevo que hay que aprobar.
  - El `search_log` agregado de Q-6 (consulta normalizada y número de resultados por día, sin IP ni usuario) entra en esta misma decisión.
- **Cuentas y correo.**
  - Supabase Auth con enlace mágico, guardando sólo el email.
  - El digest diario necesita un proveedor SMTP o transaccional, que probablemente es un servicio pagado.
  - Mientras tanto, el feed Atom (G-4) y el `.ics` (G-5) cubren las alertas sin costo.
  - El push web (G-7) no requiere proveedor pagado, pero sí guardar suscripciones.

## 7. IA, embeddings, MCP y modelo comercial

**Recomendación.** Antes de cualquier IA, implementar un puntaje de calce explicable por reglas: término en el título, en los ítems, prefijo UNSPSC, región y rango de monto. La búsqueda ya entrega `matchedFields` y `rank`, que son la base de ese puntaje.

Si se autoriza la IA:

- **Resumen con secciones fijas.** Se calcularía en el pipeline sólo para licitaciones nuevas, rotulado "Generado con IA", guardando modelo, versión del prompt y fecha.
- **Búsqueda híbrida.** `pgvector` en el mismo Supabase, con embeddings calculados en el Action con un modelo abierto.
- **MCP o API de sólo lectura.** Se construiría sobre las RPC públicas que ya existen.

**Requiere:** autorización explícita y un presupuesto, según la regla de AGENTS.md y el ROADMAP.

## Decisiones técnicas tomadas durante la implementación

Estas decisiones se tomaron para no bloquear la Fase 1. Se registran aquí para que el dueño pueda revertirlas.

### A. CSP sin nonce (S-5)

- **Qué se hizo.** La CSP quedó con `connect-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'` y `form-action 'self'`. `script-src` mantiene `'unsafe-inline'`.
- **Por qué.** Según la guía de Next 16 (`node_modules/next/dist/docs/app/guides/content-security-policy.md`), un nonce exige renderizar dinámicamente todas las páginas y agregar un `proxy`.
  - Hoy `/metodologia`, `/seguidas` y `/sitemap.xml` (con ISR de 1 h) son estáticas y pasarían a renderizarse en cada solicitud.
  - La portada y la ficha ya son dinámicas, así que para ellas el costo es bajo.
- **Alternativa.** La integridad de subrecursos (`experimental.sri`) es experimental y no cubre los scripts en línea.
- **Recomendación.** Activar el nonce cuando se acepte el renderizado dinámico de esas páginas.

### B. Límite de solicitudes por IP (S-6)

- **Qué se hizo.** La clave de caché es el filtro ya validado y canónico, y los parámetros tienen topes.
- **Lo que falta.** Las combinaciones válidas pero distintas siguen llegando a la base.
- **Opciones.** Un límite por IP requiere un WAF (Vercel Firewall) o un almacén compartido, y Redis está prohibido sin autorización.
- **Recomendación.** Activar las reglas gratuitas del firewall de Vercel si se observa abuso.

### C. Copia cruda apagada (B-6)

- **Qué se hizo.** `SYNC_STORE_RAW=false` en el workflow.
- **Cómo funciona si se activa.** `private.tender_raw` guarda el detalle sin datos personales: se quitan `RutUsuario`, `CodigoUsuario`, `NombreUsuario`, `CargoUsuario`, nombres de responsables, RUT y nombre del proveedor, correos y teléfonos, a cualquier profundidad. Una prueba unitaria lo verifica. Las copias de más de 14 días se borran (`SYNC_RAW_RETENTION_DAYS`).
- **Por qué está apagada.** Ocupa espacio del plan gratuito y sólo sirve para reprocesar sin gastar cuota.
- **Recomendación.** Encenderla sólo durante un cambio del normalizador.

### D. Códigos que ChileCompra rechaza con `Codigo 10000`

- **Hallazgo nuevo.** El 21-dic-2026, algunos códigos respondieron HTTP 500 con `{"Codigo":10000,"Mensaje":"String or binary data would be truncated…"}`, repetido durante días. Es un error del lado de ChileCompra. Al cierre había 41 registros sin detalle por HTTP 500, y en los códigos diagnosticados el cuerpo era `Codigo 10000`.
- **Qué se hizo.**
  - Se tipó como `ChileCompraRecordError`: no se reintenta en el mismo run y no detiene el resto.
  - Esos códigos van al final de la cola (`compareCandidates`).
  - Pasan a `abandoned` tras `SYNC_MAX_ENRICHMENT_ATTEMPTS=8` intentos con espera exponencial.
- **Consecuencia.** Esas licitaciones **no se muestran**. Sin detalle no hay `FechaPublicacion`, y la regla prohíbe usar `FechaCreacion`. Los 41 registros tienen `published_at` nulo.
- **Pregunta abierta.** ¿Abandonarlos antes, por ejemplo tras 3 errores 10000, o avisar a ChileCompra? `/metodologia` ya informa esta limitación.

### E. Filtro de organismo por nombre exacto

- **Qué se hizo.** La sugerencia de organismo envía el nombre, y la búsqueda acepta el código o el nombre exacto.
- **Limitación.** Dos organismos con el mismo nombre y distinto código quedan agrupados.
- **Solución propuesta.** La tabla `organizations`, alimentada cada semana por `Empresas/BuscarComprador` (1 solicitud), permitiría filtrar sólo por código. Encaja con las fichas de organismo de la decisión 3.

### F. Aplicar filtros al cambiar cada control (UX-1)

- **Qué se hizo.** Se mantuvo el botón "Aplicar filtros".
- **Por qué.** Con sugerencias bajo demanda y campos de texto, enviar el formulario en cada cambio recargaría la página en cada tecla, y sin JavaScript el formulario igual funciona.
- **Implementado.** Chips por filtro, "Limpiar todos los filtros" y atajos de un clic (UX-3).

### G. Plataforma Modular (B-10, D-13)

- **Situación.** No se pudo hacer la prueba de humo porque no se dispone de un código Modular conocido. Los 3.027 códigos de Supabase siguen el formato estándar.
- **Cuando haya un código.** Consultarlo en la v1 con `npm run sync -- --days=1` o con el cliente. Si no aparece, registrar la brecha en `/metodologia` y en la portada.
