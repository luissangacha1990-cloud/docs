'use client';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { money, useApi } from '@/lib/hooks';
import { Badge, ErrorBox, PageHeader } from '@/components/shell';

interface SandboxState {
  aiConfigured: boolean;
  conversation: { id: string; status: string; aiPaused: boolean; handoffReason: string | null; summary: string | null } | null;
  waiting?: boolean;
  messages: Array<{ id: string; direction: 'INBOUND' | 'OUTBOUND'; senderType: 'CONTACT' | 'AI' | 'HUMAN' | 'SYSTEM'; text: string | null; createdAt: string }>;
  toolCalls: Array<{ id: string; toolName: string; status: string; error: string | null; durationMs: number }>;
  orders: Array<{ id: string; code: string; status: string; amountCents: number; currency: string }>;
}

const SENDER: Record<string, string> = { CONTACT: 'Tú (cliente de prueba)', AI: 'Agente IA', HUMAN: 'Equipo', SYSTEM: 'Mensaje automático' };
const REASON: Record<string, string> = {
  ai_disabled: 'la IA no está configurada (falta ANTHROPIC_API_KEY)',
  quota_exceeded: 'se alcanzó el límite mensual de IA del plan',
  customer_request: 'el cliente pidió una persona',
  high_risk: 'tema sensible',
  uncertainty: 'el agente no tenía una respuesta segura',
};

export default function SimulatorPage() {
  const s = useApi<SandboxState>('/sandbox');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const { reload } = s;
  const waiting = s.data?.waiting ?? false;

  // Mientras el agente trabaja, se consulta cada 1,5 s.
  useEffect(() => {
    if (!waiting) return;
    const id = setInterval(() => void reload(), 1500);
    return () => clearInterval(id);
  }, [waiting, reload]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth' });
  }, [s.data?.messages.length, waiting]);

  async function send(e: FormEvent) {
    e.preventDefault();
    const msg = text.trim();
    if (!msg) return;
    setSending(true);
    setError(null);
    try {
      await api('/sandbox/messages', { method: 'POST', body: JSON.stringify({ text: msg }) });
      setText('');
      await reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  async function reset() {
    if (!confirm('¿Borrar esta conversación de prueba y todo lo que creó (pedidos, tickets, tareas de prueba)?')) return;
    try {
      await api('/sandbox/reset', { method: 'POST' });
      await reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const conv = s.data?.conversation;
  return (
    <>
      <PageHeader
        title="Probar agente"
        description="Habla con tu agente como si fueras un cliente. Usa el agente real (Claude, tu catálogo y tu base de conocimiento) pero no envía nada por WhatsApp."
        actions={<button className="btn btn-ghost" onClick={reset} disabled={!conv}>Reiniciar prueba</button>}
      />
      <ErrorBox message={error ?? s.error} />
      {s.data && !s.data.aiConfigured && (
        <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          La IA no está configurada: falta <code>ANTHROPIC_API_KEY</code> en el servidor. Sin ella el agente no inventa respuestas: envía un mensaje de espera y pasa la conversación a una persona.
        </div>
      )}
      <div className="mb-4 rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-2 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
        Modo prueba: cada mensaje consume IA real (cuenta en tu uso del plan). Los pedidos y tickets creados aquí son de prueba, no aparecen en tus listas ni métricas y se borran al reiniciar.
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="card flex h-[65vh] flex-col">
          <div className="flex-1 space-y-3 overflow-y-auto bg-zinc-50 p-4 dark:bg-zinc-950/40">
            {!s.data?.messages.length && <p className="pt-10 text-center text-sm text-zinc-500">Escribe un mensaje como lo haría un cliente, por ejemplo: “Hola, quiero una canción para mi mamá”.</p>}
            {s.data?.messages.map((m) => (
              <div key={m.id} className={`flex ${m.direction === 'INBOUND' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm shadow-sm ${m.direction === 'INBOUND' ? 'bg-brand-100 text-zinc-900 dark:bg-brand-700/40 dark:text-zinc-100' : 'bg-white dark:bg-zinc-800'}`}>
                  <div className="mb-0.5 text-[11px] font-medium text-zinc-500">{SENDER[m.senderType]}</div>
                  <div className="whitespace-pre-wrap">{m.text}</div>
                </div>
              </div>
            ))}
            {waiting && <div className="text-xs text-zinc-500">El agente está escribiendo…</div>}
            <div ref={bottom} />
          </div>
          {conv?.status === 'HANDOFF' && (
            <div className="border-t border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              Conversación transferida a una persona{conv.handoffReason ? `: ${REASON[conv.handoffReason] ?? conv.handoffReason}` : ''}. La IA ya no responde aquí; reinicia la prueba para empezar de nuevo.
            </div>
          )}
          <form onSubmit={send} className="flex gap-2 border-t border-zinc-200 p-3 dark:border-zinc-800">
            <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Escribe como cliente…" maxLength={4096} />
            <button className="btn btn-primary" disabled={sending || !text.trim()}>Enviar</button>
          </form>
        </div>
        <aside className="space-y-4">
          <div className="card p-4">
            <h2 className="mb-2 text-sm font-semibold">Acciones del agente</h2>
            {!s.data?.toolCalls.length ? (
              <p className="text-xs text-zinc-500">Aquí verás las herramientas que use (buscar productos, registrar pedido, transferir…).</p>
            ) : (
              <ul className="space-y-1 text-xs">
                {s.data.toolCalls.map((t) => (
                  <li key={t.id} className="flex items-start justify-between gap-2">
                    <span className="font-mono">{t.toolName}</span>
                    <span className="text-right">
                      <Badge tone={t.status === 'ok' ? 'green' : t.status === 'denied' ? 'amber' : 'red'}>{t.status}</Badge>
                      {t.error && <div className="mt-0.5 text-zinc-500">{t.error}</div>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="card p-4">
            <h2 className="mb-2 text-sm font-semibold">Pedidos de prueba</h2>
            {!s.data?.orders.length ? (
              <p className="text-xs text-zinc-500">Ninguno.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {s.data.orders.map((o) => (
                  <li key={o.id} className="flex justify-between"><span className="font-mono text-xs">{o.code}</span><span>{money(o.amountCents, o.currency)} · {o.status}</span></li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
