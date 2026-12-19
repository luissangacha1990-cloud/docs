# Despliegue

## 1. Supabase

1. Crea un proyecto en [supabase.com](https://supabase.com) (el plan gratuito sirve para empezar; ver [COSTS.md](COSTS.md)).
2. **Authentication → Sign In / Providers → Email:** desactiva *Allow new users to sign up*. (Recomendado, aunque la base de datos ya rechaza cualquier email que no esté en `app.signup_allowlist`: añade allí tu email antes de crear tu usuario.)
   Configura la longitud mínima de contraseña (12) y la exigencia de mayúsculas, minúsculas y números.
3. **Authentication → URL Configuration:** `Site URL` = tu dominio (p. ej. `https://panel.tudominio.com`).
4. Aplica las migraciones:
   ```bash
   npx supabase login
   npx supabase link --project-ref <ref-del-proyecto>
   npx supabase db push
   ```
   (o pega `supabase/migrations/*.sql`, en orden, en el SQL Editor).
5. **Project Settings → API Keys:** copia la URL, la clave publicable y la clave secreta.
6. **Storage:** la migración crea el bucket privado `media`. Comprueba en *Storage → Settings* el límite global
   de tamaño de archivo (50 MB en el plan Free) y ajusta `MEDIA_MAX_UPLOAD_MB` para que no lo supere.
7. **Connect → Session pooler** (o *Direct connection*): copia la cadena de conexión de PostgreSQL para el
   worker (`DATABASE_URL`). Es un secreto.

## 2. Cuenta del propietario

```bash
SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SECRET_KEY=sb_secret_... \
  pnpm create-owner -- --email tu@email.com --name "Tu nombre"
```
La contraseña se pide por consola. Al iniciar sesión se crea la organización con las 6 marcas.

## 3. Desarrollo local

```bash
pnpm install
cp .env.example apps/web/.env.local   # rellena NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
pnpm dev
```
Opcional, Supabase totalmente local (requiere Docker): `npx supabase start` aplica las migraciones y
muestra URL y claves locales.

## 4. Producción en un VPS (Docker)

Requisitos: VPS Linux con 1–2 GB de RAM, Docker y Docker Compose, un dominio apuntando al servidor.

```bash
git clone <repo> && cd media-os-ai
cp .env.example .env.production && chmod 600 .env.production   # NEXT_PUBLIC_SUPABASE_*, MEDIA_MAX_UPLOAD_MB
nano .env.worker && chmod 600 .env.worker                       # DATABASE_URL, SUPABASE_URL, SUPABASE_SECRET_KEY
docker compose build
docker compose up -d
docker compose logs -f worker    # debe mostrar {"msg":"worker.start",...}
```

El servicio `worker` (FFmpeg incluido en la imagen) no expone puertos: sólo habla con Supabase. Procesa un
trabajo a la vez por defecto (`WORKER_CONCURRENCY`); al detenerlo termina el trabajo en curso (hasta 5 min).

### Worker sin Docker (desarrollo)

```bash
sudo apt install ffmpeg fonts-dejavu-core      # o brew install ffmpeg
pnpm worker:build
DATABASE_URL=... SUPABASE_URL=... SUPABASE_SECRET_KEY=... pnpm worker:start
```

El contenedor escucha en `127.0.0.1:3000`. Pon delante un proxy inverso con HTTPS, por ejemplo Caddy:

```
panel.tudominio.com {
  reverse_proxy 127.0.0.1:3000
}
```

> ⚠️ Los `Dockerfile` (web y worker) se escribieron pero **no se han podido construir en el entorno de desarrollo actual**
> (sin demonio Docker). Sí se verificó que la compilación `standalone` arranca con `node apps/web/server.js`
> y lee la configuración en tiempo de ejecución. Haz un `docker compose build` de prueba antes del primer despliegue.

### Actualizar

```bash
git pull && docker compose build && docker compose up -d
npx supabase db push   # si hay migraciones nuevas
```

## Variables de entorno

| Variable | Fase | Dónde | Descripción |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | 1 | web | URL del proyecto |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | 1 | web | Clave publicable (o `NEXT_PUBLIC_SUPABASE_ANON_KEY` en proyectos antiguos) |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | 1 | scripts / worker | Clave secreta. Nunca en la web |
| `MEDIA_MAX_UPLOAD_MB` | 2 | web | Tamaño máximo por archivo (defecto 50) |
| `DATABASE_URL` | 2 | worker | Conexión directa a PostgreSQL (secreta) |
| `WORKER_CONCURRENCY`, `WORKER_POLL_MS`, `WORKER_TMP_DIR` | 2 | worker | Ajustes opcionales del worker |
| `STORAGE_DRIVER=local`, `LOCAL_STORAGE_DIR` | 2 | worker | Sólo desarrollo/pruebas sin Supabase Storage |
| `TOKEN_ENCRYPTION_KEY` (+ `_VERSION`, `_KEYS_OLD`) | 4 | web y worker (la misma) | Cifrado AES-256-GCM de tokens OAuth |
| `ANTHROPIC_API_KEY`, `AI_MODEL` | 3 | web (servidor) | IA editorial (sin clave: modo demostración) |
| `APP_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | 4 | web y worker | OAuth de YouTube y renovación de tokens |
| `PUBLISH_MODE` | 4 | worker | `simulate` (defecto) o `live` |
| `META_*`, `TIKTOK_*` | 4+ | servidor | Meta y TikTok |

## Copias de seguridad

- **Supabase Free:** sin copias automáticas descargables. Haz un volcado programado (por ejemplo diario con cron en el VPS):
  ```bash
  npx supabase db dump --db-url "$SUPABASE_DB_URL" -f backup-$(date +%F).sql
  npx supabase db dump --db-url "$SUPABASE_DB_URL" --data-only -f data-$(date +%F).sql
  ```
  Guarda los volcados fuera del servidor (almacenamiento S3-compatible cifrado) y conserva al menos 7 diarios + 4 semanales.
- **Supabase Pro:** copias diarias automáticas (y PITR opcional de pago). Mantén igualmente un volcado propio semanal.
- Prueba la restauración una vez al mes en un proyecto de pruebas.
- **Archivos multimedia:** los volcados de base de datos no incluyen Storage. Copia el bucket `media`
  periódicamente con una herramienta compatible con S3 (Supabase ofrece acceso S3 a Storage; actívalo y crea
  claves en *Storage → Settings*) hacia otro proveedor, p. ej. `rclone sync`. Las versiones generadas se pueden
  regenerar; los originales no.

## Solución de problemas

| Síntoma | Causa probable |
| --- | --- |
| Todo redirige a `/setup` | Faltan `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` en el entorno del proceso |
| "Email o contraseña incorrectos" con datos correctos | Usuario sin confirmar (usa `create-owner`, que lo confirma) o Supabase inaccesible desde el servidor |
| Tras iniciar sesión vuelve a `/login` | Cookies bloqueadas o `Site URL` distinto del dominio real |
| "Tu rol no tiene permiso…" | La acción está restringida por RLS para tu rol (ver [SECURITY.md](SECURITY.md)) |
| Error al crear la organización: "Ya perteneces a una organización" | Etapa privada: una organización por usuario |
| Un archivo queda en "Procesando" | El worker no está en marcha o no llega a la base de datos: `docker compose logs worker` |
| La subida falla con 413 | El archivo supera el límite global de Storage del proyecto |
| `pnpm test:db` no encuentra `initdb` | Instala PostgreSQL 15+ o usa `TEST_DATABASE_URL` con un servidor desechable |
