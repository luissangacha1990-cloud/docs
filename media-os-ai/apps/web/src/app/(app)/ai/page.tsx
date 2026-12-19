import type { Metadata } from "next";
import { Suspense } from "react";
import { AI_MODELS, isAiModelId } from "@media-os/ai";
import { can, formatInZone } from "@media-os/core";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { LoadingBlock, PageHeader } from "@/components/ui/page-header";
import { getAiProvider, getAiUsage } from "@/lib/ai";
import { requireSession } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { BudgetForm, PackForm, TranslateForm, type AssetOption, type BrandOption } from "./ai-forms";

export const metadata: Metadata = { title: "Inteligencia artificial" };

const TASK_LABELS: Record<string, string> = { pack: "Paquete", translation: "Traducción", shorts: "Shorts" };

async function AiContent() {
  const ctx = await requireSession();
  const supabase = await createSupabaseServerClient();
  const provider = getAiProvider();
  const [usage, brandsRes, assetsRes, historyRes] = await Promise.all([
    getAiUsage(supabase, ctx.organization.id),
    supabase.from("brands").select("id, name, audience").neq("status", "archived").order("position"),
    supabase
      .from("media_assets")
      .select("id, brand_id, title, description, original_filename, duration_seconds, tags")
      .eq("kind", "video")
      .in("status", ["ready", "uploaded"])
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("ai_generations")
      .select("id, task, status, model, cost_usd, created_at, error, brand:brands (name)")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  const brands: BrandOption[] = (brandsRes.data ?? []).map((b) => ({ id: b.id, name: b.name, audience: b.audience }));
  const assets: AssetOption[] = (assetsRes.data ?? []).map((a) => ({
    id: a.id,
    brandId: a.brand_id,
    label: a.title || a.original_filename,
    context: [
      `Título: ${a.title || a.original_filename}`,
      a.description ? `Descripción: ${a.description}` : null,
      a.duration_seconds ? `Duración: ${Math.round(Number(a.duration_seconds))} segundos` : null,
      (a.tags as string[] | null)?.length ? `Etiquetas: ${(a.tags as string[]).join(", ")}` : null,
    ]
      .filter(Boolean)
      .join("\n"),
  }));

  const canGenerate = can(ctx.role, "ai.generate");
  const isDemo = provider.name === "demo";
  const exhausted = !isDemo && (usage.budget_usd <= 0 || usage.spent_usd >= usage.budget_usd);
  const percent = usage.budget_usd > 0 ? Math.min(100, (usage.spent_usd / usage.budget_usd) * 100) : 100;
  const modelLabel = isAiModelId(provider.model) ? AI_MODELS[provider.model].label : provider.model;
  const tz = ctx.organization.timezone;

  return (
    <div className="space-y-6">
      {isDemo ? (
        <div role="status" className="rounded-xl border border-warning/30 bg-warning/10 p-4 text-sm text-warning">
          <strong>Modo demostración.</strong> No hay un proveedor de IA configurado en el servidor, así que los resultados son ejemplos
          marcados como [DEMO], no generados por una IA. Para activarla, añade <code>ANTHROPIC_API_KEY</code> en{" "}
          <code>apps/web/.env.local</code> (consulta <code>docs/INSTALACION-LOCAL.md</code>) y reinicia la app.
        </div>
      ) : null}

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div>
            <CardTitle>Consumo de este mes</CardTitle>
            <p className="mt-2 text-2xl font-semibold">
              {usage.spent_usd.toFixed(2)} <span className="text-base text-muted">/ {usage.budget_usd.toFixed(2)} USD</span>
            </p>
            <div className="mt-2 h-2 w-64 max-w-full overflow-hidden rounded-full bg-bg" aria-hidden>
              <div className={`h-full ${percent >= 100 ? "bg-danger" : percent >= 80 ? "bg-warning" : "bg-primary"}`} style={{ width: `${percent}%` }} />
            </div>
            <p className="mt-2 text-xs text-muted">
              {usage.generations} generaciones · Proveedor: {isDemo ? "demostración" : `Anthropic (${modelLabel})`}
            </p>
            {exhausted ? <p className="mt-2 text-sm text-danger">La IA está pausada: presupuesto agotado o en 0.</p> : null}
          </div>
          <BudgetForm budget={usage.budget_usd} canEdit={can(ctx.role, "organization.update")} />
        </div>
      </Card>

      {!canGenerate ? <p className="text-sm text-muted">Tu rol puede ver el historial, pero no generar contenido.</p> : null}
      {brands.length ? (
        <>
          <PackForm brands={brands} assets={assets} disabled={!canGenerate || exhausted} />
          <TranslateForm brands={brands} disabled={!canGenerate || exhausted} />
        </>
      ) : (
        <p className="text-sm text-muted">Crea una marca para empezar.</p>
      )}

      <Card>
        <CardTitle>Historial reciente</CardTitle>
        {historyRes.data?.length ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="py-2 pr-4 font-medium">Fecha</th>
                  <th className="py-2 pr-4 font-medium">Marca</th>
                  <th className="py-2 pr-4 font-medium">Tarea</th>
                  <th className="py-2 pr-4 font-medium">Modelo</th>
                  <th className="py-2 pr-4 font-medium">Costo</th>
                  <th className="py-2 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody>
                {historyRes.data.map((g) => (
                  <tr key={g.id} className="border-t border-border">
                    <td className="py-2 pr-4 whitespace-nowrap">{formatInZone(g.created_at, tz)}</td>
                    <td className="py-2 pr-4">{(g.brand as unknown as { name: string } | null)?.name ?? "—"}</td>
                    <td className="py-2 pr-4">{TASK_LABELS[g.task] ?? g.task}</td>
                    <td className="py-2 pr-4">{g.model === "demo" ? <Badge tone="warning">demo</Badge> : g.model}</td>
                    <td className="py-2 pr-4">{Number(g.cost_usd).toFixed(4)} USD</td>
                    <td className="py-2" title={g.error ?? undefined}>
                      {g.status === "succeeded" ? <Badge tone="success">Correcto</Badge> : <Badge tone="danger">Error</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted">Todavía no hay generaciones.</p>
        )}
      </Card>
    </div>
  );
}

export default function AiPage() {
  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Inteligencia artificial"
        description="Textos para cada red con la identidad de cada marca. Todo se revisa y edita antes de publicar."
      />
      <Suspense fallback={<LoadingBlock />}>
        <AiContent />
      </Suspense>
    </div>
  );
}
