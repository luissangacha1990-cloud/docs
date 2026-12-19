import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";

export const metadata: Metadata = { title: "Crear publicación" };

export default function Page() {
  return <ComingSoon href="/publish" />;
}
