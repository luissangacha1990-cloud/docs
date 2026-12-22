# NATURAL: contexto del canal

Documento para retomar el trabajo del canal NATURAL en cualquier herramienta o sesión de Claude. Pégalo al empezar o indica a Claude que lea este archivo.

## El canal
- **Nombre:** NATURAL. Canal de YouTube en español sobre salud y medicina natural.
- **Enfoque:** hábitos y remedios naturales con respaldo científico, explicados de forma sencilla. Siempre con un aviso de que el contenido es informativo y no sustituye la consulta médica.
- **Idioma de trabajo:** español.
- **Llamada a la acción habitual:** "Suscríbete a NATURAL y comparte este vídeo con alguien que necesite esta información". En los Shorts: "Sígueme en NATURAL".

## Identidad visual
- Fondo oscuro (#15120F) con un degradado del color propio de cada tema.
- Tipografía Montserrat (pesos 700–900).
- Texto crema (#FFF8EC); destacados en amarillo (#FFB020 / #FFC83D) y verde (#4CB86B).
- Logo de texto "NATURAL." con el punto en color.
- Tarjetas crema con icono circular: ✓ verde (bien), + azul (consejo), ! rojo (aviso), ★ ámbar (dato).
- Iconos SVG planos dibujados a mano (intestino, plato, fibra, verduras, agua, caminar, luna, alerta).
- Subtítulos grandes. En los Shorts se resalta en amarillo la palabra que se está diciendo.

## Voz y audio
- **Narración:** ElevenLabs, voz "Luis" (voice_id `WEXRePkZGpmcFLvCOaB1`), modelo `eleven_v4`.
- **Música:** pista propia generada con ffmpeg, a volumen 0.1. Efectos "pop" (tarjetas) y "whoosh" (cambios de sección).
- **Volumen final:** normalizado a -14 LUFS.

## Producción
- Los vídeos se hacen con Remotion (React).
- Formatos: 16:9 (1920×1080) para vídeos largos, 9:16 (1080×1920) para Shorts y miniatura 1280×720.
- Repositorio: `luissangacha1990-cloud/docs`, carpeta `videos/`.

## Vídeos hechos
| Proyecto | Carpeta | Formatos |
|---|---|---|
| 4 hierbas con respaldo científico (jengibre, cúrcuma, manzanilla, menta) | `videos/hierbas-medicinales/` | Short 9:16 y 16:9, 73 s |
| ¿Cómo mejorar tu salud intestinal? 7 hábitos que pueden ayudar a tu digestión | `videos/salud-intestinal/` | Largo 16:9 (7:54) + miniatura "CUIDA TU INTESTINO" |
| 7 Shorts, uno por hábito (microbiota, comer con calma, fibra, plantas, agua, movimiento, sueño) | `videos/salud-intestinal/` (`src/Shorts.tsx`) | 9:16, 57–69 s |

## Fórmula de los vídeos
- **Vídeo largo:**
  1. Gancho con preguntas sobre síntomas.
  2. Promesa ("7 hábitos…") y aviso médico.
  3. Un bloque por hábito: título, explicación y tarjetas con datos.
  4. "Cuándo ir al médico".
  5. Resumen con lista y llamada a la acción.
- **Short:**
  1. Gancho propio en los primeros 5 s, con una frase grande en pantalla.
  2. Explicación de un solo hábito con tarjetas.
  3. Cierre con la lista de la serie y "Sígueme en NATURAL".

## Ideas para próximos vídeos
Sueño y descanso, estrés y digestión, plantas para dormir, alimentos antiinflamatorios.
