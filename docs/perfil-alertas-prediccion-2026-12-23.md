# Perfil de usuario, avisos y predicción de adjudicación

Propuesta del 23 de diciembre de 2026. La etapa 1 quedó implementada el mismo día (ver el estado en 4.6); las decisiones tomadas están en la sección 6.

Marcas de evidencia: **[V]** verificado en nuestra base o en la página citada; **[S]** sólo visto en el resumen de un buscador; **[B]** el sitio bloqueó la consulta y no se reintentó.

## 1. Resumen

- **Perfil.** La app ya tiene "Seguidas" con etapa y nota, descartes y búsquedas recientes, pero todo vive en el navegador. El perfil lleva eso a una cuenta y suma lo que falta: avisos.
- **Lo que repiten las 17 plataformas revisadas** (Chile, Brasil, Colombia, EE. UU., Reino Unido y UE):
  - frecuencia por aviso: al instante, diaria, semanal o en pausa;
  - seguir un organismo con un clic;
  - "más como esta" con explicación del calce;
  - palabras negativas y descartes que no vuelven;
  - avisos de cambios en lo que se sigue;
  - recordatorio de cierre;
  - resumen matinal sin repetidos.
- **Dónde puede diferenciarse LicitaFoco:**
  - gratis;
  - explica por qué llega cada aviso;
  - trata la Compra Ágil como carril rápido. La mitad de las compras ágiles está abierta 1,1 días o menos [V], así que su aviso debe ser inmediato.
- **Costo.** La cuenta con Google y la bandeja de avisos dentro de la app no cuestan nada. El correo necesita un proveedor externo, y eso hay que decidirlo.
- **Predicción.** Es factible en su versión "¿este proceso terminará adjudicado?". Se apoya en tres cosas:
  - datos abiertos históricos de ChileCompra;
  - una tasa histórica por organismo, explicable;
  - señales que ya se ven en nuestra base, como el segundo llamado de Compra Ágil.

  La versión "¿lo voy a ganar yo?" necesita el RUT del proveedor y su historial, así que corresponde a una etapa posterior.

## 2. Punto de partida (medido el 23-dic-2026)

| Qué | Hoy |
|---|---|
| Seguir | Hasta 100 códigos en `localStorage`, con etapa (Por revisar, Preparando oferta, Oferta enviada) y nota [V] |
| Descartar | Hasta 500 códigos en `localStorage` [V] |
| Búsquedas | Las 5 últimas en `localStorage` y un feed Atom por búsqueda (`/feed.xml`) [V] |
| Calendario | `.ics` de las seguidas [V] |
| Cambios detectados | `tender_events` registra 2.075 cambios de estado, 329 adjudicaciones, 327 extensiones de cierre, 5 cambios de cierre y 39 revocaciones [V] |
| Cuentas | Ninguna: 0 usuarios en Supabase Auth [V] |
| Retención | Las licitaciones se borran 30 días después de publicadas [V] |

Una licitación se adjudica semanas o meses después del cierre. Para avisar "se adjudicó", las seguidas tienen que quedar fuera de la limpieza de 30 días, y su estado se debe seguir consultando hasta que llegue al estado final.

## 3. Cómo lo hacen otras plataformas

### 3.1 Comparación

