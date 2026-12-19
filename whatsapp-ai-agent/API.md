# API

Base: `http://localhost:3001` (desarrollo). Documentación interactiva OpenAPI/Swagger en **`/docs`**.

Autenticación: `Authorization: Bearer <accessToken>` (JWT, 15 min). El tenant **sale del token**, nunca de parámetros del cliente. Sin rol listado = cualquier miembro autenticado del tenant (incluido ANALYST, solo lectura). El superadmin pasa todos los guards de rol.

Errores: JSON `{ statusCode, message, issues? }`. Validación con Zod → `400` con `issues`. Rate limit global 300 req/min por IP (`429`); login 10/min.

## Autenticación
| Método | Ruta | Notas |
|---|---|---|
| POST | `/auth/login` | `{email, password, tenantId?}` (`tenantId` si el usuario pertenece a varias empresas) → `{accessToken, refreshToken, expiresIn, tenantId}`. Error genérico ante credenciales inválidas |
| POST | `/auth/refresh` | `{refreshToken}` → par nuevo. Reutilizar un refresh ya usado revoca toda la familia (`401`) |
| POST | `/auth/logout` | `{refreshToken}` |
| GET | `/auth/me` | Usuario, tenant y rol actuales |

## Webhook de WhatsApp (público, firmado)
| Método | Ruta | Notas |
|---|---|---|
| GET | `/webhooks/whatsapp` | Verificación de Meta (`hub.mode`, `hub.verify_token`, `hub.challenge`) |
| POST | `/webhooks/whatsapp` | Requiere `X-Hub-Signature-256` válida con el App secret del número. `401` firma inválida o número desconocido; `200 {accepted, duplicates}` |

## Empresa y configuración (`/tenant`)
| Método | Ruta | Roles |
|---|---|---|
| GET / PATCH | `/tenant` | PATCH: OWNER, ADMIN (nombre, zona horaria, idioma) |
| GET | `/tenant/usage` | Consumo del mes vs. límites del plan |
| GET | `/tenant/whatsapp-accounts` | Nunca devuelve secretos; incluye `webhookUrl` y `verifyToken` para Meta |
| POST | `/tenant/whatsapp-accounts` | OWNER, ADMIN. `{displayName, phoneNumberId, wabaId, accessToken, appSecret}`. Respeta el límite de números del plan |
| PATCH | `/tenant/whatsapp-accounts/:id/credentials` | OWNER, ADMIN. Rotación de token/secret |
| GET | `/tenant/agents` · `/tenant/tools` | Agentes configurados y catálogo de herramientas |
| PATCH | `/tenant/agents/:id` | OWNER, ADMIN. Instrucciones, modelo, effort, herramientas habilitadas |

## Conversaciones (`/conversations`) — OWNER, ADMIN, SUPERVISOR, AGENT
| Método | Ruta | Notas |
|---|---|---|
| GET | `/conversations?status=&mine=true` | Lista |
| GET | `/conversations/:id` | Mensajes, contacto, `windowOpen` |
| POST | `/conversations/:id/reply` | `{text}`. Pausa la IA, pasa a HANDOFF y asigna al usuario. `400` si la ventana de 24 h está cerrada |
| POST | `/conversations/:id/template` | `{name, language, components?, marketing?}`. Marketing exige consentimiento y no baja |
| POST | `/conversations/:id/handoff` · `/assign` · `/return-to-ai` · `/close` | Supervisión humana (todo auditado) |

## CRM
| Método | Ruta | Roles |
|---|---|---|
| GET / POST / PATCH | `/products`, `/products/:id` | Escritura: OWNER, ADMIN |
| GET | `/contacts?stage=&q=` · `/contacts/:id` | — |
| PATCH | `/contacts/:id` | OWNER, ADMIN, SUPERVISOR, AGENT (etapa, etiquetas, notas, consentimiento) |
| PATCH | `/contacts/:id/memories/:key` | Corregir/borrar un dato recordado por la IA |
| DELETE | `/contacts/:id` | OWNER, ADMIN. Supresión de datos (derecho de eliminación) |
| GET | `/pipeline` | Conteo por etapa |
| GET / PATCH | `/orders?status=`, `/orders/:id` | PATCH: OWNER, ADMIN, SUPERVISOR. `{status, notifyCustomer?}`. Marcar `PAID` lo hace una persona; el contacto pasa a `WON`. Con `notifyCustomer: true` y estado `PAID`, `IN_PRODUCTION` o `CANCELLED` se avisa al cliente por WhatsApp; la respuesta incluye `notification: {notified, reason?}` (`window_closed`, `no_conversation`, `not_applicable`). El aviso nunca bloquea el cambio de estado |
| POST | `/orders/:id/deliverable` | OWNER, ADMIN, SUPERVISOR. multipart `file` (MP3, M4A, AAC, OGG, AMR, WAV, MP4, PDF, ZIP; hasta 100 MB). Reemplaza el anterior |
| POST | `/orders/:id/deliver` | OWNER, ADMIN, SUPERVISOR. `{as: "audio" \| "document", caption?}`. Solo pedidos `PAID`, `IN_PRODUCTION` o `DELIVERED` (reenvío). Como audio: MP3/M4A/AAC/OGG/AMR de hasta 16 MB (el texto va antes como mensaje aparte). `400` si la ventana de 24 h está cerrada. Marca `DELIVERED` |
| GET | `/tickets` · `/tasks` · PATCH `/tasks/:id/done` | — |
| GET | `/audit-logs` | OWNER, ADMIN |

## Simulador (`/sandbox`) — OWNER, ADMIN, SUPERVISOR
Probar el agente real desde el panel sin WhatsApp. Cada usuario tiene su cliente ficticio.
| Método | Ruta | Notas |
|---|---|---|
| GET | `/sandbox` | `{aiConfigured, conversation, waiting, messages, toolCalls, orders}` |
| POST | `/sandbox/messages` | `{text}` → `{conversationId, aiWillReply}`. 30/min. Consume IA real |
| POST | `/sandbox/reset` | Borra el cliente ficticio y todo lo que generó (el uso de IA se conserva) |

## Conocimiento (`/knowledge`)
| Método | Ruta | Notas |
|---|---|---|
| GET | `/knowledge` | Documentos y estado de indexación |
| POST | `/knowledge` | multipart `file` (PDF, DOCX, TXT, MD, CSV, JSON; 15 MB) + `title?`. OWNER, ADMIN |
| PUT / DELETE | `/knowledge/:id` | Reemplazar / eliminar. OWNER, ADMIN |
| POST | `/knowledge/search` | `{query, limit?}` → fragmentos con `mode` (`vector` / `lexical`) |

## Automatizaciones (`/automations`)
GET lista · GET `/:id/runs` · POST/PATCH/DELETE (OWNER, ADMIN). Disparadores: `conversation.created`, `message.inbound`, `order.created` (cuando la IA registra un pedido confirmado). Acciones: `send_text`, `add_tag`, `create_task`, `pause_ai`.

## Analítica y salud
- `GET /analytics/overview?from=ISO&to=ISO` (por defecto últimos 30 días) — conversaciones, mensajes, contactos nuevos, traspasos, pedidos y su estado, tiempo de primera respuesta, coste de IA, tokens. Solo datos reales.
- `GET /health/live` · `GET /health/ready` (BD, Redis y estado de integraciones; sin secretos).
