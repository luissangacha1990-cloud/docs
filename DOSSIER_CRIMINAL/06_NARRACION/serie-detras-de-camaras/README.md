# Locuciones de la serie "Detrás de cámaras"

| Ep | Texto | Audio | Voz | Modelo | Duración | Coste | Fecha |
|---|---|---|---|---|---|---|---|
| 01 | `ep01_locucion.txt` | `ep01_locucion_damian.mp3` | Damián – Deep, Rich & Resonant (`BPwS5yO6aXvwg8auqNwS`), español neutro | ElevenLabs eleven_v4 | 5:45 | 2.715 créditos (~0,54 USD) | 2026-12-21 |
| 02 | `ep02_locucion.txt` | `ep02_locucion_damian.mp3` | Damián – Deep, Rich & Resonant (`BPwS5yO6aXvwg8auqNwS`), español neutro | ElevenLabs eleven_v4 | 5:22 | 2.473 créditos (~0,49 USD) | 2026-12-21 |
| 03 | `ep03_locucion.txt` | `ep03_locucion_damian.mp3` | Damián – Deep, Rich & Resonant (`BPwS5yO6aXvwg8auqNwS`), español neutro | ElevenLabs eleven_v4 | 4:54 | 2.293 créditos (~0,46 USD) | 2026-12-21 |
| 04 | `ep04_locucion.txt` | `ep04_locucion_kokoro_alex.mp3` | Kokoro em_alex (local, gratis), `lang='es-419'` (latino neutro) | kokoro-onnx v1.0 int8 | 4:15 | 0 | 2026-12-23 |

Flujo en ElevenLabs: `t0IoyiLJKn2lxysJXsUr` (generaciones: EP01 `sue3hzyNlYTRuZteHdZc`, EP02 `BNr6MoMPO40luhZiwURc`, EP03 `uauEYqQEnjmjr3BqwcGh`).

**Total gastado en locuciones: 7.481 créditos (~1,49 USD).**

## Dirección de locución (para regrabar o ajustar)
- Tono: narrador documental sobrio, sin dramatizar. Las pruebas generan la tensión, no la voz.
- Pausas: después de "Mientras no se pruebe." y de "Y esa versión no se borró con una carta."
- Las cifras se escriben en letra cuando el modelo puede leerlas mal ("ochenta y ocho").
- El guion está en primera persona: Damián es la voz del canal. Si prefieres que lo cuentes tú en primera persona, sustituye la locución por la tuya.

## Montaje
Los tiempos de los bloques de cada guion están calculados a 150 palabras/min. Las locuciones reales duran algo distinto (EP01 5:45, EP02 5:22, EP03 4:54): ajusta los cortes al audio, no a los tiempos estimados.


## Cambio de voz (23-12-2026)
Norma de la serie: **voz en español latino neutro en todo**.
- Voz definitiva: **Edge TTS `es-US-AlonsoNeural`**, en cuanto se permita `speech.platform.bing.com` en Network access del entorno.
- Mientras tanto (ElevenLabs sin créditos hasta el 11 de enero): **Kokoro ONNX, voz `em_alex`, `lang='es-419'`**. Nunca `lang='es'`, que pronuncia con acento de España (θ). Comprobado: "cinco cerezas" sale como `sˈinko seɾˈesas`.
- El EP04 y los Shorts no suenan como Damián (EP01 a EP03).
- Modelo: `kokoro-v1.0.int8.onnx` + `voices-v1.0.bin` (releases de thewh1teagle/kokoro-onnx).

### Shorts (`shorts/`)
| Short | Texto | Audio | Duración |
|---|---|---|---|
| S01A | `s01a.txt` | `s01a_kokoro_alex.mp3` | 0:43 |
| S01B | `s01b.txt` | `s01b_kokoro_alex.mp3` | 0:22 |
| S02A | `s02a.txt` | `s02a_kokoro_alex.mp3` | 0:30 |
| S02B | `s02b.txt` | `s02b_kokoro_alex.mp3` | 0:43 |
| S03A | `s03a.txt` | `s03a_kokoro_alex.mp3` | 0:31 |
| S03B | `s03b.txt` | `s03b_kokoro_alex.mp3` | 0:20 |
| S04A | `s04a.txt` | `s04a_kokoro_alex.mp3` | 0:31 |
| S04B | `s04b.txt` | `s04b_kokoro_alex.mp3` | 0:33 |

S05A y S05B no se generan hasta tener los `[DATO REAL]` del EP05.
