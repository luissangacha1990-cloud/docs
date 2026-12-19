# Costos

> No se ha activado ningún servicio de pago. Los precios son orientativos: **verifica la tarifa vigente**
> antes de contratar. Cualquier servicio de pago requiere tu aprobación explícita.

## Fase 1 (lo construido)

| Servicio | Opción | Costo mensual aproximado |
| --- | --- | --- |
| Supabase | Plan Free (2 proyectos, base de datos pequeña, pausa por inactividad) | 0 USD |
| Hosting del panel | VPS económico 1–2 GB RAM (Hetzner, DigitalOcean, Contabo…) | 4–12 USD |
| Dominio + HTTPS | Dominio propio; certificado gratis con Caddy/Let's Encrypt | ~1 USD (prorrateado) |
| **Total** | | **≈ 5–13 USD/mes** |

Se puede empezar en 0 USD ejecutando el panel en local contra Supabase Free.

## Fase 2 (lo construido)

Sin servicios nuevos de pago. El worker con FFmpeg corre en el mismo VPS.

| Concepto | Notas |
| --- | --- |
| Supabase Storage Free | 1 GB de almacenamiento y archivos de hasta 50 MB. Por eso la cuota por defecto es 1 GB y `MEDIA_MAX_UPLOAD_MB=50`. Las versiones generadas también ocupan cuota |
| CPU del VPS | Codificar video es intensivo: con 1–2 GB de RAM, usa `WORKER_CONCURRENCY=1`. Para videos largos en 1080p, conviene un VPS de 4 GB / 2 vCPU (≈ 8–25 USD/mes) |
| Disco del VPS | El worker necesita espacio temporal de ~3× el tamaño del video que procesa (volumen `worker-tmp`) |

## Fases siguientes (estimación)

| Concepto | Fase | Costo | Notas |
| --- | --- | --- | --- |
| Supabase Pro | cuando 1 GB / 50 MB por archivo se quede corto | ~25 USD/mes | Más almacenamiento y copias diarias. Los videos ocupan mucho: vigilar el uso de Storage y la transferencia |
| Almacenamiento S3-compatible (alternativa) | 2+ | variable | Cloudflare R2 / Backblaze B2 suelen ser más baratos para video |
| IA (OpenAI / Anthropic) | 3 | por uso | Textos cortos (títulos, descripciones): céntimos por publicación con modelos económicos. Se registrará cada llamada en `ai_generations` con presupuesto mensual y alertas |
| YouTube Data API | 4 | 0 USD | Gratuita con cuota diaria |
| Meta / TikTok APIs | 4+ | 0 USD | Gratuitas; requieren revisiones |
| Redis | 4 (si se justifica) | 0 USD | Autoalojado en el mismo VPS |
| n8n | 5 | 0 USD | Autoalojado (licencia Sustainable Use); n8n Cloud es de pago |

## Control de costos previsto (Fase 3)

- Presupuesto mensual por organización (y opcionalmente por marca) para IA.
- Alertas al 50 %, 80 % y 100 %; al 100 % la generación con IA se bloquea hasta que lo autorices.
- Panel con consumo de tokens, costo por proveedor/modelo/marca, almacenamiento y trabajos de video.
- Los gastos registrados alimentan `expense_records` (categoría `ai`, `storage`, `processing`…).
