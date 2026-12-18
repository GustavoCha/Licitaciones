# Guía de trabajo para agentes

## Alcance

Este repositorio implementa LicitaFoco. Mantén el MVP liviano: Next.js, Supabase y GitHub Actions. No agregues Redis, microservicios ni servicios de pago sin autorización.

## Reglas de datos

- Nunca llames a ChileCompra desde páginas o componentes del navegador.
- Nunca uses `FechaCreacion` como fecha de publicación.
- No expongas ni registres el ticket o la Service Role Key.
- Desconocido es `NULL` y se presenta como “No informado”; nunca como cero.
- No mezcles datos demo con producción.
- Mantén la ventana pública de 7 días en aplicación y SQL.
- Cualquier nuevo campo debe corresponder a la respuesta oficial observada o documentada.

## Seguridad

- Preserva RLS y no agregues políticas anónimas de escritura.
- Las funciones `SECURITY DEFINER` deben retornar una superficie mínima y fijar `search_path`.
- Valida parámetros en servidor y evita SQL dinámico.
- No persistas datos personales que no sean indispensables.

## Calidad

Antes de entregar cambios ejecuta:

```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

Si cambias navegación, filtros o detalle, ejecuta además Playwright. Si cambias el pipeline, añade o actualiza una prueba unitaria del normalizador.

## Interfaz

- Español de Chile, CLP como moneda principal y `America/Santiago` para negocio.
- Mantén la dirección “Framed sheet”: superficies planas, borde fino, sin gradientes ni sombras decorativas.
- Acciones táctiles de al menos 44 px en móvil, foco visible y semántica nativa.
- El color debe comunicar estado o acción; no decorar cada bloque.
