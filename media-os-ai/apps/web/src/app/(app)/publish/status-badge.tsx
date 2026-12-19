import { PUBLICATION_STATUS_LABELS, type PublicationStatus } from "@media-os/core";
import { Badge } from "@/components/ui/badge";

const TONE: Record<PublicationStatus, "neutral" | "success" | "danger" | "warning" | "info" | "gold"> = {
  draft: "neutral",
  processing: "info",
  pending_review: "warning",
  approved: "info",
  scheduled: "gold",
  publishing: "info",
  published: "success",
  failed: "danger",
  cancelled: "neutral",
  manual_action_required: "warning",
};

export function StatusBadge({ status }: { status: string }) {
  const s = (status in TONE ? status : "draft") as PublicationStatus;
  return <Badge tone={TONE[s]}>{PUBLICATION_STATUS_LABELS[s]}</Badge>;
}
