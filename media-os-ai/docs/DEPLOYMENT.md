# Despliegue

## 1. Supabase

1. Crea un proyecto en [supabase.com](https://supabase.com) (el plan gratuito sirve para empezar; ver [COSTS.md](COSTS.md)).
2. **Authentication → Sign In / Providers → Email:** desactiva *Allow new users to sign up*.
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
cp .env.example .env.production && chmod 600 .env.production   # sólo las variables de Supabase en la Fase 1
docker compose build
docker compose up -d
```

El contenedor escucha en `127.0.0.1:3000`. Pon delante un proxy inverso con HTTPS, por ejemplo Caddy:

```
panel.tudominio.com {
  reverse_proxy 127.0.0.1:3000
}
```

> ⚠️ El `Dockerfile` se escribió pero **no se ha podido construir en el entorno de desarrollo actual**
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
| `TOKEN_ENCRYPTION_KEY` | 4 | worker / API | Cifrado de tokens OAuth |
| `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` | 3 | servidor | Proveedores de IA (requiere aprobación de costos) |
| `GOOGLE_OAUTH_*` | 4 | servidor | YouTube |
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
- Los archivos multimedia (Fase 2) necesitarán su propia política de copia del bucket.

## Solución de problemas

| Síntoma | Causa probable |
| --- | --- |
| Todo redirige a `/setup` | Faltan `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` en el entorno del proceso |
| "Email o contraseña incorrectos" con datos correctos | Usuario sin confirmar (usa `create-owner`, que lo confirma) o Supabase inaccesible desde el servidor |
| Tras iniciar sesión vuelve a `/login` | Cookies bloqueadas o `Site URL` distinto del dominio real |
| "Tu rol no tiene permiso…" | La acción está restringida por RLS para tu rol (ver [SECURITY.md](SECURITY.md)) |
| Error al crear la organización: "Ya perteneces a una organización" | Etapa privada: una organización por usuario |
| `pnpm test:db` no encuentra `initdb` | Instala PostgreSQL 15+ o usa `TEST_DATABASE_URL` con un servidor desechable |