| Plataforma | Qué se sigue | Cómo decide qué es relevante | Canales y frecuencia | Cambios que avisa | Distintivo |
|---|---|---|---|---|---|
| Mercado Público (oficial) | Rubros (códigos ONU) | Reglas por rubro | Centro de notificaciones en el escritorio del proveedor; correo y RSS por rubro [B] | No documentado | Compra Ágil recomendada, con primer llamado sólo para empresas de menor tamaño |
| LicitaLAB (CL) | Licitaciones y perfil de búsqueda | Rubro, región, monto y palabras clave; "Sugerencias de negocios con IA"; pestaña de descartadas | Correo y app, aviso al instante en el móvil | Cambios de fecha, adjudicación y órdenes de compra | Responsable por negocio; vistas "No leídas" y "Publicadas hoy" |
| Effecti (BR) | Perfil por palabras; licitaciones y organismos favoritos (pagado) | Palabras clave, complementarias y **negativas**; estado, modalidad y tipo de ítem | Gratis: sólo en la app, diario a las 07:00; pagado: correo | Avisos de convocatoria y chat [S] | Configuración obligatoria al inicio; resalta la palabra que calzó |
| ConLicitação (BR) | Perfil de empresa | Filtros del perfil | Boletín por correo hasta 3 veces al día; WhatsApp [B] | Cambios y resultados en el boletín | **Nunca repite** una licitación; envía boletín aunque venga vacío |
| SECOP II (CO, oficial) | Áreas de interés: códigos UNSPSC, geografía y entidad [S] | Reglas | Correo con lo publicado desde el último envío [S] | Mensajes de la entidad sobre procesos seguidos | Destinatarios extra sin cuenta; cada área se apaga sin borrarla |
| SAM.gov (EE. UU., oficial) | Búsquedas guardadas y oportunidades seguidas | Búsqueda con filtros | Correo diario o semanal [S]; en lote, no en tiempo real | Enmiendas, adjuntos y cambios de plazo | Gratis con cuenta |
| GovTribe (EE. UU.) | Búsquedas, "Pursuits" y contratos | Búsqueda semántica, "Similar", botones Interesa / No interesa | Por búsqueda: al instante, diaria o semanal, o apagada | Enmiendas; contratos por vencer | Lo marcado "No interesa" no vuelve |
| HigherGov (EE. UU.) | Búsquedas, organismos, adjudicatarios | Búsqueda guardada | Tiempo real, diario, semanal o mensual | No documentado | Un clic en "Notify" crea un aviso diario |
| GovWin IQ (EE. UU.) | Búsquedas y oportunidades marcadas | Búsqueda y analistas | Tiempo real, diario o semanal; campana con contador | Documentos nuevos, cambio de plazo y de estado | Recomienda combinar diario y tiempo real |
| Stotles (UK) | Palabras, organismos, competidores, avisos | **Puntaje 0-3**; "guarda un aviso y te mostramos similares" con % de calce | Correo diario, semanal o nunca; Slack y Teams | Recordatorios en calendario | Explica el calce: "4 señales calzaron con tu perfil" |
| Tenderwolf (BE) | Perfil, búsquedas, **un organismo**, lista corta | Reglas | Al instante, diario a las 08:00, semanal los lunes | Plazos de la lista corta | Ayuda dentro del producto para reducir ruido |
| Contracts Finder, Find a Tender (UK) y TED (UE) | Búsquedas guardadas | Búsqueda guardada | Correo con frecuencia elegible, incluida "nunca"; RSS por perfil en TED [B] | No documentado | Gratis con cuenta |

No se pudieron verificar Licitaciones Chile (bloqueado por un filtro web), Tussell, licitaciones.info, Siga Pregão ni Licitajá. Wherex es un mercado privado entre empresas, no un servicio de alertas de compras públicas [S].

### 3.2 Lo mejor para copiar, en orden

1. **Frecuencia por aviso** (al instante, diaria, semanal o en pausa), y pausar no borra el aviso. Lo hacen GovTribe, HigherGov, Stotles, Tenderwolf, GovWin, SECOP II y Contracts Finder.
2. **Botón "Seguir organismo"**: un clic crea un aviso permanente. Lo hacen HigherGov, Tenderwolf, Effecti (pagado) y SECOP II.
3. **"Más como esta" desde una seguida, con % de calce**: es exactamente la idea de "similares a lo que sigo". Lo hacen Stotles y GovTribe.
4. **Decir por qué calzó cada resultado.** Stotles muestra las señales y Effecti resalta las palabras.
5. **Palabras negativas y descartes que no vuelven.** Lo hacen Effecti, Stotles, GovTribe y LicitaLAB.
6. **Avisos de cambios en lo seguido:** plazo, enmiendas, estado, adjudicación y orden de compra. Lo hacen LicitaLAB, SAM.gov, GovWin, GovTribe, ConLicitação y SECOP II.
7. **Recordatorio de cierre** para la lista corta. Lo hacen Tenderwolf, Stotles y LicitaLAB.
8. **Resumen matinal a hora fija, sin repetidos.** Lo hacen Effecti a las 07:00, Tenderwolf a las 08:00 y ConLicitação.
9. **Dos capas**: un perfil general (rubros, regiones y montos) más búsquedas específicas. Lo hacen Tenderwolf, SECOP II, LicitaLAB y Mercado Público. El alta tiene que ser corta: Effecti pide sólo palabras, estado y tipo de ítem.
10. **Bandeja de avisos en la app con contador de no leídos.** Lo hacen GovWin, Mercado Público y LicitaLAB.
11. **Canales extra**: RSS junto al correo (TED, Mercado Público), destinatarios sin cuenta (SECOP II) y Slack o Teams (Stotles).

