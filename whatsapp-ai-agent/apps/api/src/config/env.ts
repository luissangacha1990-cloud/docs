import { z } from 'zod';

/**
 * Configuración validada al arrancar. Si falta algo obligatorio el proceso no inicia.
 * Las integraciones externas (Anthropic, Voyage, transcripción) son opcionales en el
 * arranque: si faltan, el adaptador correspondiente queda deshabilitado y lo informa.
 */
const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(3001),
  PUBLIC_BASE_URL: z.string().url().default('http://localhost:3001'),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),

  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default('redis://localhost:6379'),

  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().default(900),
  REFRESH_TTL_DAYS: z.coerce.number().int().default(30),

  // 32 bytes en base64 → AES-256-GCM para tokens de Meta guardados en BD.
  ENCRYPTION_KEY: z.string().refine((v) => Buffer.from(v, 'base64').length === 32, {
    message: 'ENCRYPTION_KEY debe ser 32 bytes codificados en base64 (openssl rand -base64 32)',
  }),

  WHATSAPP_GRAPH_VERSION: z.string().default('v23.0'),
  WHATSAPP_GRAPH_BASE_URL: z.string().url().default('https://graph.facebook.com'),

  ANTHROPIC_API_KEY: z.string().optional(),
  AI_DEFAULT_MODEL: z.string().default('claude-opus-5-5'),
  AI_MAX_TOOL_ITERATIONS: z.coerce.number().int().default(8),
  AI_HISTORY_MESSAGES: z.coerce.number().int().default(30),
  AI_DEBOUNCE_MS: z.coerce.number().int().default(2500),

  VOYAGE_API_KEY: z.string().optional(),
  VOYAGE_MODEL: z.string().default('voyage-3.5'),

  ELEVENLABS_API_KEY: z.string().optional(),

  LOG_LEVEL: z.string().default('info'),
  STORAGE_DIR: z.string().default('./storage'),
});

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | undefined;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  if (cached && source === process.env) return cached;
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Configuración inválida:\n${issues}`);
  }
  if (source === process.env) cached = parsed.data;
  return parsed.data;
}

export function resetEnvCache() {
  cached = undefined;
}
