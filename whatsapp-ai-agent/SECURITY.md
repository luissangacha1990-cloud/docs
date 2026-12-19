# Seguridad y privacidad

## Implementado y probado
| Control | Dónde | Prueba |
|---|---|---|
| Firma `X-Hub-Signature-256` (HMAC-SHA256, comparación en tiempo constante) con el App secret **del número** | `webhook.service.ts`, `CryptoService.verifyMetaSignature` | `pipeline.spec` (firma inválida → 401), `crypto.service.spec` |
| Números desconocidos rechazados | `webhook.service.ts` | `pipeline.spec` |
| Idempotencia de webhooks y mensajes | `WebhookEvent.dedupeKey`, `Message.waMessageId` | `pipeline.spec`, `concurrency.spec` (8 entregas simultáneas → 1) |
| Contraseñas argon2id; errores de login genéricos | `auth.service.ts` | `auth.spec` |
| JWT de acceso corto + refresh rotatorio con detección de reutilización (revoca la familia) | `auth.service.ts` | `auth.spec` |
| RBAC por rol y tenant desde el token | `jwt-auth.guard.ts`, `@Roles` | `pipeline.spec` (aislamiento) |
| Aislamiento entre empresas | Filtro `tenantId` en servicios y SQL crudo | 3 pruebas de aislamiento |
| Credenciales de Meta cifradas AES-256-GCM; nunca se devuelven por la API ni se registran | `CryptoService`, `WhatsAppAccountsService.toPublic` | `crypto.service.spec` |
| Redacción de cabeceras sensibles en logs | `app.module.ts` (pino `redact`, serializadores mínimos) | revisión |
| Rate limiting (global 300/min, login 10/min) y límite de tasa de salida a Meta | Throttler, BullMQ limiter | — |
| Helmet, CORS por lista, `trust proxy` | `main.ts` | — |
| Herramientas con permisos por agente; argumentos validados con Zod; errores internos no se filtran al modelo | `tool.registry.ts` | `pipeline.spec` (instrucciones maliciosas) |
| Confirmación verificada del cliente antes de acciones sensibles | `confirmation.ts` | `confirmation.spec`, `pipeline.spec` |
| Resistencia a inyección de prompts: el texto del cliente y de documentos es dato, no instrucción; acciones solo vía herramientas autorizadas | `prompt.ts`, registro | `pipeline.spec` |
| Auditoría de acciones críticas (login, credenciales, traspasos, pedidos, borrados, herramientas) | `AuditService` | varias |
| Consentimiento y baja (STOP/BAJA/ALTA); marketing bloqueado sin consentimiento | `opt-out.ts`, `outbound.service.ts` | `opt-out.spec`, `pipeline.spec` |
| Ventana de 24 h respetada (fuera solo plantillas) | `outbound.service.ts` | `pipeline.spec` |
| Contenedores sin root, imágenes slim | Dockerfiles | build verificado |
| Archivos entregables: formatos permitidos, límite de tamaño, nombres saneados, claves sin `..` ni rutas absolutas, aislados por tenant; solo OWNER/ADMIN/SUPERVISOR suben o entregan | `order-delivery.service.ts`, `file-storage.ts` | `delivery.spec` |
| Simulador: nunca envía a WhatsApp (corte en el procesador de salida), datos de prueba aislados por usuario y tenant, excluidos de listas, métricas y cuota de conversaciones; límite 30 mensajes/min | `sandbox.service.ts`, `outbound.processor.ts` | `sandbox.spec` |
| Un mensaje que Meta ya aceptó no se reenvía aunque falle su registro en BD (evita duplicados al cliente) | `outbound.processor.ts` | `pipeline.spec` |

## Privacidad (LOPDP Ecuador / buenas prácticas)
- Minimización: solo se guarda lo necesario para atender el pedido; los hechos recordados por la IA son visibles y corregibles en el panel.
- Derecho de supresión: `DELETE /contacts/:id` (auditado); también borra los archivos entregables del contacto.
- Transparencia: el agente se identifica como asistente virtual si le preguntan y nunca finge ser humano.
- **Pendiente del responsable del negocio**: publicar aviso de privacidad, definir base legal y plazo de retención, firmar acuerdos de encargo con Meta, Anthropic y (si se usan) Voyage/ElevenLabs, y registrar la base de datos si aplica. El software no sustituye asesoría legal.

## Limitaciones conocidas (ver ROADMAP)
- El refresh token del panel se guarda en `sessionStorage` (no cookie httpOnly). Mitigado por la rotación con detección de reutilización y cabeceras de seguridad (aún sin CSP estricta); migrar a BFF con cookie httpOnly.
- Rate limiting por IP, no por tenant.
- Sin 2FA para usuarios del panel.
- Sin job de retención automática.

## Gestión de secretos
- Nunca en el repositorio: `.env*` está en `.gitignore` (salvo `.env.example`, sin valores reales).
- `ENCRYPTION_KEY` (32 bytes base64) y `JWT_ACCESS_SECRET` se generan con `openssl rand -base64 32` / `-base64 48`. Perder `ENCRYPTION_KEY` obliga a reconectar los números de WhatsApp.
- Rotación del token de Meta: `PATCH /tenant/whatsapp-accounts/:id/credentials`.

## Reporte de vulnerabilidades
Contactar al responsable del despliegue por un canal privado; no abrir issues públicos con detalles explotables.