### 3.3 Errores frecuentes que conviene evitar

- **Sólo palabras clave**: se pierden avisos redactados con otras palabras (crítica a SAM.gov). LicitaFoco ya tiene sinónimos; los avisos deben usar el mismo buscador.
- **Avisos en lote que llegan tarde.** Con Compra Ágil eso significa llegar después del cierre.
- **Ruido**: avisos irrelevantes o repetidos y palabras ignoradas son la queja típica en las reseñas [S]. La causa principal son criterios demasiado amplios o estrechos [S], así que el alta debe mostrar cuántas habrían llegado la última semana antes de guardar.
- **Cobertura poco clara**: seguir un proceso no siempre avisa de sus continuaciones (GovTribe lo advierte). Hay que decir qué avisa cada seguimiento.
- **Límites gratuitos muy estrechos** y planes gratis que muestran "0 resultados" como gancho [S].

## 4. Propuesta: perfil y avisos

### 4.1 Qué se puede seguir

| Qué | Cómo se crea | Qué avisa |
|---|---|---|
| Una licitación o compra ágil | El botón "Seguir" de hoy | Cambios: plazo extendido, nuevo cierre, segundo llamado, suspendida, revocada, desierta, adjudicada (con el ganador si es persona jurídica). Recordatorio 48 h y 24 h antes del cierre mientras la etapa no sea "Oferta enviada" |
| Una búsqueda | "Avisarme de nuevas" junto a los resultados, con los mismos filtros de la URL | Nuevas publicaciones que calzan |
| Un organismo | "Seguir organismo" en la ficha | Nuevas publicaciones de ese comprador |
| Similares a lo que sigo | Automático desde las seguidas; se puede apagar | Nuevas parecidas, con el motivo del calce |

### 4.2 Cómo se decide "similar"

Al principio por reglas, sin IA, para que cada aviso se pueda explicar. El perfil de interés se arma con lo que el usuario sigue:

- **Señales positivas:**
  - familias UNSPSC (4 dígitos) de los ítems;
  - términos frecuentes de títulos e ítems, con los mismos lexemas y sinónimos del buscador;
  - organismos;
  - regiones;
  - rango de monto (percentiles 10 a 90).
- **Señales negativas:** términos y organismos que el usuario descarta una y otra vez.
- **Puntaje de 0 a 3**, como Stotles, con su explicación. Por ejemplo: "Calza con 3 de tus seguidas: mismo rubro (desarrollo de software), palabras plataforma y web, misma región".

Hay un límite que viene de la cobertura de detalles. Hoy el 95% de las compras ágiles abiertas no tiene detalle, y por lo tanto no tiene códigos UNSPSC. Para ellas el calce sería sólo por texto. Subir esa cobertura (lo conversado sobre la cuota de la API) mejora directamente estos avisos.

Más adelante, "más como esta" con embeddings en pgvector, que Supabase incluye. Necesita un modelo: uno pequeño ejecutado en GitHub Actions es gratis; una API pagada necesita autorización.

### 4.3 Cuándo y por dónde

**Frecuencia por aviso:**

| Opción | Cuándo llega |
|---|---|
| Al instante | Después de cada sincronización |
| Diaria | A la hora elegida; por defecto 08:00, hora de Chile |
| Semanal | Lunes |
| En pausa | No se envía nada |

- Por defecto, las compras ágiles van **al instante** y las licitaciones **a diario**.
- **El resumen trae, por cada aviso:**
  - las nuevas, con un máximo de 10 y "ver todas";
  - los cambios en lo seguido;
  - los cierres próximos.
- **Nunca repite:** cada aviso es único por usuario, proceso y motivo.
- **Bandeja en la app** con contador de no leídos. Siempre está disponible y no depende del correo.

