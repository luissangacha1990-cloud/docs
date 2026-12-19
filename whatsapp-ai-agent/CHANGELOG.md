# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).

## [0.3.0] — 2026-12-19
### Añadido
- Simulador **Probar agente** en el panel (`/sandbox`): conversación con el agente real sin WhatsApp, con las herramientas usadas y los pedidos de prueba a la vista. Los datos de prueba se excluyen de listas, métricas y cuota de conversaciones y se borran al reiniciar; el consumo de IA se contabiliza.
- `AgentScheduler` compartido para programar el agente (WhatsApp y simulador).

## [0.2.0] — 2026-12-19
### Añadido
- Entrega de la canción por WhatsApp: subida del archivo final al pedido (`POST /orders/:id/deliverable`), envío como audio o documento (`POST /orders/:id/deliver`) con subida multipart a Meta y reutilización del media id en reintentos; pedido a `DELIVERED`.
- Avisos opcionales al cliente al cambiar el estado del pedido (pagado, en producción, cancelado).
- Puerto `FileStorage` con adaptador de disco local; volumen Docker `files`; copias de seguridad que incluyen los archivos.
- Panel de pedidos: subir/reemplazar archivo, entregar/reenviar, casilla "Avisar al cliente".
- CI en GitHub Actions.

### Corregido
- Un mensaje aceptado por Meta podía reenviarse si fallaba su registro en la base de datos (duplicado al cliente).
- Nombres de archivo con acentos llegaban mal codificados en las subidas (multer los lee como latin1).
- La imagen Docker no permitía escribir en el volumen de archivos con el usuario sin privilegios.
- Al reemplazar un archivo, el anterior se borraba antes de guardar el cambio en la base de datos.
- La supresión de un contacto ahora borra también sus archivos.

## [0.1.0] — 2026-12-16
### Añadido
- API NestJS (procesos `api` y `worker`): webhook oficial de WhatsApp Cloud API con verificación de firma e idempotencia; colas BullMQ de entrada, IA, salida y mensajes muertos con reintentos exponenciales.
- Agente con Claude (Messages API, bucle de herramientas propio): 18 herramientas con permisos, confirmación verificada, traspaso a humano, imágenes/PDF, notas de voz (ElevenLabs opcional), agrupación de ráfagas, lock por conversación, caché de prompts, fallbacks del servidor, registro de uso y coste.
- Pedidos de canciones con brief creativo; CRM (contactos, pipeline, memorias, tickets, quejas, tareas, citas, oportunidades).
- Base de conocimiento PDF/DOCX/TXT/MD/CSV/JSON con pgvector (Voyage) y búsqueda léxica de respaldo.
- Automatizaciones por evento (`conversation.created`, `message.inbound`, `order.created`) con horarios y límites.
- Multiempresa con roles, planes y cuotas; auth JWT + refresh rotatorio; cifrado AES-256-GCM de credenciales; auditoría; consentimiento/baja; ventana de 24 h.
- Panel Next.js: dashboard, conversaciones, contactos, pedidos, productos, conocimiento, automatizaciones, configuración; modo claro/oscuro.
- Docker Compose (desarrollo y producción con Caddy/HTTPS), copias de seguridad, CLI de alta de empresa, seed DEMO.
- 46 pruebas automatizadas (unitarias, integración y concurrencia) y humo Playwright del panel.

### Corregido durante el desarrollo
- Orden de mensajes: se usa la hora de recepción del servidor (la de Meta tiene precisión de segundos).
- Efecto de React que devolvía una promesa como limpieza (rompía la bandeja en Chromium reciente).
- `pino-pretty` requerido en imágenes de producción con `NODE_ENV=development`.
- Copias de seguridad ahora incluyen `--clean` para poder restaurar sobre una base existente.
