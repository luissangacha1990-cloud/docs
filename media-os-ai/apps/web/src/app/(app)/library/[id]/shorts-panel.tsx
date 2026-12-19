"use client";

import { useActionState } from "react";
import { Scissors, Sparkles } from "lucide-react";
import { formatDuration } from "@media-os/core";
import type { ShortSegment } from "@media-os/ai";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { Field, FormMessage, Select } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialFormState } from "@/lib/forms";
import { proposeShortsAction, type ShortsState } from "../../ai/actions";
import { enqueueJob } from "../actions";

function SegmentRow({ assetId, segment }: { assetId: string; segment: ShortSegment }) {
  const [state, action] = useActionState(enqueueJob.bind(null, assetId, "clip"), initialFormState);
  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-medium">{segment.title}</p>
          <p className="text-xs text-muted">
            {formatDuration(segment.start_seconds)} → {formatDuration(segment.end_seconds)} ·{" "}
            {Math.round(segment.end_seconds - segment.start_seconds)} s
          </p>
        </div>
        {state.ok ? (
          <Badge tone="success">Clip en cola</Badge>
        ) : (
          <form action={action}>
            <input type="hidden" name="start" value={segment.start_seconds} />
            <input type="hidden" name="end" value={segment.end_seconds} />
            <input type="hidden" name="title" value={segment.title.slice(0, 200)} />
            <SubmitButton variant="secondary" pendingLabel="Encolando…">
              <Scissors className="size-4" aria-hidden /> Aprobar y crear clip
            </SubmitButton>
          </form>
        )}
      </div>
      <p className="text-xs text-muted">
        <strong className="text-fg">Gancho:</strong> {segment.hook} · <strong className="text-fg">Por qué:</strong> {segment.reason}
      </p>
      <FormMessage ok={state.ok} message={state.ok ? undefined : state.message} />
    </li>
  );
}

export function ShortsPanel({ assetId, subtitles }: { assetId: string; subtitles: { id: string; title: string }[] }) {
  const [state, action] = useActionState<ShortsState, FormData>(proposeShortsAction.bind(null, assetId), initialFormState);
  return (
    <Card className="space-y-4">
      <CardTitle className="flex items-center gap-2">
        <Sparkles className="size-4 text-gold" aria-hidden /> Proponer Shorts con IA
      </CardTitle>
      {subtitles.length ? (
        <form action={action} className="flex flex-wrap items-end gap-3">
          <Field label="Subtítulos del vídeo (SRT/VTT)" htmlFor="subtitle_asset_id" errors={state.fieldErrors?.subtitle_asset_id}>
            <Select id="subtitle_asset_id" name="subtitle_asset_id">
              {subtitles.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Máximo de propuestas" htmlFor="max_segments">
            <Select id="max_segments" name="max_segments" defaultValue="5">
              {[3, 5, 8, 10].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          </Field>
          <SubmitButton pendingLabel="Analizando…" className="mb-0.5">
            Proponer fragmentos
          </SubmitButton>
        </form>
      ) : (
        <p className="text-sm text-muted">
          Sube a la biblioteca un archivo de subtítulos (SRT o VTT) de esta misma marca para que la IA pueda leer el contenido del vídeo.
        </p>
      )}
      <FormMessage ok={state.ok} message={state.message} />
      {state.segments ? (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2 text-xs text-muted">
            {state.meta?.demo ? <Badge tone="warning">Demostración: no lo generó una IA</Badge> : <Badge tone="info">{state.meta?.model}</Badge>}
            {state.meta && !state.meta.demo ? <span>Costo: {state.meta.costUsd.toFixed(4)} USD</span> : null}
            {state.discarded ? <span>{state.discarded} propuestas descartadas por tiempos no válidos.</span> : null}
          </div>
          {state.segments.length ? (
            <ul className="divide-y divide-border text-sm">
              {state.segments.map((s) => (
                <SegmentRow key={`${s.start_seconds}-${s.end_seconds}`} assetId={assetId} segment={s} />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">La IA no encontró fragmentos adecuados.</p>
          )}
          {state.notes ? <p className="text-xs text-muted">{state.notes}</p> : null}
          <p className="text-xs text-muted">Nada se crea sin tu aprobación: cada clip se encola sólo al pulsar su botón.</p>
        </div>
      ) : null}
    </Card>
  );
}
