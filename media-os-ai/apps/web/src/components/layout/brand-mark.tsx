import { Radio } from "lucide-react";

export function BrandMark() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex size-9 items-center justify-center rounded-lg border border-gold/40 bg-gold/10">
        <Radio className="size-5 text-gold" aria-hidden="true" />
      </span>
      <span className="leading-tight">
        <span className="block text-sm font-bold tracking-[0.12em]">MEDIA OS AI</span>
        <span className="block text-[11px] uppercase tracking-[0.18em] text-muted">Broadcast Control Center</span>
      </span>
    </div>
  );
}
