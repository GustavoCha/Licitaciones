# Decisiones de producto pendientes

Salvo la 2, que el dueño del producto resolvió el 22-dic-2026, ninguna de estas decisiones se implementó. Cada una cambia una regla de AGENTS.md, agrega un servicio externo o guarda datos que hoy no se guardan, y por eso necesita la aprobación del dueño del producto. Para cada una se indica qué deja preparado la Fase 1, para que decidir no obligue a rehacer trabajo.

Origen: §4, §5 y §9 del [recon](recon-2026-12-21.md). Estado de cada hallazgo: [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).

## Resumen

| # | Decisión | Recomendación | Bloquea |
| --- | --- | --- | --- |
| 1 | Ventana pública "abiertas + publicadas en 7 días" | Adoptarla | F-9, G-1 (las seguidas vencen) |
| 2 | Compra Ágil v2 | **Resuelta (22-dic-2026):** selector Licitaciones / Compras ágiles / Todas | — |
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
| J | Búsqueda más amplia | Sinónimos curados y "alguna de las palabras" sólo sin coincidencias exactas | — |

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

**Resolución (22-dic-2026).** El dueño del producto pidió separar "Licitaciones, compras ágiles o todas", y que ese sea el filtro más importante de la página. Lo implementado se aparta de la recomendación anterior en un punto:

- **Misma tabla, mecanismo explícito.** Las compras ágiles van en `public.tenders`, con la columna generada `mechanism` en vez de una tabla `quick_purchases`. La opción "Todas" necesita una sola búsqueda, un solo orden y una sola paginación sobre ambos mecanismos. Con dos tablas habría que duplicar la búsqueda, las facetas, la agenda, la ficha, Seguidas y la exportación.
- **Sin mezclar por defecto.** Todas las RPC usan `p_mechanism = 'licitacion'` si no se indica otro valor. La portada abre en "Licitaciones" y sólo junta ambos mecanismos cuando se elige "Todas". Cada fila de compra ágil lleva la marca "Compra Ágil".
- **Cuota.** No se confirmó si la v2 comparte las 10.000 solicitudes diarias con la v1. El ETL supone que sí: `SYNC_DAILY_REQUEST_CAP=9000` suma las solicitudes de ambas fuentes desde la medianoche de Chile.

Detalle técnico en la decisión I y en [MIGRATIONS.md](MIGRATIONS.md) (202612220007).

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

### H. Rediseño de la interfaz (21-dic-2026)

- **Agenda en vez de métricas.** La franja de cuatro números se reemplazó por la agenda de cierres: dice lo mismo (cuántas cierran pronto) y además filtra. Las métricas quedan en una frase bajo el título.
- **Facetas como enlaces, resto como formulario.** Región, área y tipo se eligen con un toque y muestran conteos; los campos de texto, montos y fechas siguen detrás de "Aplicar filtros" (decisión F). El formulario conserva las facetas con campos ocultos.
- **Vista rápida con ruta interceptada.** Se eligió sobre un panel con estado propio porque la URL sigue siendo compartible y "Atrás" funciona sin código extra.
- **Etapas y notas sólo en el navegador.** Igual que las seguidas: no hay cuentas, así que no se guardan en servidor. La nota se limita a 280 caracteres y se borra al dejar de seguir.
- **Sin vista de tabla** (22-dic-2026). Se quitó a pedido: la lista ya muestra cierre, monto y organismo en una fila, y la tabla duplicaba controles. Reemplaza lo hecho para L-1, que queda sólo como 25/50 por página.
- **Agenda plegable con cookie.** La preferencia va en una cookie y no en `localStorage` porque el servidor la necesita para no mostrar la agenda y luego plegarla. No identifica a nadie.
- **Fuera de alcance.** No se agregaron alertas por correo, cuentas ni IA (decisiones 6 y 7).

### I. Compra Ágil (22-dic-2026)

- **Selector principal.**
  - "Tipo de compra" es un control segmentado sobre el título de la portada y el primer grupo del panel de filtros, en escritorio y en móvil.
  - Cada opción muestra su conteo con los demás filtros aplicados.
  - El valor viaja en `?mecanismo=compra-agil|todas`; sin parámetro, son licitaciones. Un código `-COTaa` escrito en la búsqueda abre directamente en compras ágiles.
  - "Tipo de licitación" (L1, LE, LP…) se oculta con compras ágiles, porque no aplica.
- **Qué se guarda.**
  - Todos los campos salen de la respuesta observada de la API v2 y de su guía v3.0 (mayo 2026).
  - No se guardan los proveedores que cotizan, porque incluyen personas naturales, ni el RUT de la institución.
  - El código del organismo, la visibilidad del monto y el tipo de licitación quedan `NULL`, porque la v2 no los entrega.
  - Montos de 0 o menos se guardan como `NULL`.