| Canal | Costo | Nota |
|---|---|---|
| Bandeja en la app | Gratis | La base de todo |
| Correo | Necesita proveedor. Resend gratis: 100 correos al día y 3.000 al mes, sin cobro por exceso [V] | Con un resumen diario alcanza para unas 100 personas activas. El correo incluido en Supabase es sólo para pruebas: unos pocos mensajes por hora y, según guías de terceros, sólo a miembros del equipo del proyecto [V] |
| Push web | Gratis (claves VAPID) | En iPhone sólo funciona si se instala la app en la pantalla de inicio |
| Telegram | Gratis (bot propio) | Bueno para avisos al instante de Compra Ágil |
| RSS y .ics | Ya existen | Se mantienen |
| WhatsApp | Pagado por mensaje | No recomendado |

### 4.4 Cuenta y alta

- **Ingreso con Google** (gratis) y **enlace mágico al correo**, que usa el mismo proveedor de correo. Sólo se guarda el email.
- **Al entrar por primera vez:** "Tienes 12 seguidas y 3 búsquedas en este navegador. ¿Las pasamos a tu cuenta?"
- **Alta en un paso:**
  - "¿Qué vendes?" (palabras);
  - regiones;
  - tipo de compra;
  - antes de guardar, una vista previa: "La semana pasada habrían llegado 23".
- **Sin cuenta todo sigue funcionando** como hoy.

### 4.5 Cómo se construye con el stack actual

- **Tablas nuevas** con RLS (cada persona ve y edita sólo lo suyo, sin escritura anónima):
  - `profiles`: hora y frecuencia;
  - `follows`: por código, sin clave foránea, para sobrevivir a la retención; con etapa y nota;
  - `saved_searches`: filtros validados en el servidor y frecuencia;
  - `followed_buyers`;
  - `dismissals`;
  - `notifications`: única por usuario, código y motivo.
- **Motor de avisos:**
  - un paso nuevo al final de cada sincronización en GitHub Actions;
  - cada búsqueda guardada conserva su consulta de texto ya compilada;
  - sólo se prueban las publicaciones nuevas (unos cientos por hora) contra todas las búsquedas, como un "percolador";
  - es una consulta indexada por corrida, no una búsqueda por usuario;
  - después se envía según la frecuencia de cada aviso.
- **Retención:**
  - la limpieza de 30 días no borra lo que alguien sigue;
  - las seguidas cerradas se re-consultan una vez al día hasta su estado final;
  - con 500 seguidas son unas 500 solicitudes al día, el 5% de la cuota.
- **Puntualidad:**
  - el cron horario de GitHub se salta corridas;
  - para avisos al instante conviene el disparador `pg_cron` → `workflow_dispatch` que quedó pendiente;
  - necesita un token de GitHub.
- **Next.js 16:** antes de escribir la autenticación hay que leer la guía de `node_modules/next/dist/docs`. Esta versión trae cambios en middleware y proxy.

### 4.6 Etapas

| Etapa | Contenido | Costo externo | Estado |
|---|---|---|---|
| 1 | Cuenta con Google y enlace mágico; seguidas, notas, etapas y descartes en la cuenta; importar desde el navegador; bandeja de avisos con cambios de lo seguido y recordatorios de cierre | Ninguno | Implementada el 23-dic-2026 |
| 2 | Búsquedas guardadas con frecuencia; resumen por correo | Resend gratis | Pendiente |
| 3 | Seguir organismo; "similares" con puntaje explicable; push web o Telegram | Ninguno | Pendiente |
| 4 | "Más como esta" con embeddings; perfil desde el RUT y sus adjudicaciones | Según el modelo | Pendiente |

**Etapa 1, cómo quedó (23-dic-2026):**

