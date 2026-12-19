import { AudioLines, FileText, Film, Image as ImageIcon } from "lucide-react";
import type { MediaKind, MediaStatus } from "@media-os/core";

export function statusTone(status: MediaStatus) {
  switch (status) {
    case "ready":
      return "success" as const;
    case "failed":
      return "danger" as const;
    case "archived":
      return "neutral" as const;
    default:
      return "warning" as const;
  }
}

export function KindIcon({ kind, className = "size-10 text-muted" }: { kind: MediaKind; className?: string }) {
  const Icon = kind === "video" ? Film : kind === "audio" ? AudioLines : kind === "subtitle" ? FileText : ImageIcon;
  return <Icon className={className} aria-hidden="true" />;
}
