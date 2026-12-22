# EP04: prompts listos para generar

Estado: **pendiente de generar**. El 22-12-2026 ElevenLabs rechazó las generaciones por falta de créditos.
Coste estimado (ElevenLabs, gpt-image-2.5-sunburst, 16:9): ~190 créditos por imagen a precio completo (la mitad con el descuento MCP mientras dure).

Reglas: 1 toma por prompt. Revisar cada resultado antes de usarlo: si aparece un rostro, sangre o texto legible, se pixela o se descarta, y se anota.

| # | Uso en EP04 | Herramienta sugerida | Prompt exacto |
|---|---|---|---|
| V1 | [01:36] resultado del prompt vago | gpt-image-2.5-sunburst, 16:9 | `cabina telefónica de noche en una carretera, estilo crimen` |
| V2 | [02:08] resultado con estructura | gpt-image-2.5-sunburst, 16:9 | `Plano general de una cabina telefónica en el arcén de una carretera secundaria, España rural, 1998. La puerta de la cabina está entreabierta. Luz de una única farola amarilla, niebla baja. Paleta: negro carbón, rojo carmesí y plata. Estilo cinematográfico documental, grano de película. Cámara: acercamiento lento.` |
| V3 | [02:29] resultado con límites | gpt-image-2.5-sunburst, 16:9 | Prompt V2 + `Sin personas visibles, sin texto, sin rostros reconocibles.` |
| CLIP | [03:21] imagen → vídeo, 5 s | Kling (imagen a vídeo) u otra, con V3 como primer fotograma | `Acercamiento muy lento hacia la cabina. La niebla se desplaza despacio. La farola parpadea una vez. Sin personas, sin texto, sin rostros.` |

Importante para el guion: la narración ya no afirma qué salió en cada versión. Si la V1 o la V2 reales no muestran clichés o figuras, se usa la frase alternativa anotada en el guion.

Tras generar, añadir cada pieza a `registro_ia.md` (prompt, herramienta, fecha, plano, incidencias).