- **Ingreso.** El enlace mágico se adelantó desde la etapa 2. Google y el envío real del correo esperan la configuración de la sección 8 de [DEPLOYMENT_CHECKLIST.md](DEPLOYMENT_CHECKLIST.md#8-cuentas-y-avisos): el cliente OAuth de Google y el SMTP de Resend con un dominio propio.
- **Qué pasa a la cuenta.** Las seguidas, etapas, notas y descartes. Las búsquedas recientes siguen en el navegador; guardarlas en la cuenta es parte de las búsquedas guardadas de la etapa 2.
- **Avisos.** Hay avisos por cambio de plazo, de monto o de estado de una seguida, y recordatorios de cierre a 48, 24 y 3 h. Llegan a la bandeja `/avisos`, con la campana en el encabezado.
- **Retención.** Las seguidas se conservan más allá de la retención y se revisan una vez al día hasta tener resultado.
- **Detalle técnico** en [MIGRATIONS.md](MIGRATIONS.md#202612230010--cuentas-seguidas-en-la-cuenta-y-avisos) y [ARCHITECTURE.md](../ARCHITECTURE.md). Pruebas en [TEST_RESULTS.md](TEST_RESULTS.md).

## 5. Predicción de adjudicación

### 5.1 Tres preguntas distintas

| Pregunta | Factibilidad | Datos |
|---|---|---|
| A. ¿El organismo terminará adjudicando, o quedará desierta, revocada o cancelada? | **Factible ahora** | Estados finales públicos de licitaciones y compras ágiles |
| B. ¿Cuánta competencia habrá? | Factible como **promedio histórico** | Número de ofertas por proceso (OCDS y API Compra Ágil) |
| C. ¿La ganaré yo? | Más adelante y sólo si el usuario lo activa | RUT del proveedor e historial de sus ofertas |

A y B deben mostrarse **por separado**, no combinadas en un solo puntaje. Una licitación desierta suele ser una licitación con poca competencia. En nuestra base, la mediana de oferentes es 1 en las desiertas y 3 en las adjudicadas [V]. Para quien sí cumple los requisitos, "riesgo de quedar desierta" muchas veces significa "oportunidad con pocos rivales".

### 5.2 Lo que ya muestran nuestros datos

La muestra es chica: licitaciones publicadas entre el 23-nov y el 21-dic, y compras ágiles con cierre entre el 15 y el 23-dic.

| Señal | Resultado [V] |
|---|---|
| Licitaciones resueltas (1.328) | 78% adjudicadas, 20% desiertas, 2% revocadas. Hay 1.346 cerradas que aún no se resuelven, así que el porcentaje está sesgado hacia las que se resuelven rápido |
| Por tipo | Desiertas: L1 27%, LE 19%, LP 31%. Son muestras chicas |
| Oferentes | Desiertas: mediana 1 (75 con dato). Adjudicadas: mediana 3 (183 con dato) |
| Compras ágiles resueltas (1.765) | 82% con proveedor seleccionado, 13% desiertas, 5% canceladas |
| **Segundo llamado de Compra Ágil** | **37% desierta, contra 8% en el primer llamado** (283 y 1.482 procesos). Se conoce al publicar, así que es una señal válida |
| Monto de la compra ágil | No separa: entre 11% y 15% desiertas en todos los tramos |
| Organismos con historial | Sólo 24 tienen 5 o más licitaciones resueltas en la base: hace falta historia |

El conteo de cotizaciones que guardamos hoy para las compras ágiles no sirve como señal. Hay 358 compras resueltas que figuran con 0 cotizaciones, y el 71% de ellas tiene proveedor seleccionado: el conteo quedó desactualizado. Además, el número final de ofertas sólo se conoce después del cierre, así que usarlo para predecir sería hacer trampa con el resultado.

### 5.3 Evidencia externa

- **No se encontró un modelo chileno publicado que prediga licitaciones desiertas.** Lo más cercano son estudios de colusión (PUCP 2011) y de menor competencia a fin de año (U. de Chile).
- **Tasas de referencia:**
  - 3,66 ofertas promedio por licitación en 2021 ([SELA, presentación de ChileCompra](https://sela.org/wp-content/uploads/2024/01/modernizacion-de-las-compras-publicas-en-chile.pdf));
  - 40% de las licitaciones con dos oferentes o menos ([estudio preliminar de la FNE, 2020](https://www.pauta.cl/economia/compras-publicas-estudio-fne-riesgos-competencia-mayores-costos));
  - en la UE, 28% de procesos con un solo oferente en 2024 [S].
  - No hay una tasa nacional publicada de desiertas, ni de compras ágiles con 0 o 1 cotización: hay que calcularlas.
- **Predecir no es fácil.** El mejor estudio cuantificado ([Acikalin et al., 333.832 avisos de TED](https://www.cambridge.org/core/product/95529837BE2FE86A476118782C8B4BD9/core-reader)) predice "una sola oferta" con precisión 0,61 y exhaustividad 0,34. El texto del aviso ayuda más que los campos estructurados.
- **Señales con respaldo en la literatura:**
  - plazo y alcance de la publicación: más difusión trae más oferentes ([Coviello y Mariniello](https://www.csef.it/WP/wp189.pdf));
  - plazos cortos y procedimientos no abiertos ([OCDE, Hungría](https://www.oecd.org/en/publications/improving-competitive-practices-in-hungary-s-public-procurement_5d1c1ec1-en/full-report/component-10.html));
  - fin de año;
  - historial del organismo;
  - rubro;
  - texto del aviso.
- **Productos comerciales:**
  - [Effecti](https://effecti.com.br/prever-resultados-licitacoes/) calcula ganadas sobre participaciones, ajustado por competencia;
  - GovWin IQ ofrece un "Smart Fit Score", que mide calce y no probabilidad de ganar [S];
  - LicitaLAB sugiere precios a partir de adjudicaciones pasadas.

  Ninguno publica una validación independiente.

### 5.4 Datos necesarios

- **Licitaciones:** [OCDS de ChileCompra en el registro de Open Contracting](https://data.open-contracting.org/en/publication/144).
  - Enero 2022 a noviembre 2026, licencia CC0.
  - Archivos JSONL o CSV por año, de unos 300 a 480 MB comprimidos cada uno.
  - Incluye oferentes y adjudicaciones.
  - Hay un conjunto anterior, de 2018 a 2022, que ya no se actualiza.
- **Compra Ágil:** no está en OCDS. La API v2 entrega el estado, el llamado (1 o 2), las cotizaciones recibidas y los proveedores que cotizaron. Datos Abiertos tendría una sección de Compra Ágil desde agosto de 2025 [S]; su formato no se pudo verificar.
- **Qué se guarda:** sólo agregados (organismo × tipo × rubro), no los archivos crudos. Caben en el plan gratuito de Supabase y no incluyen datos personales.
- **Sin trampas con el resultado:** sólo se usan datos conocidos al publicar. Para validar, se entrena con un período y se prueba con uno posterior.

### 5.5 Propuesta

**v1, "Historial del organismo".** Sin aprendizaje automático: transparente y verificable.

- **Cálculo:**
  - un trabajo mensual en GitHub Actions procesa el OCDS;
  - por organismo y tipo calcula: procesos resueltos, % adjudicados, mediana de ofertas y días típicos hasta adjudicar;
  - la tasa se suaviza hacia la de su segmento: (adjudicadas + k × tasa del segmento) / (N + k).
- **En la ficha, dos líneas:**
  - "Este organismo adjudicó 41 de 50 licitaciones LE entre 2023 y 2026."
  - "Ofertas típicas: 3."
- **En Compra Ágil se suma la señal del segundo llamado.**
- **Con poco historial** se muestra "No informado", como exige AGENTS.md para lo desconocido.
- **Antes de mostrarlo** hay que validarlo con un período posterior (Brier, calibración y AUC contra la tasa base) y publicar el método en `/metodologia`.

**v2, modelo entrenado.** Regresión logística o LightGBM, entrenado fuera de línea en GitHub Actions. Se agregan plazo de publicación, mes, monto, número de ítems, rubro, segundo llamado o re-publicación y texto. Sólo se usa si supera claramente a v1; la literatura anticipa una mejora modesta.

**v3, "¿la puedo ganar?".** Opcional, con el RUT de una persona jurídica.

### 5.6 Riesgos y cómo mostrarlo

- **No decir "probabilidad de adjudicación" ni "probabilidad de que ganes".** Mostrarlo como historial: "X de N adjudicadas".
- **Profecía autocumplida.** Rotular un proceso como "baja posibilidad" aleja oferentes, y eso aumenta la chance de que quede desierto. Además puede estigmatizar a un organismo.
- **Etiquetas ambiguas:**
  - hay licitaciones que quedan "Cerrada" indefinidamente, así que hace falta un corte; por ejemplo, 90 días sin resolución;
  - hay adjudicaciones parciales por ítem;
  - el estado `oc_emitida` de Compra Ágil no se usa en la práctica.
- **Datos personales.** El RUT de un proveedor persona natural es dato personal. Choca con la regla de AGENTS.md y con la Ley 21.719 de protección de datos (vigencia anunciada para diciembre de 2026; por confirmar).

## 6. Decisiones (23-dic-2026)

1. **Ingreso.** Google y enlace mágico. Están implementados; Google se activa al crear el cliente OAuth.
2. **Correo.** Resend en su plan gratis (100 correos al día, 3.000 al mes). Requiere verificar un dominio propio.
3. **Por dónde empezar.** Por la etapa 1, que ya está implementada.
4. **Predicción y retención.** Se autoriza conservar datos más allá de los 30 días: los agregados por organismo para la predicción y las licitaciones seguidas. Lo segundo ya está implementado; lo primero es la v1 de la sección 5.5.
5. **ROADMAP.** Actualizado: las cuentas salieron de "sujeto a decisión".

## 7. Fuentes

**Plataformas (sección 3):**
- [ChileCompra, escritorio del proveedor](https://www.chilecompra.gob.cl/2024/09/conoce-el-nuevo-escritorio-para-proveedores-en-www-mercadopublico-cl/)
- [ChileCompra, rubros y Compra Ágil](https://www.chilecompra.gob.cl/2020/04/compra-agil-atencion-proveedor-actualiza-tus-rubros-en-mercado-publico-para-recibir-mas-oportunidades-de-negocio/)
- [LicitaLAB](https://www.licitalab.cl/)
- [Effecti, app gratuita](https://effecti.com.br/central-de-ajuda/aplicativo-freemium-licitacao-gratis)
- [ConLicitação, boletines](https://conlicitacao.com.br/ferramentas/boletins-diarios/)
- [SECOP II, suscripción a notificaciones](https://operaciones.colombiacompra.gov.co/secop-ii/3247/23694/Suscripci%C3%B3n%20a%20notificaciones)
- [SAM.gov](https://sam.gov/content/opportunities)
- [GovTribe, búsquedas guardadas](https://govtribe.com/docs/govtribe-user-guide/capture/saved-searches)
- [GovTribe, recomendaciones](https://blog.govtribe.com/find-contract-opportunities-with-saved-searches-and-recommendations)
- [HigherGov, alertas](https://docs.highergov.com/highergov-basics/saved-searches-and-alerts)
- [GovWin IQ, notificaciones](https://www.deltek.com/resources/articles/govwin-real-time-notifications/)
- [Stotles, seguimiento](https://www.stotles.com/platform/track-tenders)
- [Stotles AI](https://stotles.com/stotles-ai)
- [Tenderwolf, alertas por correo](https://www.tenderwolf.com/en/help-center/setting-up-email-alerts)
- [Crítica a las alertas de SAM.gov (escrita por un competidor)](https://visualping.io/blog/sam-gov-alerts)

**Correo:**
- [Supabase, SMTP propio](https://supabase.com/docs/guides/auth/auth-smtp)
- [Supabase, límites de Auth](https://supabase.com/docs/guides/auth/rate-limits)
- [Supabase, cambios al proveedor de correo por defecto](https://github.com/orgs/supabase/discussions/29370)
- [Resend, precios](https://resend.com/pricing)
- [Resend, cuotas de cuenta](https://resend.com/docs/knowledge-base/account-quotas-and-limits)

**Predicción (sección 5):**
- [API de ChileCompra](https://www.chilecompra.gob.cl/api/)
- [Documentación de licitaciones (PDF)](https://www.chilecompra.gob.cl/wp-content/uploads/2026/03/Documentacion-API-Mercado-Publico-Licitaciones.pdf)
- [Guía de la API de Compra Ágil v2 (PDF)](https://www.chilecompra.gob.cl/wp-content/uploads/2026/05/Documentacion_API_Compra_Agil-2-1.pdf)
- [OCDS de ChileCompra, 2022 a 2026](https://data.open-contracting.org/en/publication/144)
- [OCDS de ChileCompra, 2018 a 2022](https://data.open-contracting.org/en/publication/10)
- Las demás fuentes están enlazadas en el texto.
