# Hoja de ruta

## ✅ Fase 1 — Fundamentos (completada, v0.1)

- Monorepo (pnpm) con `apps/web`, `packages/core`, `supabase`, `tests`.
- Esquema completo de base de datos (21 tablas) con RLS, FK compuestas, auditoría y reglas de negocio.
- Supabase Auth: login, registro público desactivado, script para crear al propietario.
- Onboarding: organización + 6 marcas (3 definidas, 3 configurables).
- Dashboard con indicadores reales y actividad reciente.
- Gestión de marcas: crear, editar, archivar; identidad visual y perfil editorial para la IA.
- Configuración: zona horaria (America/Guayaquil por defecto), nivel de autonomía (asistido por defecto),
  interruptor de emergencia.
- Diseño oscuro responsive (escritorio y móvil) con la paleta oficial.
- Pruebas: 19 unitarias, 27 de base de datos, 22 de interfaz (escritorio + móvil).
- Documentación en español.

**Limitaciones conocidas de la Fase 1**
- Las pantallas autenticadas se verificaron visualmente contra un backend simulado; las reglas de datos se
  verificaron contra PostgreSQL real. Falta una prueba de extremo a extremo contra un proyecto Supabase real
  (se hará al conectar tu proyecto).
- El `Dockerfile` no se ha construido todavía (no había Docker en el entorno de desarrollo).
- Sin gestión de miembros en la interfaz (sólo propietario).
- Recuperación de contraseña por email: pendiente (de momento se gestiona desde el panel de Supabase).

## ✅ Fase 2 — Biblioteca multimedia y Video Studio (completada, v0.2)

- Bucket privado `media` en Supabase Storage con lista blanca de tipos MIME; rutas `<org>/<marca>/<archivo>/…`
  y políticas que impiden subir a rutas no registradas o de otra organización.
- Subida directa del navegador a Storage con URL firmada y barra de progreso; validación en tres capas:
  extensión + tamaño (navegador y servidor) → firma binaria real (servidor) → análisis con FFprobe (worker).
- Cuota de almacenamiento por organización (1 GB por defecto) aplicada al registrar y al generar archivos.
- Biblioteca: cuadrícula con vista previa, búsqueda, filtros por marca, formato, estado y fechas; detalle con
  reproductor, información técnica (duración, resolución, códecs, SHA-256), metadatos editables, descarga
  autorizada, archivar/restaurar y eliminación definitiva (propietario/administrador, con confirmación).
- Detección de duplicados por SHA-256 con aviso y notificación.
- `packages/media-processing` (FFmpeg/FFprobe sin shell) y `apps/worker` (cola `media_jobs` en PostgreSQL con
  `SKIP LOCKED`, reintentos con espera, recuperación de trabajos huérfanos, limpieza de subidas abandonadas).
- Video Studio: versiones 16:9, 9:16, 1:1 y 4:5 sin deformar (ajustar con fondo desenfocado o rellenar con
  recorte centrado), miniatura 1280×720, extracción de audio (MP3/M4A), recorte de clips (Shorts/Reels),
  compresión sin ampliar, conversión (MP4/WebM/MOV) y subtítulos incrustados (SRT/VTT).
- Pruebas: 34 unitarias + 23 de FFmpeg real, 45 de base de datos + 12 del worker (PostgreSQL + FFmpeg reales),
  e2e del panel.

**Limitaciones conocidas de la Fase 2**
- Verificado contra PostgreSQL y FFmpeg reales y, para la interfaz, contra un backend simulado. **Falta la
  prueba contra tu proyecto Supabase real** (Storage incluido): no hay credenciales en el entorno de desarrollo.
- Subida estándar (una sola petición): Supabase recomienda la subida reanudable (TUS) para archivos de más de
  6 MB; se añadirá cuando se necesiten archivos grandes. El plan Free limita cada archivo a 50 MB.
- El recorte es centrado: **no hay recorte inteligente** (seguimiento de rostros/sujetos), porque no hay una
  herramienta adecuada integrada. La propuesta automática de fragmentos para Shorts llega con la IA (Fase 3)
  y siempre requerirá aprobación.
- Las imágenes `[EJEMPLO]` de las capturas son datos simulados, no del sistema real.
- Pasan a fases siguientes: MFA del propietario y CSP con nonces (antes previstos aquí), adaptador S3 alternativo.

## Fase 3 — IA editorial
- Propuesta de fragmentos para Shorts a partir de videos largos (con aprobación humana).
- MFA (TOTP) para el propietario y Content-Security-Policy con nonces.
- Capa de proveedores (OpenAI, Anthropic, adaptadores) con el perfil editorial de cada marca.
- Títulos, descripciones por red, hashtags, SEO, hooks, CTA, traducción ES↔EN; todo editable antes de publicar.
- Registro de tokens y costos, presupuestos y alertas.

## Fase 4 — Distribución (MVP completo)
- OAuth y conector de YouTube (subida, programación, miniatura, made-for-kids).
- Smart Publisher de principio a fin, revisión y aprobación.
- Calendario editorial (día/semana/mes, conflictos, reprogramar, duplicar).
- Worker de publicación: cola en PostgreSQL, idempotencia, reintentos, recuperación tras reinicio, logs.
- Cifrado de tokens; arquitectura lista para Meta y TikTok (modo asistido hasta tener las revisiones).

## Fase 5 — Automatización
- n8n autoalojado y los 12 workflows exportables; webhooks firmados; alertas y reporte semanal.

## Fase 6 — Inteligencia empresarial
- Analytics con datos reales y fecha de sincronización, comparación de períodos, recomendaciones.
- Revenue Center (ingresos confirmados vs. estimados, gastos, beneficio estimado).
- Comment Center (diseño híbrido con aprobación humana).

## Fase 7 — SaaS comercial
- Varias organizaciones por usuario, invitaciones, planes, facturación, límites de uso, onboarding y panel administrativo.

## Decisiones pendientes del propietario
1. Nombres e identidad de las marcas 4, 5 y 6.
2. Proyecto de Supabase (región y plan) y dominio del panel.
3. Proveedor de IA preferido y presupuesto mensual (Fase 3).
4. Crear el proyecto de Google Cloud y solicitar la auditoría de YouTube API (los plazos son largos: conviene iniciarlo pronto).