- **Fechas.** La v2 entrega hora de Chile aunque el texto termine en "Z"; se interpreta como `America/Santiago`. Los parámetros de consulta se envían con el mismo formato.
- **Retención propia de 10 días** (`CA_RETENTION_DAYS`). Las compras ágiles son ~2.300 al día y cierran en días, así que con 10 días cubren la ventana pública de 7 sin acumular el volumen de 30 días de las licitaciones.
- **Prioridad del detalle.**
  - El listado no trae productos; el detalle sí, a 1 solicitud por compra.
  - Se piden sólo las abiertas que cierran en más de 30 minutos. Primero van las que no tienen detalle y luego las que cierran más tarde, porque son las que todavía alguien puede cotizar.
  - Una compra ágil cerrada sin productos muestra "Revisa la ficha oficial" en vez de "Sin área asignada".
- **Límite de ráfaga de la v2.** Tras ~18 solicitudes seguidas a 1 por segundo, la API respondió 429; se recuperó en menos de un minuto. Por eso:
  - el ETL deja 8 s entre inicios de solicitudes (`CA_REQUEST_INTERVAL_MS`). Con 3 s, el primer run real recibió 13 respuestas 429 en 250 solicitudes. Con 8 s también hubo 429 en un ensayo corto justo después, así que no es sólo un límite de ráfaga;
  - cada run dura como máximo 25 minutos (`CA_MAX_MINUTES`) y cada solicitud espera hasta 20 s (`CA_REQUEST_TIMEOUT_MS`);
  - ante un 429 espera de 60 a 120 s y reintenta una vez;
  - usa como máximo 250 solicitudes por ejecución (`CA_REQUEST_BUDGET`).
- **Enlace oficial sin verificar.** Las compras ágiles enlazan a `https://buscador.mercadopublico.cl/ficha?code=<código>`. Mercado Público responde 403 a clientes automáticos, así que el formato no se pudo comprobar desde aquí y falta abrir uno en un navegador.

### J. Búsqueda más amplia (22-dic-2026)

- **Motivo.** Al comparar con otro buscador, «pagina web» en compras ágiles no encontraba nada y allá había 22 resultados. Hubo cuatro causas:
  - De 4.135 de las 4.265 compras ágiles sólo teníamos el nombre: el detalle se descarga de a una.
  - La sincronización programada de GitHub corrió dos veces en un día en vez de cada hora.
  - Una compra publicada el 15-dic quedaba fuera de la ventana de 7 días.
  - La búsqueda exigía todas las palabras: «sitio web» no calzaba con «pagina web».

  Esta decisión resuelve sólo la última; las otras quedan pendientes (la regla de 7 días requiere autorización para cambiar AGENTS.md).
- **Sinónimos curados, no automáticos.** Una lista corta en `src/lib/search-query.ts` con equivalencias claras de compras públicas. Términos ambiguos como «curso» (que también es «año en curso») o «llanta» (en Chile es la llanta y no el neumático) quedaron fuera, porque traerían ruido. Se descartó un diccionario de sinónimos de Postgres (`thesaurus`): requiere archivos en el servidor, que Supabase administrado no permite.
- **Lo escrito va primero.** Lo que calza con lo escrito suma 1 a la relevancia. En datos reales, «fumigacion» pasó de 1 a 14 resultados, con la coincidencia exacta arriba y los 13 sinónimos (control de plagas, desratización) debajo.
- **Alguna de las palabras sólo como respaldo.** Exigir todas las palabras sigue siendo lo normal, porque es preciso y predecible. Sólo si nada coincide con todas se muestran las que tienen alguna, con un aviso. Las comillas desactivan sinónimos y respaldo, y la portada lo dice.
- **El feed no se amplía.** Un feed de una búsqueda guardada no debe cambiar de criterio por su cuenta.
- **Estado por tipo de compra.** Licitaciones y compras ágiles se sincronizan aparte. La cabecera y el aviso de datos atrasados muestran el estado del tipo de compra que se está viendo; en «Todas» muestran el más atrasado y lo nombran.

### G. Plataforma Modular (B-10, D-13)

- **Situación.** No se pudo hacer la prueba de humo porque no se dispone de un código Modular conocido. Los 3.027 códigos de Supabase siguen el formato estándar.
- **Cuando haya un código.** Consultarlo en la v1 con `npm run sync -- --days=1` o con el cliente. Si no aparece, registrar la brecha en `/metodologia` y en la portada.
