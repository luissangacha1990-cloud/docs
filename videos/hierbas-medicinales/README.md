# Vídeo: 4 hierbas con respaldo científico

Proyecto de [Remotion](https://www.remotion.dev/) que genera el mismo vídeo (62 s) en dos formatos:

| Composición | Formato | Uso |
|---|---|---|
| `HierbasShort` | 1080×1920 (9:16) | YouTube Shorts, Reels, TikTok |
| `HierbasHorizontal` | 1920×1080 (16:9) | YouTube |

## Uso

```bash
npm install
npm run studio      # vista previa y edición en el navegador
npm run render      # genera los dos MP4 en out/
```

## Dónde cambiar cosas

- `src/Video.tsx`: textos, colores y tiempos. Los tiempos de cada escena están en `SCENES` y los de las tarjetas en `herbItems`.
- `src/Illustrations.tsx`: ilustraciones SVG del jengibre, la cúrcuma, la manzanilla y la menta.
- `public/`: música de fondo y efectos de sonido, generados con ffmpeg (sin derechos de terceros).

El contenido es informativo y no sustituye el consejo médico; el aviso aparece en pantalla durante todo el vídeo.
