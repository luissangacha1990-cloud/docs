'use client';
import { FormEvent, useEffect, useState } from 'react';
import { api, API_URL } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { Badge, ErrorBox, PageHeader } from '@/components/shell';

interface Tenant { id: string; name: string; timezone: string; plan: { code: string; name: string } }
interface Account { id: string; phoneNumberId: string; displayPhone: string | null; active: boolean; verifyToken: string }
interface Agent { id: string; name: string; instructions: string; model: string; effort: string; enabledTools: string[] }

export default function SettingsPage() {
  const tenant = useApi<Tenant>('/tenant');
  const accounts = useApi<Account[]>('/tenant/whatsapp-accounts');
  const agents = useApi<Agent[]>('/tenant/agents');
  const tools = useApi<string[]>('/tenant/tools');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [wa, setWa] = useState({ phoneNumberId: '', wabaId: '', displayPhone: '', accessToken: '', appSecret: '' });
  const [agent, setAgent] = useState<Agent | null>(null);

  useEffect(() => {
    if (agents.data?.[0]) setAgent(agents.data[0]);
  }, [agents.data]);

  async function connect(e: FormEvent) {
    e.preventDefault();
    try {
      await api('/tenant/whatsapp-accounts', { method: 'POST', body: JSON.stringify({ ...wa, wabaId: wa.wabaId || undefined, displayPhone: wa.displayPhone || undefined }) });
      setWa({ phoneNumberId: '', wabaId: '', displayPhone: '', accessToken: '', appSecret: '' });
      setNotice('Número conectado. Configura el webhook en Meta con la URL y el verify token mostrados.');
      accounts.reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function saveAgent(e: FormEvent) {
    e.preventDefault();
    if (!agent) return;
    try {
      await api(`/tenant/agents/${agent.id}`, { method: 'PATCH', body: JSON.stringify({ instructions: agent.instructions, model: agent.model, effort: agent.effort, enabledTools: agent.enabledTools }) });
      setNotice('Agente actualizado.');
      agents.reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const webhookUrl = `${API_URL}/webhooks/whatsapp`;

  return (
    <>
      <PageHeader title="Configuración" description={tenant.data ? `${tenant.data.name} · Plan ${tenant.data.plan.name} · ${tenant.data.timezone}` : undefined} />
      <ErrorBox message={error} />
      {notice && <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300">{notice}</div>}

      <section className="mb-8 grid gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="mb-3 text-sm font-semibold">Números de WhatsApp</h2>
          {accounts.data?.length === 0 && <p className="text-sm text-zinc-500">Aún no hay números conectados.</p>}
          <ul className="space-y-3">
            {accounts.data?.map((a) => (
              <li key={a.id} className="rounded-lg border border-zinc-200 p-3 text-sm dark:border-zinc-800">
                <div className="flex justify-between"><span className="font-medium">{a.displayPhone ?? a.phoneNumberId}</span>{a.active ? <Badge tone="green">Activo</Badge> : <Badge>Inactivo</Badge>}</div>
                <div className="mt-2 space-y-1 text-xs text-zinc-500">
                  <div>Callback URL: <code className="select-all">{webhookUrl}</code></div>
                  <div>Verify token: <code className="select-all">{a.verifyToken}</code></div>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <form onSubmit={connect} className="card space-y-3 p-5">
          <h2 className="text-sm font-semibold">Conectar número (WhatsApp Cloud API)</h2>
          <p className="text-xs text-zinc-500">Datos de Meta for Developers → tu app → WhatsApp → API Setup. El token y el app secret se guardan cifrados y nunca se vuelven a mostrar.</p>
          <div className="grid grid-cols-2 gap-2">
            <div><label className="label">Phone number ID</label><input className="input" required value={wa.phoneNumberId} onChange={(e) => setWa({ ...wa, phoneNumberId: e.target.value })} /></div>
            <div><label className="label">WABA ID</label><input className="input" value={wa.wabaId} onChange={(e) => setWa({ ...wa, wabaId: e.target.value })} /></div>
          </div>
          <div><label className="label">Número visible</label><input className="input" placeholder="+593 ..." value={wa.displayPhone} onChange={(e) => setWa({ ...wa, displayPhone: e.target.value })} /></div>
          <div><label className="label">Access token (System User permanente)</label><input className="input" type="password" required value={wa.accessToken} onChange={(e) => setWa({ ...wa, accessToken: e.target.value })} /></div>
          <div><label className="label">App secret</label><input className="input" type="password" required value={wa.appSecret} onChange={(e) => setWa({ ...wa, appSecret: e.target.value })} /></div>
          <button className="btn-primary w-full">Conectar</button>
        </form>
      </section>

      {agent && (
        <form onSubmit={saveAgent} className="card space-y-4 p-5">
          <h2 className="text-sm font-semibold">Agente de IA: {agent.name}</h2>
          <div>
            <label className="label">Instrucciones de la empresa (tono, proceso, políticas)</label>
            <textarea className="input font-mono text-xs" rows={14} value={agent.instructions} onChange={(e) => setAgent({ ...agent, instructions: e.target.value })} />
            <p className="mt-1 text-xs text-zinc-500">Se añaden debajo de reglas de plataforma no editables (no inventar precios, confirmar acciones, transferir cuando corresponde, protección contra manipulación).</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label">Modelo</label><select className="input" value={agent.model} onChange={(e) => setAgent({ ...agent, model: e.target.value })}><option value="claude-opus-5-5">Claude Opus 5.5</option><option value="claude-sonnet-5-5">Claude Sonnet 5.5</option><option value="claude-haiku-5-5">Claude Haiku 5.5</option></select></div>
            <div><label className="label">Esfuerzo de razonamiento</label><select className="input" value={agent.effort} onChange={(e) => setAgent({ ...agent, effort: e.target.value })}><option value="low">Bajo (más rápido)</option><option value="medium">Medio</option><option value="high">Alto</option></select></div>
          </div>
          <div>
            <label className="label">Herramientas permitidas</label>
            <div className="grid gap-1 sm:grid-cols-3">
              {tools.data?.map((t) => (
                <label key={t} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={agent.enabledTools.includes(t)} onChange={(e) => setAgent({ ...agent, enabledTools: e.target.checked ? [...agent.enabledTools, t] : agent.enabledTools.filter((x) => x !== t) })} />
                  <code className="text-xs">{t}</code>
                </label>
              ))}
            </div>
          </div>
          <button className="btn-primary">Guardar agente</button>
        </form>
      )}
    </>
  );
}
