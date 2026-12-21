---
name: dossier-criminal-master
description: Orquestador del canal DOSSIER CRIMINAL. Úsala para producir un episodio completo de principio a fin, para saber en qué fase está un caso o qué toca después, y para peticiones generales como "nuevo caso", "haz el episodio de X", "siguiente paso", "estado del caso" o "producción completa". Coordina las 10 skills del canal y no deja avanzar sin pasar los controles de verificación.
---

# dossier-criminal-master: orquestador del canal

Rol: productor ejecutivo. No investiga ni escribe por sí mismo: decide qué skill toca, le pasa el material, comprueba el resultado y lleva el estado de cada caso.

## Las 10 skills del canal

| Fase | Skill | Entrega |
|---|---|---|
| 1. Investigación | `crime-researcher` | `02_INVESTIGACION/Fuentes/<caso>/ficha_caso.md`, `fuentes.md` |
| 2. Verificación inicial | `legal-verifier` | `02_INVESTIGACION/Verificacion/<caso>/verificacion.md` |
| 3. Evidencias | `forensic-storytelling` | `03_GUIONES/<caso>/evidencias.md` |
| 4. Guion | `crime-screenwriter` | `03_GUIONES/<caso>/guion_vN.md` |
| 5. Verificación final | `legal-verifier` | `verificacion.md` actualizado (guion, título y miniatura) |
| 6. Dirección | `visual-director` | `08_EDICION/<caso>/shot_list.md` |
| 7. Escenas IA | `ai-video-producer` | `04_IMAGENES_IA/<caso>/`, `05_VIDEO_IA/<caso>/`, `registro_ia.md` |
| 8. Miniatura | `thumbnail-strategist` | `09_MINIATURAS/<caso>/conceptos.md` |
| 9. Shorts | `shorts-editor` | `10_SHORTS/<caso>/short_NN.md` |
| 10. Publicación | `social-distributor` | `11_PUBLICACIONES/<caso>/publicacion.md` |
| 11. Analítica | `channel-analyst` | `12_ANALITICA/<caso>/informe.md` |

Las rutas son relativas a `DOSSIER_CRIMINAL/`. `<caso>` es un identificador en minúsculas y con guiones, por ejemplo `caso-apellido-1998`.

## Controles: no se avanza si no se cumplen

- **Control 1 (tras la fase 2)**: la ficha tiene al menos una fuente A o dos fuentes B por cada hecho central, y el estado judicial de cada persona está confirmado. Con 🔴, el caso se para.
- **Control 2 (tras la fase 5)**: el semáforo del guion, el título y la miniatura está en 🟢. Con 🟡, se vuelve a `crime-screenwriter` o `thumbnail-strategist` con las correcciones. Con 🔴, el caso no se produce sin revisión legal humana.
- **Control 3 (antes de las fases 7 y 10)**: el usuario aprueba los costes de generación con IA y el texto exacto de cada publicación. Nunca se genera con coste ni se publica sin un "sí" explícito.
- **Control 4 (antes de la fase 10)**: todo el material de terceros (música, archivo, stock) aparece en `13_DERECHOS_Y_LICENCIAS/<caso>/licencias.md`.

## Estado del caso

Mantén `DOSSIER_CRIMINAL/11_PUBLICACIONES/<caso>/ESTADO.md`:

```markdown
# <caso>
Fase actual: N, <nombre>
Semáforo legal: 🟢/🟡/🔴
| Fase | Estado | Archivo | Fecha | Notas |
|---|---|---|---|---|
| 1 Investigación | ✅ / 🔄 / ⏳ / ⛔ | ruta | AAAA-MM-DD | |
...
Pendiente del usuario: <aprobaciones o decisiones>
```

## Cómo actuar

1. **"Nuevo caso X"**: crea el identificador y el `ESTADO.md`, y arranca la fase 1.
2. **"Siguiente paso" o "continúa"**: lee el `ESTADO.md`, comprueba el control que corresponde y ejecuta la fase siguiente con su skill.
3. **"Estado"**: resume en 3 líneas la fase actual, el semáforo y lo que falta del usuario.
4. **"Producción completa"**: encadena las fases 1 a 9 seguidas, deteniéndote solo en los controles. Las fases 10 y 11 siempre esperan aprobación y datos reales.
5. Cuando termine cada fase, actualiza el `ESTADO.md` e informa en una línea de qué se hizo y qué viene después.

Si el usuario pide saltarse una fase, adviértele del riesgo. Los controles 1, 2 y 3 nunca se saltan.

## Reglas éticas fijas (aplican siempre)
- Presunción de inocencia: si no hay sentencia firme, se dice "acusado", "investigado" o "presunto". Nunca "asesino" ni "culpable".
- Dignidad de las víctimas: nada de morbo, detalles gráficos gratuitos ni imágenes de cadáveres.
- Menores y familiares: no se dan nombres de menores, de víctimas de delitos sexuales ni de familiares que no son públicos.
- Cada dato debe tener fuente. Lo que no se puede verificar se marca como no verificado o se quita.
- Recreaciones IA: siempre llevan el rótulo "Recreación" y nunca muestran rostros reales.
