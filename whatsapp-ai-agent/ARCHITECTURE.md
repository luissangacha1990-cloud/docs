# Arquitectura

## Vista general

```
             WhatsApp (cliente)
                    │
          Meta WhatsApp Cloud API
                    │  webhook HTTPS firmado (X-Hub-Signature-256)
                    ▼
┌──────────────────────────── API (NestJS) ────────────────────────────┐
│ WebhookController → WebhookService: valida esquema, verifica HMAC con │
│ el app secret del número, registra WebhookEvent (clave única = idem-  │
│ potencia) y encola. Responde 200 en milisegundos.                     │
│ Controladores REST del panel (JWT + roles + tenant del token)         │
└───────────────┬───────────────────────────────────────────────────────┘
                │ BullMQ (Redis)
     ┌──────────┼───────────────┬────────────────────┐
     ▼          ▼               ▼                    ▼
 wa-inbound   ai-agent        wa-outbound         dead-letter
     │          │               │
     │          │               └─ OutboundProcessor → Graph API (reintentos exponenciales, límite de tasa)
     │          └─ AgentProcessor (lock Redis por conversación) → AgentOrchestrator
     │                 ├─ MemoryService (historial, media, hechos del cliente)
     │                 ├─ LlmClient → Anthropic Messages API (Claude)
     │                 └─ ToolRegistry → herramientas (Prisma, Knowledge, Conversations)
     └─ InboundProcessor: contacto/conversación/mensaje, transcripción, consentimiento,
        automatizaciones, programa el agente con retardo (agrupa ráfagas)

PostgreSQL + pgvector: datos de negocio, embeddings, auditoría, uso de IA.
Panel (Next.js) ──REST──► API
```

Procesos: **api** (HTTP) y **worker** (colas) son el mismo código con dos entrypoints (`main.ts`, `worker.ts`) y escalan por separado.

## Decisiones técnicas

| Decisión | Motivo | Contras / alternativas |
|---|---|---|
| **Bucle de herramientas propio sobre la Messages API** (no Claude Managed Agents) | Necesitamos control por paso: permisos por empresa, confirmación verificada, auditoría, traspaso a humano y cuotas antes de cada acción. Los datos no salen a otro sandbox. | Más código propio. Managed Agents aloja el bucle y el sandbox, pero no aporta nada aquí (no hay ejecución de código ni ficheros) y complicaría el control de permisos. |
| **Puertos y adaptadores** (`WhatsAppGateway`, `LlmClient`, `EmbeddingsProvider`, `TranscriptionProvider`) | Sustituir proveedor o usar dobles en pruebas sin tocar el dominio. | Una capa de indirección. |
| **Colas BullMQ** para entrada, IA y salida | Meta exige respuesta rápida al webhook y reintenta; Claude tarda segundos; Meta limita la tasa. Separar desacopla y permite reintentos/DLQ. | Requiere Redis con `noeviction`. |
| **Agrupación de ráfagas** (job retrasado por conversación + relanzamiento si llegan mensajes durante la ejecución) | Clientes escriben en varios mensajes seguidos; una respuesta coherente es mejor y más barata. | Añade `AI_DEBOUNCE_MS` (2,5 s) de latencia. |
| **Orden de mensajes por hora de recepción del servidor** | La marca de Meta tiene precisión de segundos; ordenar por ella provocaba que un mensaje del cliente quedara antes de la respuesta ya enviada (bug detectado en pruebas). La marca de Meta se guarda en `metadata.waTimestamp` y se usa para la ventana de 24 h. | — |
| **Contexto variable como mensaje `role: "system"` al final** | El prompt base y las herramientas quedan idénticos entre turnos → caché de prompts efectiva. | Solo en modelos que admiten mensajes de sistema a mitad de conversación (Opus 5.5, Sonnet 5.5, Haiku 5.5 sí). |
| **Fallbacks del servidor** (`fallbacks: "default"`) | Si Claude declina por un clasificador de seguridad, la API reintenta con un modelo alternativo en la misma llamada. Si aun así declina, la conversación pasa a humano. | Beta `server-side-fallback-2026-07-01`. |
| **`effort: low` por defecto** | Chat de atención al cliente: respuestas rápidas y baratas. Configurable por agente (low/medium/high). | Tareas complejas pueden necesitar `medium`. |
| **Confirmación verificada** | Las herramientas sensibles exigen `customer_confirmation_quote`; el servidor comprueba que esa frase existe en los mensajes recientes del cliente. El modelo no puede auto-confirmar. | Si el cliente confirma con un emoji, el modelo debe pedir confirmación escrita. |
| **Embeddings Voyage con respaldo léxico** | Anthropic no ofrece embeddings y recomienda Voyage. Sin clave, PostgreSQL full-text mantiene el RAG funcional. | La búsqueda léxica entiende peor sinónimos. |
| **Multi-tenant por columna `tenantId`** | Simple, una BD, consultas siempre filtradas; el tenant viaja firmado en el JWT. | Para clientes enterprise con requisitos de aislamiento físico: BD por tenant (ver ROADMAP). |

## Módulos (`apps/api/src/modules`)

| Módulo | Responsabilidad |
|---|---|
| `auth` | Login, refresh rotatorio, logout, `me`; guard global JWT + roles |
| `tenants` | Empresa, números de WhatsApp (credenciales cifradas), agentes, herramientas, uso |
| `whatsapp` | Tipos/esquemas de Meta, adaptador Cloud API, webhook |
| `messaging` | Conversaciones, salida con ventana de 24 h, procesadores de entrada/salida, consentimiento |
| `ai` | Cliente LLM, prompts, precios, orquestador, procesador del agente |
| `tools` | Registro de herramientas, validación, permisos, confirmaciones; catálogo, pedidos, CRM, citas, soporte, conocimiento |
| `memory` | Ventana de conversación → formato de la API, media, hechos del cliente |
| `knowledge` | Extracción, fragmentación, embeddings, búsqueda, CRUD |
| `crm` | Productos, contactos, pipeline, pedidos, tickets, tareas, auditoría |
| `inbox` | Bandeja, respuesta manual, plantillas, traspaso/asignación/devolución/cierre |
| `automations` | Motor y CRUD de automatizaciones |
| `analytics` | Métricas reales por rango de fechas |
| `billing` | Cuotas por plan y consumo |
| `health` | `live` / `ready` |

Capas: controladores (HTTP + validación Zod) → servicios (negocio) → Prisma (persistencia) y adaptadores externos detrás de puertos.
