import { z } from 'zod';

/** Contexto inyectado por el servidor. El modelo nunca elige tenant, contacto ni conversación. */
export interface ToolContext {
  tenantId: string;
  conversationId: string;
  contactId: string;
  timezone: string;
  /** Textos recientes del cliente, para verificar confirmaciones explícitas. */
  recentCustomerTexts: string[];
}

export interface ToolResult {
  ok: boolean;
  data?: unknown;
  error?: string;
  /** Señales para el orquestador (p.ej. la conversación pasó a un humano). */
  signal?: 'handoff';
}

export interface ToolDefinition<S extends z.ZodType = z.ZodType> {
  name: string;
  description: string;
  schema: S;
  /** Modifica datos: se audita y, si requiresConfirmation, exige confirmación literal del cliente. */
  mutates: boolean;
  requiresConfirmation?: boolean;
  run(ctx: ToolContext, input: z.infer<S>): Promise<ToolResult>;
}

export function defineTool<S extends z.ZodType>(def: ToolDefinition<S>): ToolDefinition<S> {
  return def;
}

export const confirmationField = z
  .string()
  .min(1)
  .describe('Respuesta literal del cliente confirmando la acción (copiada de su mensaje).');
