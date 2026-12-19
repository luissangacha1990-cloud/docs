# Usar MEDIA OS AI en tu ordenador

Guía paso a paso, sin conocimientos técnicos. Se hace **una sola vez**; después, para
trabajar, sólo repites la parte «Cada día».

Necesitas unos 15 minutos y conexión a internet.

---

## 1. Instalar Node.js (una vez)

1. Entra en https://nodejs.org
2. Descarga la versión marcada como **LTS** (botón grande, verde).
3. Abre el archivo descargado y pulsa **Siguiente / Continuar** hasta terminar,
   dejando todas las opciones como vienen.

## 2. Abrir la terminal

- **Windows:** pulsa la tecla Windows, escribe `cmd` y abre **Símbolo del sistema**.
  (Usa éste y no PowerShell: PowerShell a veces bloquea los comandos.)
- **Mac:** pulsa `Cmd + Espacio`, escribe `Terminal` y pulsa Enter.

En la terminal se escribe (o se pega) un comando y se pulsa **Enter**.

## 3. Instalar pnpm (una vez)

Pega esto y pulsa Enter:

```
npm install -g pnpm@10
```

En Mac, si responde *permission denied*, usa: `sudo npm install -g pnpm@10`
(te pedirá la contraseña de tu Mac; al escribirla no se ve nada, es normal).

## 4. Descargar el proyecto (una vez)

1. Abre este enlace (con tu sesión de GitHub iniciada) y se descargará un ZIP:
   https://github.com/luissangacha1990-cloud/docs/archive/refs/heads/claude/loving-albattani-u2myih.zip
2. Descomprímelo (doble clic en Mac; en Windows, clic derecho → **Extraer todo**).
3. Dentro encontrarás la carpeta **`media-os-ai`**. Muévela donde quieras, por
   ejemplo a tu carpeta **Documentos**.

## 5. Preparar la app (una vez)

En la terminal, entra en la carpeta. Escribe `cd ` (con un espacio al final),
**arrastra la carpeta `media-os-ai` a la ventana de la terminal** y pulsa Enter.

Después, pega estos dos comandos, uno cada vez:

```
pnpm install
pnpm setup:local
```

- `pnpm install` descarga lo que la app necesita (tarda unos minutos la primera vez).
- `pnpm setup:local` crea la configuración que conecta la app con tu Supabase.
  Sólo usa datos públicos; no contiene contraseñas.

---

## Cada día: abrir la app

1. Abre la terminal y entra en la carpeta (`cd ` + arrastrar la carpeta + Enter).
2. Pega:

   ```
   pnpm dev
   ```

3. Cuando aparezca `Ready`, abre en tu navegador: **http://localhost:3000**
4. Entra con el email y la contraseña de la cuenta que creaste en Supabase.

**La primera vez** la app te pedirá el nombre de tu organización y creará las marcas
DOSSIER MAGNATE, TUKI STUDIO AI, SOUND LEGACY y tres más por configurar.

**Para cerrar la app:** en la terminal pulsa `Ctrl + C` (también en Mac), o cierra la ventana.

---

## Problemas frecuentes

| Lo que ves | Qué hacer |
|---|---|
| Avisos amarillos (`WARN`, *Ignored build scripts*) durante `pnpm install` | Son normales; no hay que hacer nada. |
| `'pnpm' no se reconoce…` / `command not found: pnpm` | Cierra la terminal, ábrela de nuevo y repite el paso 3. |
| `Unsupported engine` o error con la versión de Node | Instala de nuevo Node.js **LTS** desde nodejs.org. |
| `Port 3000 is in use` | Ya tienes la app abierta en otra terminal: usa esa, o ciérrala con `Ctrl + C`. |
| «Credenciales incorrectas» al entrar | Revisa el email y la contraseña. Puedes poner una nueva en Supabase → Authentication → Users → tu usuario → menú `⋯` → cambiar contraseña. |
| La app dice que faltan variables de Supabase | Ejecuta otra vez `pnpm setup:local -- --force`. |

## Qué no funciona todavía en local

- **Procesamiento de vídeo** (vista previa, recortes, formatos): lo hace el *worker*,
  que necesita FFmpeg y dos claves secretas. Se configurará más adelante; hasta
  entonces puedes subir y organizar archivos, y los trabajos quedarán en cola.
- **IA real**: sin clave, la sección «IA editorial» funciona en **modo demostración** (textos marcados
  `[DEMO]`, costo 0). Para activar Claude (servicio de pago por uso):
  1. Crea una clave en https://platform.claude.com/settings/keys (necesitas una cuenta de Claude Console
     con saldo).
  2. Abre `apps/web/.env.local` con un editor de texto y añade una línea `ANTHROPIC_API_KEY=` seguida de tu
     clave. No la compartas ni la pegues en ningún chat.
  3. Cierra la app (`Ctrl + C`) y vuelve a abrirla con `pnpm dev`.
  4. En «IA editorial» fija el presupuesto mensual (por defecto 20 USD); al agotarse se bloquea.
- **Publicar en redes**: puedes crear, revisar, aprobar y programar publicaciones, pero sin el *worker*
  en marcha nada se ejecuta (quedan «Programadas»). Para YouTube además hace falta tu proyecto de
  Google Cloud: pasos en `docs/INTEGRATIONS.md`. Instagram, Facebook y TikTok son asistidas.
- **Analíticas e ingresos**: fases siguientes (ver `ROADMAP.md`).

## Recomendado: verificación en dos pasos

En **Configuración → Verificación en dos pasos** pulsa «Activar», escanea el QR con tu app de autenticación
y escribe el código. Desde entonces, al entrar te pedirá también el código de 6 dígitos.

## Más adelante: Vercel

Cuando quieras usar la app desde cualquier sitio (móvil incluido), se publicará en
Vercel con su plan gratuito. Esa guía se preparará en su momento.
