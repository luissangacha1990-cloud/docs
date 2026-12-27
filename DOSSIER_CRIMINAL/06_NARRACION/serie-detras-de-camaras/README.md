# Locuciones de la serie "Detrás de cámaras"

| Ep | Texto | Audio | Voz | Modelo | Duración | Coste | Fecha |
|---|---|---|---|---|---|---|---|
| 01 | `ep01_locucion.txt` | `ep01_locucion_damian.mp3` | Damián – Deep, Rich & Resonant (`BPwS5yO6aXvwg8auqNwS`), español neutro | ElevenLabs eleven_v4 | 5:45 | 2.715 créditos (~0,54 USD) | 2026-12-21 |
| 02 | `ep02_locucion.txt` | `ep02_locucion_damian.mp3` | Damián – Deep, Rich & Resonant (`BPwS5yO6aXvwg8auqNwS`), español neutro | ElevenLabs eleven_v4 | 5:22 | 2.473 créditos (~0,49 USD) | 2026-12-21 |
| 03 | `ep03_locucion.txt` | `ep03_locucion_damian.mp3` | Damián – Deep, Rich & Resonant (`BPwS5yO6aXvwg8auqNwS`), español neutro | ElevenLabs eleven_v4 | 4:54 | 2.293 créditos (~0,46 USD) | 2026-12-21 |
| 04 | `ep04_locucion.txt` | `ep04_locucion_edge_alonso.mp3` | Edge TTS es-US-AlonsoNeural | edge-tts | 5:31 | 0 | 2026-12-27 |

Flujo en ElevenLabs: `t0IoyiLJKn2lxysJXsUr` (generaciones: EP01 `sue3hzyNlYTRuZteHdZc`, EP02 `BNr6MoMPO40luhZiwURc`, EP03 `uauEYqQEnjmjr3BqwcGh`).

**Total gastado en locuciones: 7.481 créditos (~1,49 USD).**

## Dirección de locución (para regrabar o ajustar)
- Tono: narrador documental sobrio, sin dramatizar. Las pruebas generan la tensión, no la voz.
- Pausas: después de "Mientras no se pruebe." y de "Y esa versión no se borró con una carta."
- Las cifras se escriben en letra cuando el modelo puede leerlas mal ("ochenta y ocho").
- El guion está en primera persona: Damián es la voz del canal. Si prefieres que lo cuentes tú en primera persona, sustituye la locución por la tuya.

## Montaje
Los tiempos de los bloques de cada guion están calculados a 150 palabras/min. Las locuciones reales duran algo distinto (EP01 5:45, EP02 5:22, EP03 4:54): ajusta los cortes al audio, no a los tiempos estimados.


## Voz de la serie (27-12-2026)
Norma: **español latino neutro en todo**. Voz principal: **Edge TTS `es-US-AlonsoNeural`** (gratis). Generado el 27-12-2026 con el paquete `edge-tts` a través del proxy (`--proxy "$HTTPS_PROXY"`, `SSL_CERT_FILE=/root/.ccr/ca-bundle.crt`).

| Pieza | Texto | Audio Alonso | Duración |
|---|---|---|---|
| EP01 | `ep01_locucion.txt` | `ep01_locucion_edge_alonso.mp3` | 6:34 |
| EP02 | `ep02_locucion.txt` | `ep02_locucion_edge_alonso.mp3` | 6:02 |
| EP03 | `ep03_locucion.txt` | `ep03_locucion_edge_alonso.mp3` | 5:37 |
| EP04 | `ep04_locucion.txt` | `ep04_locucion_edge_alonso.mp3` | 5:31 |
| S01A | `shorts/s01a.txt` | `shorts/s01a_edge_alonso.mp3` | 0:57 |
| S01B | `shorts/s01b.txt` | `shorts/s01b_edge_alonso.mp3` | 0:30 |
| S02A | `shorts/s02a.txt` | `shorts/s02a_edge_alonso.mp3` | 0:38 |
| S02B | `shorts/s02b.txt` | `shorts/s02b_edge_alonso.mp3` | 0:54 |
| S03A | `shorts/s03a.txt` | `shorts/s03a_edge_alonso.mp3` | 0:42 |
| S03B | `shorts/s03b.txt` | `shorts/s03b_edge_alonso.mp3` | 0:29 |
| S04A | `shorts/s04a.txt` | `shorts/s04a_edge_alonso.mp3` | 0:39 |
| S04B | `shorts/s04b.txt` | `shorts/s04b_edge_alonso.mp3` | 0:44 |

- Las locuciones de Damián (EP01 a EP03) se conservan como alternativa. Para que la serie suene a una sola voz, usa Alonso en los cuatro episodios.
- S01A dura 0:57: queda poco margen bajo el límite de 60 s de los Shorts.
- Las versiones provisionales con Kokoro se eliminaron (siguen en el historial de git). Kokoro solo como respaldo sin conexión: voz `em_alex`, siempre `lang='es-419'`, nunca `lang='es'`.
- S05A y S05B se generan cuando estén los `[DATO REAL]` del EP05.
