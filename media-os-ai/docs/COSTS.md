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

## Fases siguientes (estimación)

| Concepto | Fase | Costo | Notas |
| --- | --- | --- | --- |
| Supabase Pro | 2 (al subir videos) | ~25 USD/mes | Más almacenamiento y copias diarias. Los videos ocupan mucho: vigilar el uso de Storage y la transferencia |
| Almacenamiento S3-compatible (alternativa) | 2+ | variable | Cloudflare R2 / Backblaze B2 suelen ser más baratos para video |
| FFmpeg | 2 | 0 USD | Código abierto; consume CPU del VPS (puede requerir 4 GB RAM) |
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
