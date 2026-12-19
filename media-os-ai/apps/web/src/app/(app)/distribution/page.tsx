import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { can, formatInZone, PLATFORM_LABELS, type Platform } from "@media-os/core";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { LoadingBlock, PageHeader } from "@/components/ui/page-header";
import { requireSession } from "@/lib/auth";
import { publishingSetup } from "@/lib/publishing";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { StatusBadge } from "../publish/status-badge";
import { DisconnectAccount } from "./account-controls";

export const metadata: Metadata = { title: "Distribución" };

const OAUTH_MESSAGES: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: "Canal de YouTube conectado." },
  connected_first: { ok: true, text: "Conectado. Tu cuenta tiene varios canales: se conectó el primero que devolvió Google." },
  denied: { ok: false, text: "Cancelaste la autorización en Google." },
  invalid_state: { ok: false, text: "La autorización caducó o no es válida. Vuelve a intentarlo." },
  not_configured: { ok: false, text: "Falta configurar Google OAuth o TOKEN_ENCRYPTION_KEY en el servidor." },
  no_channel: { ok: false, text: "Esa cuenta de Google no tiene canal de YouTube." },
  api_disabled: { ok: false, text: "Google rechazó la petición: activa «YouTube Data API v3» en tu proyecto de Google Cloud." },
  forbidden: { ok: false, text: "Tu rol no permite conectar cuentas." },
  save_failed: { ok: false, text: "No se pudo guardar la conexión." },
  google_error: { ok: false, text: "Google devolvió un error. Revisa la configuración del proyecto y vuelve a intentarlo." },
  invalid_brand: { ok: false, text: "Marca no válida." },
};

const ACCOUNT_STATUS: Record<string, { tone: "success" | "warning" | "danger" | "neutral"; label: string }> = {
  connected: { tone: "success", label: "Conectada" },
  expired: { tone: "warning", label: "Caducada: reconectar" },
  revoked: { tone: "neutral", label: "Desconectada" },
  error: { tone: "danger", label: "Error" },
  pending_review: { tone: "warning", label: "En revisión" },
};

