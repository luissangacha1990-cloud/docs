# 14_CLAUDE_SKILLS

Skills de Claude para el flujo de producción de DOSSIER CRIMINAL.

| Skill | Función |
|---|---|
| [`dossier-criminal-master`](dossier-criminal-master/SKILL.md) | Orquestador: coordina las 10 skills, controla las verificaciones y lleva el estado de cada caso |
| [`crime-researcher`](crime-researcher/SKILL.md) | Investigación documental de casos criminales para DOSSIER CRIMINAL |
| [`legal-verifier`](legal-verifier/SKILL.md) | Verificación judicial y control de riesgo legal para DOSSIER CRIMINAL |
| [`crime-screenwriter`](crime-screenwriter/SKILL.md) | Guiones cinematográficos de true crime para DOSSIER CRIMINAL |
| [`forensic-storytelling`](forensic-storytelling/SKILL.md) | Narrativa de evidencias forenses para DOSSIER CRIMINAL |
| [`visual-director`](visual-director/SKILL.md) | Dirección audiovisual de DOSSIER CRIMINAL |
| [`ai-video-producer`](ai-video-producer/SKILL.md) | Generación de escenas con IA para DOSSIER CRIMINAL |
| [`thumbnail-strategist`](thumbnail-strategist/SKILL.md) | Miniaturas y CTR para DOSSIER CRIMINAL |
| [`shorts-editor`](shorts-editor/SKILL.md) | Vídeos verticales para DOSSIER CRIMINAL |
| [`social-distributor`](social-distributor/SKILL.md) | Distribución en redes para DOSSIER CRIMINAL |
| [`channel-analyst`](channel-analyst/SKILL.md) | Estadísticas y crecimiento de DOSSIER CRIMINAL |

## Orden de uso

```
crime-researcher → legal-verifier → forensic-storytelling → crime-screenwriter → legal-verifier
      → visual-director → ai-video-producer → thumbnail-strategist → shorts-editor
      → social-distributor → channel-analyst
```

legal-verifier interviene dos veces: con la investigación y con el guion final (incluidos título y miniatura).

## Cómo activarlas en Claude Code

Copia las carpetas a `.claude/skills/` (en este proyecto) o a `~/.claude/skills/` (en todos tus proyectos):

```bash
mkdir -p ~/.claude/skills && cp -r DOSSIER_CRIMINAL/14_CLAUDE_SKILLS/*/ ~/.claude/skills/
```
