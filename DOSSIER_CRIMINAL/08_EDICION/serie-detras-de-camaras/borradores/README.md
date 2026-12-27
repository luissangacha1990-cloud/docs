# Borradores de la serie "Detrás de cámaras"

**No publicar.** Son animáticas para revisar ritmo y texto: la locución de Edge TTS (es-US-AlonsoNeural) con subtítulos sincronizados sobre el fondo de la marca. Llevan la marca "BORRADOR · NO PUBLICAR".

Faltan los planos de cada guion (🎬): recreaciones, rótulos, documentos y cortes. Un vídeo publicado así, con fondo fijo y voz sintética, encajaría en el "contenido genérico o repetitivo" que explica el EP01.

- 16:9 (1280×720): `ep01_borrador.mp4` a `ep04_borrador.mp4`
- 9:16 (720×1280): `s01a_borrador.mp4` a `s04b_borrador.mp4`

Se generan con el script `build.py` del scratchpad de la sesión (Pillow + ffmpeg + libass). Los subtítulos salen del `--write-subtitles` de edge-tts.
