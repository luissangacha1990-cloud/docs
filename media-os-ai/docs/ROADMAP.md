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

## Fase 3 — IA editorial ✅
- Paquete `@media-os/ai`: proveedor Anthropic (Claude, API oficial, salida estructurada validada con Zod)
  y un **modo demostración** sin costo que se usa mientras no haya `ANTHROPIC_API_KEY`. Todo lo que genera
  el modo demo va marcado `[DEMO]`.
- Pack editorial por marca y red (YouTube, Instagram, Facebook, TikTok): títulos, descripción, hashtags,
  hook, CTA, palabras clave SEO y notas, usando el perfil editorial de la marca y los límites de cada red.
  Todo es editable y copiable; nada se publica solo.
- Traducción ES↔EN conservando el tono de la marca.
- Propuesta de fragmentos para Shorts a partir de los subtítulos (SRT/VTT) de un video largo. Cada fragmento
  se aprueba a mano y entonces se encola como recorte en el Video Studio.
- Reglas de contenido infantil (TUKI STUDIO AI) añadidas al prompt cuando la audiencia de la marca es `kids`.
- Costos: cada llamada (también las fallidas) se registra en `ai_generations` con tokens y costo en USD.
  Presupuesto mensual por organización (por defecto 20 USD), avisos al 80 % y al 100 % y bloqueo al agotarse.
- Seguridad: MFA (TOTP) — si lo activas, la base de datos no entrega datos a una sesión sin segundo factor —
  y Content-Security-Policy.
- Pruebas: 72 de base de datos, 12 del paquete de IA, 30 e2e.

**Limitaciones conocidas de la Fase 3**
- **La IA real no está activada**: hace falta tu clave de Anthropic (servicio de pago). Hasta entonces funciona
  en modo demostración. La integración con Anthropic está probada con respuestas simuladas, no con la API real.
- CSP **sin nonces**: los nonces son incompatibles con Partial Prerendering (Next.js lo documenta), así que los
  scripts en línea del propio Next.js necesitan `'unsafe-inline'`. No se permite ningún origen de scripts externo.
- La propuesta de Shorts necesita un archivo de subtítulos en la biblioteca; no hay transcripción automática.
- No hay códigos de recuperación de MFA en la interfaz: si pierdes el móvil, el factor se elimina desde
  Supabase → Authentication → Users.
- Presupuesto por organización, no por marca. Los gastos de IA aún no se copian a `expense_records` (Fase 6).

## Fase 4 — Distribución ✅
- Conector de YouTube: OAuth 2.0 (PKCE), subida reanudable con `videos.insert`, visibilidad, categoría y
  «creado para niños» (forzado en marcas infantiles). Tokens cifrados con AES-256-GCM, renovación automática,
  desconexión con revocación en Google.
- Crear publicación: un video de la biblioteca, varias redes con textos propios, borrador → revisión →
  aprobación → programación; cancelar, reprogramar, reintentar; registro por destino.
- Instagram, Facebook y TikTok en **publicación asistida** (archivo y textos listos, se marca a mano con el enlace).
- Worker de publicación: cola en PostgreSQL, idempotencia, reintentos con espera, interruptor de emergencia,
  protección contra subidas duplicadas, recuperación tras reinicio, notificaciones. **Simula por defecto**.
- Calendario editorial: vista mensual en la zona de la organización, agenda, conflictos (misma marca y red el
  mismo día) y notas de planificación.
- Página de distribución: estado de configuración, cuentas, destinos recientes con enlaces y errores.
- Pruebas: 97 de base de datos y worker, 12 del paquete de publicación, 38 e2e.

**Limitaciones conocidas de la Fase 4**
- **YouTube no se ha probado contra Google real**: necesita tu proyecto de Google Cloud (pasos en
  `INTEGRATIONS.md`). Sin auditoría de Google, YouTube deja los videos subidos por API en privado.
- Sin miniatura personalizada ni listas de reproducción; con varias cuentas de canal se conecta el primero.
- Calendario: vista mensual y agenda; **faltan las vistas día y semana y arrastrar para reprogramar**
  (se reprograma desde la publicación). Duplicar publicaciones: pendiente.
- La IA no rellena aún los textos del formulario automáticamente (se generan en «Inteligencia artificial»
  y se copian).
- Meta y TikTok: sin publicación automática hasta tener las revisiones de app.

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
3. Activar la IA real: crear tu clave de Anthropic y fijar el presupuesto mensual (Fase 3, de pago por uso).
4. Crear el proyecto de Google Cloud, conectar YouTube (guía en `INTEGRATIONS.md`) y solicitar la auditoría de YouTube API (los plazos son largos: conviene iniciarlo pronto).
