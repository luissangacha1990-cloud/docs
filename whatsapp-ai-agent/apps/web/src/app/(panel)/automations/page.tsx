'use client';
import { FormEvent, useState } from 'react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { Badge, Empty, ErrorBox, PageHeader } from '@/components/shell';

type Action = { type: 'send_text'; text: string } | { type: 'add_tag'; tag: string } | { type: 'create_task'; title: string; dueInHours?: number } | { type: 'pause_ai' };
interface Automation {
  id: string; name: string; trigger: string; active: boolean; timezone: string; maxRunsPerContact: number;
  conditions: { outsideActiveHours?: boolean; insideActiveHours?: boolean; textContains?: string[] };
  activeHours: { from: string; to: string; days: number[] } | null;
  actions: Action[];
  _count: { runs: number };
}
interface Run { id: string; status: string; detail: string | null; createdAt: string }

const TRIGGERS: Record<string, string> = { 'conversation.created': 'Nueva conversación', 'message.inbound': 'Mensaje recibido', 'order.created': 'Pedido creado' };
const describe = (a: Action) =>
  a.type === 'send_text' ? `Enviar: “${a.text.slice(0, 60)}”` : a.type === 'add_tag' ? `Etiquetar: ${a.tag}` : a.type === 'create_task' ? `Tarea: ${a.title}` : 'Pausar la IA';

export default function AutomationsPage() {
  const list = useApi<Automation[]>('/automations');
  const [error, setError] = useState<string | null>(null);
  const [runs, setRuns] = useState<{ id: string; items: Run[] } | null>(null);
  const [form, setForm] = useState({ name: '', trigger: 'conversation.created', when: 'always', from: '09:00', to: '18:00', actionType: 'send_text', value: '', maxRuns: '1' });

  async function toggle(a: Automation) {
    await api(`/automations/${a.id}`, { method: 'PATCH', body: JSON.stringify({ active: !a.active }) }).catch((e) => setError(e.message));
    list.reload();
  }

  async function showRuns(a: Automation) {
    setRuns({ id: a.id, items: await api<Run[]>(`/automations/${a.id}/runs`) });
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    const action: Action =
      form.actionType === 'send_text' ? { type: 'send_text', text: form.value } : form.actionType === 'add_tag' ? { type: 'add_tag', tag: form.value } : form.actionType === 'create_task' ? { type: 'create_task', title: form.value } : { type: 'pause_ai' };
    const timed = form.when !== 'always';
    try {
      await api('/automations', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name,
          trigger: form.trigger,
          conditions: timed ? { [form.when === 'outside' ? 'outsideActiveHours' : 'insideActiveHours']: true } : {},
          activeHours: timed ? { from: form.from, to: form.to, days: [1, 2, 3, 4, 5] } : null,
          actions: [action],
          maxRunsPerContact: Number(form.maxRuns),
        }),
      });
      setForm({ ...form, name: '', value: '' });
      setError(null);
      list.reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  return (
    <>
      <PageHeader title="Automatizaciones" description="Reglas que se ejecutan ante eventos. Los envíos respetan la ventana de 24 h de WhatsApp." />
      <ErrorBox message={error ?? list.error} />
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-3">
          {list.data?.length === 0 && <div className="card"><Empty>Sin automatizaciones.</Empty></div>}
          {list.data?.map((a) => (
            <div key={a.id} className="card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-medium">{a.name}</div>
                  <div className="text-xs text-zinc-500">
                    {TRIGGERS[a.trigger] ?? a.trigger}
                    {a.activeHours && ` · ${a.conditions.outsideActiveHours ? 'fuera' : 'dentro'} de ${a.activeHours.from}–${a.activeHours.to} (${a.timezone})`}
                    {` · máx. ${a.maxRunsPerContact} por contacto · ${a._count.runs} ejecuciones`}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => toggle(a)}>{a.active ? <Badge tone="green">Activa</Badge> : <Badge>Inactiva</Badge>}</button>
                  <button className="text-xs text-brand-700 hover:underline dark:text-brand-500" onClick={() => showRuns(a)}>Historial</button>
                </div>
              </div>
              <ul className="mt-2 list-inside list-disc text-sm text-zinc-700 dark:text-zinc-300">{a.actions.map((x, i) => <li key={i}>{describe(x)}</li>)}</ul>
              {runs?.id === a.id && (
                <div className="mt-3 max-h-48 overflow-y-auto rounded-lg bg-zinc-50 p-2 text-xs dark:bg-zinc-800/50">
                  {runs.items.length === 0 ? 'Sin ejecuciones aún.' : runs.items.map((r) => <div key={r.id}>{new Date(r.createdAt).toLocaleString('es-EC')} · {r.status}{r.detail ? ` · ${r.detail}` : ''}</div>)}
                </div>
              )}
            </div>
          ))}
        </div>
        <form onSubmit={create} className="card h-fit space-y-3 p-5">
          <h2 className="text-sm font-semibold">Nueva automatización</h2>
          <div><label className="label">Nombre</label><input className="input" required value={form.name} onChange={set('name')} /></div>
          <div><label className="label">Cuando</label><select className="input" value={form.trigger} onChange={set('trigger')}>{Object.entries(TRIGGERS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label className="label">Horario</label><select className="input" value={form.when} onChange={set('when')}><option value="always">Siempre</option><option value="outside">Solo fuera de horario</option><option value="inside">Solo en horario</option></select></div>
          {form.when !== 'always' && <div className="grid grid-cols-2 gap-2"><input className="input" value={form.from} onChange={set('from')} /><input className="input" value={form.to} onChange={set('to')} /></div>}
          <div><label className="label">Acción</label><select className="input" value={form.actionType} onChange={set('actionType')}><option value="send_text">Enviar mensaje</option><option value="add_tag">Añadir etiqueta</option><option value="create_task">Crear tarea</option><option value="pause_ai">Pausar la IA</option></select></div>
          {form.actionType !== 'pause_ai' && <div><label className="label">Valor</label><textarea className="input" rows={2} required value={form.value} onChange={set('value')} /></div>}
          <div><label className="label">Máximo de ejecuciones por contacto</label><input className="input" type="number" min={1} value={form.maxRuns} onChange={set('maxRuns')} /></div>
          <button className="btn-primary w-full">Crear</button>
        </form>
      </div>
    </>
  );
}
