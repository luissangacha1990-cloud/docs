"use client";

import { useActionState, type ReactNode } from "react";
import {
  ASPECT_LABELS,
  ASPECT_RATIOS,
  FRAME_MODES,
  FRAME_MODE_LABELS,
  type MediaJobKind,
} from "@media-os/core";
import { Card, CardTitle } from "@/components/ui/card";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialFormState, type FormState } from "@/lib/forms";
import { deleteAsset, enqueueJob, setArchived, updateMetadata } from "../actions";

export function MetadataForm({
  assetId,
  title,
  description,
  tags,
  canEdit,
}: {
  assetId: string;
  title: string | null;
  description: string | null;
  tags: string[];
  canEdit: boolean;
}) {
  const [state, action] = useActionState(updateMetadata.bind(null, assetId), initialFormState);
  const e = state.fieldErrors ?? {};
  return (
    <form action={action}>
      <Card className="space-y-4">
        <CardTitle>Metadatos</CardTitle>
        <fieldset disabled={!canEdit} className="space-y-4">
          <Field label="Título" htmlFor="title" errors={e.title}>
            <Input id="title" name="title" defaultValue={title ?? ""} maxLength={200} />
          </Field>
          <Field label="Descripción" htmlFor="description" errors={e.description}>
            <Textarea id="description" name="description" defaultValue={description ?? ""} maxLength={5000} />
          </Field>
          <Field label="Etiquetas" htmlFor="tags" hint="Separadas por comas. Máximo 30." errors={e.tags}>
            <Input id="tags" name="tags" defaultValue={tags.join(", ")} />
          </Field>
          <FormMessage ok={state.ok} message={state.message} />
          {canEdit ? <SubmitButton>Guardar metadatos</SubmitButton> : null}
        </fieldset>
      </Card>
    </form>
  );
}

