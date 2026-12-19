# Despliegue

## 1. Requisitos
- Un servidor Linux con Docker y Docker Compose (2 vCPU / 4 GB RAM es suficiente para empezar).
- Dos subdominios apuntando al servidor, p. ej. `api.tuestudio.com` (API + webhook) y `app.tuestudio.com` (panel).
- Puertos 80 y 443 abiertos (Caddy obtiene certificados HTTPS automáticamente).

## 2. Configurar y levantar
```bash
git clone <repo> && cd whatsapp-ai-agent
cp .env.example .env
# Generar secretos:
openssl rand -base64 48   # → JWT_ACCESS_SECRET
openssl rand -base64 32   # → ENCRYPTION_KEY (¡guárdala! sin ella no se pueden descifrar los tokens de Meta)
openssl rand -base64 24   # → POSTGRES_PASSWORD
```
Edita `.env`:
- `PUBLIC_BASE_URL=https://api.tuestudio.com`, `PUBLIC_API_URL=https://api.tuestudio.com`, `CORS_ORIGINS=https://app.tuestudio.com`
- `API_DOMAIN=api.tuestudio.com`, `APP_DOMAIN=app.tuestudio.com`
- `ANTHROPIC_API_KEY=...` (Claude Console → API keys)
- Opcionales: `VOYAGE_API_KEY`, `ELEVENLABS_API_KEY`

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
docker compose logs -f migrate api worker   # "migrate" debe terminar con código 0
curl https://api.tuestudio.com/health/ready
```

Alta de tu empresa y usuario propietario (una vez):
```bash
docker compose exec api node dist/cli/bootstrap.js \
  --tenant "Mi Estudio de Canciones" --email tu@correo.com --password 'UnaClaveLarga2026!' \
  --plan PRO --timezone America/Guayaquil
```
Entra en `https://app.tuestudio.com`. **No ejecutes el seed DEMO en producción.**

Después, en el panel:
1. **Productos**: crea tus paquetes reales (nombre, SKU, precio, días de entrega).
2. **Conocimiento**: sube tus políticas (formas de pago, revisiones, tiempos, qué incluye cada paquete).
3. **Configuración → Agente**: ajusta las instrucciones (tono, proceso, datos de pago a comunicar).

## 2.1 Probar el agente sin WhatsApp
Con `ANTHROPIC_API_KEY` configurada, entra en **Probar agente** y escribe como un cliente. Es el agente real (Claude, tus productos y tu base de conocimiento), pero nada se envía por WhatsApp. Usa esto para ajustar las instrucciones del agente antes de conectar tu número. Cada mensaje consume IA real.

## 3. Conectar WhatsApp (Meta)
1. En [developers.facebook.com](https://developers.facebook.com) crea una app tipo **Business** y añade el producto **WhatsApp**.
2. En **WhatsApp → API Setup**, añade y verifica tu número de empresa. Anota el **Phone number ID** y el **WhatsApp Business Account ID**.
3. En **Meta Business Suite → Configuración → Usuarios del sistema**, crea un *System User* administrador, asígnale la app y la cuenta de WhatsApp, y genera un **token permanente** con permisos `whatsapp_business_messaging` y `whatsapp_business_management`.
4. En la app: **Configuración → Básica → Clave secreta de la app** (App secret).
5. En el panel: **Configuración → Conectar número**: pega Phone number ID, WABA ID, token y App secret. El panel muestra la **URL de callback** (`https://api.tuestudio.com/webhooks/whatsapp`) y el **verify token**.
6. En Meta: **WhatsApp → Configuration → Webhook**: pega URL y verify token, pulsa *Verify and save*, y **suscribe el campo `messages`**.
7. Escribe al número desde otro teléfono. Verás la conversación en el panel. Si `ANTHROPIC_API_KEY` no está configurada, el sistema responde con un mensaje de espera y pasa la conversación a una persona (no inventa respuestas).

Plantillas: para escribir fuera de la ventana de 24 h necesitas plantillas aprobadas en el Administrador de WhatsApp; se envían por nombre desde la conversación.

## 4. Probar localmente contra Meta (sin servidor)
Expón la API local con un túnel HTTPS (p. ej. `cloudflared tunnel --url http://localhost:3001`), usa esa URL como `PUBLIC_BASE_URL` y como callback en Meta. El número de prueba de Meta permite enviar a hasta 5 números verificados.

## 5. Operación
| Tarea | Comando |
|---|---|
| Logs | `docker compose logs -f api worker` |
| Actualizar | `git pull && docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build` (las migraciones corren solas) |
| Escalar workers | `docker compose ... up -d --scale worker=3` (el lock por conversación evita respuestas duplicadas) |
| Copia de seguridad | `deploy/backup.sh` (base de datos con `--clean` + archivos entregables del volumen `files`; copia y restauración probadas en Docker, retención 14 días; prográmalo en cron diario y copia los archivos fuera del servidor) |
| Restaurar | `deploy/restore.sh backups/waa-FECHA.sql.gz backups/waa-files-FECHA.tar.gz` |
| Mensajes fallidos | quedan en la cola `dead-letter` y en `Message.status = failed`/`WebhookEvent.status = failed` con el error |

Redis usa `noeviction` y AOF: no lo compartas con cachés que expulsen claves.

Las canciones subidas viven en el volumen Docker `files` (compartido por `api` y `worker`). Con varios servidores hace falta almacenamiento compartido (S3, en el ROADMAP).

## 5.1 Entregar una canción
1. Verifica el pago y cambia el pedido a **Pagado** (marca *Avisar al cliente* si quieres que reciba el aviso).
2. En **Pedidos → Brief y entrega**, sube el archivo final (MP3 recomendado).
3. Escribe un mensaje opcional y pulsa **Entregar** (*Como audio* para que se reproduzca en el chat, hasta 16 MB; *Como documento* conserva el nombre y admite hasta 100 MB).
4. El estado de entrega (enviado, entregado, leído) se ve en la conversación. Si pasaron más de 24 h desde el último mensaje del cliente, WhatsApp exige una plantilla aprobada antes.

## 5.2 Integración continua
`.github/workflows/whatsapp-ai-agent.yml` ejecuta en GitHub Actions, en cada cambio del proyecto: typecheck, build y las pruebas de la API (con PostgreSQL+pgvector y Redis como servicios) y el build del panel.

## 6. Lista de verificación antes de abrir al público
- [ ] Webhook verificado y mensajes de prueba ida y vuelta con el número real.
- [ ] Conversaciones de prueba con la clave real de Anthropic: información, precio, pedido con confirmación, traspaso a humano, nota de voz (si configuraste ElevenLabs).
- [ ] Catálogo, precios y políticas reales cargados; productos `[DEMO]` inexistentes.
- [ ] Copias de seguridad programadas y una restauración probada.
- [ ] Aviso de privacidad publicado (LOPDP).
- [ ] `ENCRYPTION_KEY` guardada en un gestor de secretos.
