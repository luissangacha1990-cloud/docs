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

## Fase 2 — Biblioteca multimedia y Video Studio
- Bucket privado en Supabase Storage + adaptador S3; subida con URL firmada y validación (firma MIME, extensión, tamaño).
- Detección de duplicados (SHA-256), metadatos con FFprobe (duración, resolución), previsualización, búsqueda y filtros.
- Worker de procesamiento con FFmpeg: variantes 16:9, 9:16, 1:1, 4:5 sin deformar (relleno o recorte centrado), miniaturas, extracción de audio, subtítulos.
- Control de almacenamiento. MFA para el propietario, CSP con nonces.

## Fase 3 — IA editorial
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