function JobForm({
  assetId,
  kind,
  title,
  description,
  submitLabel,
  disabled = false,
  children,
}: {
  assetId: string;
  kind: MediaJobKind;
  title: string;
  description?: ReactNode;
  submitLabel: string;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const [state, action] = useActionState<FormState, FormData>(enqueueJob.bind(null, assetId, kind), initialFormState);
  return (
    <form action={action} className="space-y-3 rounded-lg border border-border bg-bg p-4">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {description ? <p className="mt-0.5 text-xs text-muted">{description}</p> : null}
      </div>
      {children}
      <FormMessage ok={state.ok} message={state.message} />
      {disabled ? null : (
        <SubmitButton variant="secondary" pendingLabel="Encolando…">
          {submitLabel}
        </SubmitButton>
      )}
    </form>
  );
}

export function StudioPanel({
  assetId,
  durationSeconds,
  subtitles,
}: {
  assetId: string;
  durationSeconds: number | null;
  subtitles: { id: string; title: string }[];
}) {
  const max = durationSeconds ?? undefined;
  return (
    <Card className="space-y-4">
      <div>
        <CardTitle>Video Studio</CardTitle>
        <p className="mt-1 text-sm text-muted">
          Cada operación se procesa en segundo plano con FFmpeg; puedes seguir trabajando. Nunca se deforma la imagen.
        </p>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <JobForm
          assetId={assetId}
          kind="variant"
          title="Versión por plataforma"
          description="Ajustar: el video entero con fondo desenfocado. Rellenar: recorte centrado (no es un recorte inteligente)."
          submitLabel="Generar versión"
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="Formato" htmlFor="v-aspect">
              <Select id="v-aspect" name="aspect" defaultValue="9:16">
                {ASPECT_RATIOS.map((a) => (
                  <option key={a} value={a}>
                    {ASPECT_LABELS[a]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Encuadre" htmlFor="v-mode">
              <Select id="v-mode" name="mode" defaultValue="fit">
                {FRAME_MODES.map((m) => (
                  <option key={m} value={m} title={FRAME_MODE_LABELS[m]}>
                    {m === "fit" ? "Ajustar" : "Rellenar"}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </JobForm>

        <JobForm
          assetId={assetId}
          kind="clip"
          title="Recortar fragmento (Short / Reel)"
          description="Crea un video nuevo con el fragmento elegido. La propuesta automática de fragmentos con IA llegará en la Fase 3 y siempre requerirá tu aprobación."
          submitLabel="Crear clip"
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="Inicio (s)" htmlFor="c-start">
              <Input id="c-start" name="start" type="number" min={0} max={max} step="0.1" required defaultValue={0} />
            </Field>
            <Field label="Fin (s)" htmlFor="c-end">
              <Input id="c-end" name="end" type="number" min={0.1} max={max} step="0.1" required defaultValue={Math.min(60, durationSeconds ?? 60)} />
            </Field>
          </div>
          <Field label="Título del clip (opcional)" htmlFor="c-title">
            <Input id="c-title" name="title" maxLength={200} />
          </Field>
        </JobForm>

        <JobForm assetId={assetId} kind="thumbnail" title="Miniatura 1280×720" description="Fotograma del segundo indicado, guardado como miniatura." submitLabel="Crear miniatura">
          <Field label="Segundo" htmlFor="t-at" hint="Vacío = automático.">
            <Input id="t-at" name="at_seconds" type="number" min={0} max={max} step="0.1" />
          </Field>
        </JobForm>

        <JobForm assetId={assetId} kind="extract_audio" title="Extraer audio" description="Crea un archivo de audio nuevo." submitLabel="Extraer audio">
          <Field label="Formato" htmlFor="a-format">
            <Select id="a-format" name="format" defaultValue="mp3">
              <option value="mp3">MP3</option>
              <option value="m4a">M4A (AAC)</option>
            </Select>
          </Field>
        </JobForm>

        <JobForm assetId={assetId} kind="compress" title="Comprimir" description="Reduce el peso. Nunca amplía la resolución." submitLabel="Comprimir">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Altura máxima" htmlFor="z-h">
              <Select id="z-h" name="max_height" defaultValue="1080">
                {[2160, 1440, 1080, 720, 480].map((h) => (
                  <option key={h} value={h}>
                    {h}p
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Calidad (CRF)" htmlFor="z-crf" hint="18 = alta, 35 = ligera">
              <Input id="z-crf" name="crf" type="number" min={18} max={35} step={1} defaultValue={26} required />
            </Field>
          </div>
        </JobForm>

        <JobForm assetId={assetId} kind="convert" title="Convertir formato" submitLabel="Convertir">
          <Field label="Contenedor" htmlFor="k-container">
            <Select id="k-container" name="container" defaultValue="mp4">
              <option value="mp4">MP4 (H.264/AAC)</option>
              <option value="webm">WebM (VP9/Opus)</option>
              <option value="mov">MOV (H.264/AAC)</option>
            </Select>
          </Field>
        </JobForm>

        <JobForm
          assetId={assetId}
          kind="subtitles"
          title="Subtítulos incrustados"
          description={subtitles.length ? "Graba los subtítulos en la imagen." : "Primero sube un archivo .srt o .vtt a la biblioteca."}
          submitLabel="Incrustar subtítulos"
          disabled={!subtitles.length}
        >
          <Field label="Archivo de subtítulos" htmlFor="s-id">
            <Select id="s-id" name="subtitle_asset_id" required disabled={!subtitles.length}>
              {subtitles.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </Select>
          </Field>
        </JobForm>
      </div>
    </Card>
  );
}

export function ArchiveButton({ assetId, archived }: { assetId: string; archived: boolean }) {
  const [state, action] = useActionState(setArchived.bind(null, assetId, !archived), initialFormState);
  return (
    <form action={action} className="space-y-2">
      <SubmitButton variant="secondary" pendingLabel={archived ? "Restaurando…" : "Archivando…"}>
        {archived ? "Restaurar" : "Archivar"}
      </SubmitButton>
      <FormMessage ok={state.ok} message={state.message} />
    </form>
  );
}

export function DeleteForm({ assetId }: { assetId: string }) {
  const [state, action] = useActionState(deleteAsset.bind(null, assetId), initialFormState);
  return (
    <form action={action} className="space-y-3 rounded-lg border border-danger/30 bg-danger/5 p-4">
      <h3 className="text-sm font-semibold text-danger">Eliminar definitivamente</h3>
      <p className="text-xs text-muted">
        Borra el archivo original, su vista previa y sus versiones del almacenamiento. No se puede deshacer. Los archivos
        derivados (clips, audio, miniaturas) se conservan.
      </p>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="confirm" required className="mt-0.5 accent-danger" />
        Entiendo que esta acción es irreversible.
      </label>
      <FormMessage ok={state.ok} message={state.message} />
      <SubmitButton variant="danger" pendingLabel="Eliminando…">
        Eliminar
      </SubmitButton>
    </form>
  );
}
