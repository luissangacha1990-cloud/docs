'use client';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { dateTime, useApi } from '@/lib/hooks';
import { Badge, Empty, ErrorBox, PageHeader } from '@/components/shell';

interface ConvListItem {
  id: string;
  status: 'OPEN' | 'HANDOFF' | 'CLOSED';
  aiPaused: boolean;
  handoffReason: string | null;
  lastMessageAt: string;
  contact: { id: string; name: string | null; waId: string; stage: string };
  messages: Array<{ text: string | null; type: string; direction: string }>;
}
interface Message {
  id: string;
  direction: 'INBOUND' | 'OUTBOUND';
  senderType: 'CONTACT' | 'AI' | 'HUMAN' | 'SYSTEM';
  type: string;
  text: string | null;
  status: string;
  error: string | null;
  createdAt: string;
}
interface ConvDetail extends ConvListItem {
  summary: string | null;
  windowOpen: boolean;
  messages: Message[];
}

const STATUS_LABEL = { OPEN: 'IA activa', HANDOFF: 'Con asesor', CLOSED: 'Cerrada' } as const;
const STATUS_TONE = { OPEN: 'green', HANDOFF: 'amber', CLOSED: 'zinc' } as const;
const SENDER = { CONTACT: 'Cliente', AI: 'IA', HUMAN: 'Asesor', SYSTEM: 'Sistema' } as const;

export default function InboxPage() {
  const [filter, setFilter] = useState<string>('');
  const list = useApi<ConvListItem[]>(`/conversations${filter ? `?status=${filter}` : ''}`, [filter]);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<ConvDetail | null>(null);
  const [reply, setReply] = useState('');
  const [error, setError] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  async function load(id: string) {
    try {
      setDetail(await api<ConvDetail>(`/conversations/${id}`));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    if (!selected) return;
    load(selected);
    const t = setInterval(() => load(selected), 5000);
    return () => clearInterval(t);
  }, [selected]);
  const reloadList = list.reload;
  useEffect(() => {
    const t = setInterval(() => reloadList(), 10000);
    return () => clearInterval(t);
  }, [reloadList]);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [detail?.messages.length]);

  async function action(path: string, body?: object) {
    if (!selected) return;
    try {
      await api(`/conversations/${selected}/${path}`, { method: 'POST', body: body ? JSON.stringify(body) : undefined });
      await load(selected);
      list.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!reply.trim()) return;
    await action('reply', { text: reply.trim() });
    setReply('');
  }

  return (
    <>
      <PageHeader title="Conversaciones" description="Supervisa al agente, responde manualmente o devuelve el control a la IA." />
      <ErrorBox message={error ?? list.error} />
      <div className="grid h-[calc(100vh-12rem)] min-h-[500px] gap-4 lg:grid-cols-[340px_1fr]">
        <div className="card flex min-h-0 flex-col">
          <div className="flex gap-1 border-b border-zinc-200 p-2 dark:border-zinc-800">
            {[['', 'Todas'], ['OPEN', 'IA'], ['HANDOFF', 'Asesor'], ['CLOSED', 'Cerradas']].map(([v, l]) => (
              <button key={v} onClick={() => setFilter(v)} className={`rounded-md px-2 py-1 text-xs ${filter === v ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900' : 'text-zinc-600 dark:text-zinc-400'}`}>{l}</button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {list.data?.length === 0 && <Empty>Aún no hay conversaciones.</Empty>}
            {list.data?.map((c) => (
              <button key={c.id} onClick={() => setSelected(c.id)} className={`block w-full border-b border-zinc-100 px-3 py-3 text-left hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/50 ${selected === c.id ? 'bg-zinc-50 dark:bg-zinc-800/60' : ''}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium">{c.contact.name ?? `+${c.contact.waId}`}</span>
                  <Badge tone={STATUS_TONE[c.status]}>{STATUS_LABEL[c.status]}</Badge>
                </div>
                <div className="mt-1 truncate text-xs text-zinc-500">{c.messages[0]?.text ?? `[${c.messages[0]?.type ?? ''}]`}</div>
                <div className="mt-1 text-[11px] text-zinc-400">{dateTime(c.lastMessageAt)}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="card flex min-h-0 flex-col">
          {!detail ? (
            <Empty>Selecciona una conversación.</Empty>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 p-3 dark:border-zinc-800">
                <div>
                  <div className="font-medium">{detail.contact.name ?? 'Sin nombre'} <span className="text-sm text-zinc-500">+{detail.contact.waId}</span></div>
                  <div className="mt-0.5 flex gap-2">
                    <Badge tone={STATUS_TONE[detail.status]}>{STATUS_LABEL[detail.status]}</Badge>
                    {!detail.windowOpen && <Badge tone="red">Ventana 24 h cerrada · solo plantillas</Badge>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {detail.status === 'OPEN' && <button className="btn-ghost" onClick={() => action('assign')}>Tomar conversación</button>}
                  {detail.status === 'HANDOFF' && <button className="btn-ghost" onClick={() => action('return-to-ai')}>Devolver a la IA</button>}
                  {detail.status !== 'CLOSED' && <button className="btn-ghost" onClick={() => action('close')}>Cerrar</button>}
                </div>
              </div>
              {detail.handoffReason && (
                <div className="border-b border-amber-200 bg-amber-50 px-3 py-2 text-sm dark:border-amber-900 dark:bg-amber-950/40">
                  <strong>Motivo de traspaso:</strong> {detail.handoffReason}
                  {detail.summary && <div className="mt-1 text-zinc-700 dark:text-zinc-300"><strong>Resumen:</strong> {detail.summary}</div>}
                </div>
              )}
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-zinc-50 p-4 dark:bg-zinc-950/40">
                {detail.messages.map((m) => (
                  <div key={m.id} className={`flex ${m.direction === 'OUTBOUND' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm shadow-sm ${m.direction === 'OUTBOUND' ? 'bg-brand-100 text-zinc-900 dark:bg-brand-700/40 dark:text-zinc-100' : 'bg-white dark:bg-zinc-800'}`}>
                      <div className="mb-0.5 text-[11px] font-medium text-zinc-500">{SENDER[m.senderType]}</div>
                      <div className="whitespace-pre-wrap">{m.text ?? `[${m.type}]`}</div>
                      <div className="mt-1 text-right text-[10px] text-zinc-500">
                        {dateTime(m.createdAt)} {m.direction === 'OUTBOUND' && `· ${m.status}`}
                        {m.error && <span className="text-red-600"> · {m.error}</span>}
                      </div>
                    </div>
                  </div>
                ))}
                <div ref={bottom} />
              </div>
              <form onSubmit={send} className="flex gap-2 border-t border-zinc-200 p-3 dark:border-zinc-800">
                <input className="input" placeholder={detail.windowOpen ? 'Escribe una respuesta (pausa a la IA)…' : 'Ventana cerrada: usa una plantilla aprobada'} value={reply} onChange={(e) => setReply(e.target.value)} disabled={!detail.windowOpen || detail.status === 'CLOSED'} />
                <button className="btn-primary" disabled={!reply.trim() || !detail.windowOpen}>Enviar</button>
              </form>
            </>
          )}
        </div>
      </div>
    </>
  );
}