async function DistributionContent({ searchParams }: { searchParams: Promise<{ yt?: string }> }) {
  const [{ yt }, ctx] = await Promise.all([searchParams, requireSession()]);
  const supabase = await createSupabaseServerClient();
  const [brandsRes, accountsRes, targetsRes] = await Promise.all([
    supabase.from("brands").select("id, name").neq("status", "archived").order("position"),
    supabase
      .from("social_accounts")
      .select("id, brand_id, platform, display_name, handle, status, last_error, token_expires_at, created_at")
      .order("created_at"),
    supabase
      .from("publication_targets")
      .select("id, platform, status, scheduled_at, published_at, external_url, last_error, publication:publications (id, title, brand:brands (name))")
      .not("status", "in", "(draft,cancelled)")
      .order("updated_at", { ascending: false })
      .limit(50),
  ]);
  const setup = publishingSetup();
  const canManage = can(ctx.role, "social.manage");
  const tz = ctx.organization.timezone;
  const brands = brandsRes.data ?? [];
  const accounts = accountsRes.data ?? [];
  const msg = yt ? OAUTH_MESSAGES[yt] : undefined;
  const counts = (targetsRes.data ?? []).reduce<Record<string, number>>((acc, t) => {
    acc[t.status] = (acc[t.status] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      {msg ? (
        <p
          role={msg.ok ? "status" : "alert"}
          className={`rounded-lg border px-3 py-2 text-sm ${msg.ok ? "border-success/30 bg-success/10 text-success" : "border-danger/30 bg-danger/10 text-danger"}`}
        >
          {msg.text}
        </p>
      ) : null}

      {ctx.organization.automations_paused ? (
        <p className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
          Interruptor de emergencia activo: el worker no publica nada hasta que lo desactives en Configuración.
        </p>
      ) : null}

      <Card className="space-y-3">
        <CardTitle>Estado de la configuración</CardTitle>
        <ul className="space-y-2 text-sm">
          <li className="flex flex-wrap items-center gap-2">
            {setup.google ? <Badge tone="success">Listo</Badge> : <Badge tone="warning">Pendiente</Badge>}
            Google OAuth (<code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code>, <code>APP_URL</code>)
            {setup.redirectUri ? <span className="text-xs text-muted">· URI de redirección: {setup.redirectUri}</span> : null}
          </li>
          <li className="flex flex-wrap items-center gap-2">
            {setup.cipher ? <Badge tone="success">Listo</Badge> : <Badge tone={setup.cipherInvalid ? "danger" : "warning"}>{setup.cipherInvalid ? "No válida" : "Pendiente"}</Badge>}
            Cifrado de tokens (<code>TOKEN_ENCRYPTION_KEY</code>, 32 bytes en base64)
          </li>
          <li className="text-xs text-muted">
            El worker decide si publica de verdad: <code>PUBLISH_MODE=live</code>. Por defecto (<code>simulate</code>) todo se
            simula y nada llega a las redes. Guía: <code>docs/INTEGRATIONS.md</code>.
          </li>
        </ul>
      </Card>

      <Card className="space-y-4">
        <CardTitle>Cuentas conectadas</CardTitle>
        {accounts.length === 0 ? <p className="text-sm text-muted">Ninguna cuenta conectada todavía.</p> : null}
        <ul className="divide-y divide-border">
          {accounts.map((a) => {
            const s = ACCOUNT_STATUS[a.status] ?? { tone: "neutral" as const, label: a.status };
            return (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-medium">
                    {PLATFORM_LABELS[a.platform as Platform]} · {a.display_name ?? a.handle}
                  </p>
                  <p className="text-xs text-muted">
                    {brands.find((b) => b.id === a.brand_id)?.name ?? "—"}
                    {a.last_error ? ` · ${a.last_error}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge tone={s.tone}>{s.label}</Badge>
                  {canManage && a.status !== "revoked" ? <DisconnectAccount accountId={a.id} platform={a.platform} /> : null}
                </div>
              </li>
            );
          })}
        </ul>
        {canManage ? (
          <div className="space-y-2 border-t border-border pt-4">
            <p className="text-sm font-medium">Conectar un canal de YouTube</p>
            {setup.google && setup.cipher ? (
              <div className="flex flex-wrap gap-2">
                {brands.map((b) => (
                  <Link key={b.id} href={`/api/integrations/youtube/connect?brand=${b.id}`} prefetch={false} className={buttonClasses("secondary")}>
                    {b.name}
                  </Link>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted">Pendiente: primero configura Google OAuth y el cifrado de tokens (ver arriba).</p>
            )}
            <p className="text-xs text-muted">
              Instagram, Facebook y TikTok: publicación asistida (el sistema prepara archivo y textos; publicas desde la app
              oficial). La conexión automática requiere las revisiones de Meta y TikTok.
            </p>
          </div>
        ) : null}
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Destinos recientes</CardTitle>
          <div className="flex flex-wrap gap-2 text-xs">
            {Object.entries(counts).map(([status, n]) => (
              <span key={status} className="flex items-center gap-1">
                <StatusBadge status={status} /> {n}
              </span>
            ))}
          </div>
        </div>
        {(targetsRes.data ?? []).length === 0 ? (
          <p className="mt-3 text-sm text-muted">Aún no hay publicaciones en marcha.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="py-2 pr-3 font-medium">Publicación</th>
                  <th className="py-2 pr-3 font-medium">Red</th>
                  <th className="py-2 pr-3 font-medium">Estado</th>
                  <th className="py-2 pr-3 font-medium">Fecha</th>
                  <th className="py-2 font-medium">Detalle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(targetsRes.data ?? []).map((t) => {
                  const p = t.publication as unknown as { id: string; title: string; brand: { name: string } | null } | null;
                  const when = t.published_at ?? t.scheduled_at;
                  return (
                    <tr key={t.id}>
                      <td className="py-2 pr-3">
                        {p ? (
                          <Link href={`/publish/${p.id}`} className="hover:underline">
                            {p.title}
                          </Link>
                        ) : null}
                        <span className="block text-xs text-muted">{p?.brand?.name}</span>
                      </td>
                      <td className="py-2 pr-3">{PLATFORM_LABELS[t.platform as Platform]}</td>
                      <td className="py-2 pr-3">
                        <StatusBadge status={t.status} />
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap">{when ? formatInZone(when, tz) : "—"}</td>
                      <td className="max-w-xs py-2 text-xs">
                        {t.external_url ? (
                          <a href={t.external_url} target="_blank" rel="noreferrer" className="text-primary underline">
                            Ver publicación
                          </a>
                        ) : (
                          <span className="text-danger">{t.last_error}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

export default function DistributionPage({ searchParams }: PageProps<"/distribution">) {
  return (
    <div className="max-w-6xl">
      <PageHeader title="Distribución" description="Cuentas conectadas, estado por red, enlaces y errores." />
      <Suspense fallback={<LoadingBlock />}>
        <DistributionContent searchParams={searchParams as Promise<{ yt?: string }>} />
      </Suspense>
    </div>
  );
}
