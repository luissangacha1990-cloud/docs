import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";

export const metadata: Metadata = { title: "Inteligencia artificial" };

export default function Page() {
  return <ComingSoon href="/ai" />;
}
