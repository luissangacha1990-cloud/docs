# Montaje de la serie "Detrás de cámaras" (27-12-2026)

| Vídeo | Formato | Duración |
|---|---|---|
| `ep01_montaje.mp4` | 1920×1080, 24 fps | 6:34 |
| `ep02_montaje.mp4` | 1920×1080, 24 fps | 6:02 |
| `ep03_montaje.mp4` | 1920×1080, 24 fps | 5:37 |
| `ep04_montaje.mp4` | 1920×1080, 24 fps | 5:31 |
| `shorts/s01a…s04b_montaje.mp4` | 1080×1920, con subtítulos quemados | 0:29–0:57 |

- Voz: Edge TTS `es-US-AlonsoNeural`. Bajo la voz, un fondo sonoro grave sintetizado (ruido marrón filtrado + tono de 55 Hz), sin licencias.
- Subtítulos para subir a YouTube: `subtitulos/*.srt` (con ¿ ¡ corregidos).
- Cada bloque del guion empieza en el segundo real del audio (`fuente_montaje/blocks.json`) y sus planos siguen la acotación 🎬.
- Planos: gráficos animados con la paleta del canal (sellos, carpetas, tarjetas, prompts, tablas, documentos de ejemplo), citas oficiales con su fuente, una captura real del Centro de ayuda de YouTube (aviso del 15-07-2025) e ilustraciones vectoriales con el rótulo "RECREACIÓN".
- Todo lo ficticio va rotulado en pantalla: "texto de ejemplo", "nombre ficticio", "documento de ejemplo", "ilustración, no es la interfaz real", "periódico recreado".

## Cambios respecto a la acotación del guion
- Grabaciones de pantalla de YouTube Studio, CENDOJ y Wayback Machine → sustituidas por gráficos de ejemplo rotulados. Para grabarlas de verdad hace falta tu cuenta.
- "Manos pasando páginas" → páginas animadas.
- Grito cortado en seco (EP01) → no incluido: no hay efectos de sonido.

## Planos pendientes (marcados en el vídeo como "PLANO PENDIENTE")
Solo en el EP04 y el Short S04B: resultados de los prompts v1, v2 y v3 y el clip imagen → vídeo. Necesitan generación con IA de pago (prompts listos en `04_IMAGENES_IA/serie-detras-de-camaras/ep04_prompts.md`). Cuando estén, se sustituyen en `fuente_montaje/spec.js` (escena `image`) y se vuelve a renderizar.

## Volver a renderizar
`node fuente_montaje/render.js ep 1` o `node fuente_montaje/render.js short s01a` (Playwright + ffmpeg; las rutas del scratchpad se ajustan arriba del script).
