# Vídeo: 7 hábitos para mejorar tu salud intestinal

Proyecto de [Remotion](https://www.remotion.dev/) que genera un vídeo largo de YouTube (16:9, unos 8 minutos) para el canal NATURAL, con su miniatura.

| Composición | Formato | Salida |
|---|---|---|
| `SaludIntestinal` | 1920×1080, 30 fps | `out/salud_intestinal_16x9.mp4` |
| `Miniatura` | 1280×720 | `out/miniatura.png` |
| `Short-h1` … `Short-h7` | 1080×1920 (9:16), ~1 min | `out/shorts/short_h1.mp4` … |

## Uso

```bash
npm install
npm run studio      # vista previa en el navegador
npm run render      # vídeo
npm run thumbnail   # miniatura
npm run shorts      # los 7 Shorts verticales
```

## Dónde cambiar cosas

- `src/script.ts`: el guion. Cada sección tiene sus frases (lo que se narra) y sus tarjetas (lo que aparece en pantalla y en qué frase).
- `src/Video.tsx`: diseño, subtítulos, barra de capítulos, cierre y miniatura.
- `src/Shorts.tsx`: los Shorts, uno por hábito. Cada uno empieza con un gancho propio (`public/shorts/hook_<id>.mp3`), sigue con el tramo del hábito del vídeo largo (frases indicadas en `RANGE`) y termina con un cierre común (`public/shorts/cta.mp3`).
- `src/Icons.tsx`: iconos SVG de cada hábito.
- `public/vo/`: narración generada con ElevenLabs (voz "Luis", modelo eleven_v4), un clip por sección.
- `scripts/words/`: marcas de tiempo por palabra que devolvió ElevenLabs.
- `npm run timings` recalcula `src/timings.json` (inicio y fin de cada frase) a partir de esas marcas. Si una sección no las tiene, usa las pausas del audio.
- Si cambias una frase del guion, vuelve a generar su clip y ejecuta `npm run timings`.
- `public/`: música de fondo y efectos de sonido, generados con ffmpeg (sin derechos de terceros).

El contenido es informativo y no sustituye el consejo médico; el vídeo incluye una sección sobre cuándo acudir al médico.
