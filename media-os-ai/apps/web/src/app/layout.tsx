import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "MEDIA OS AI", template: "%s · MEDIA OS AI" },
  description: "Broadcast Control Center — gestión, programación y distribución de contenido multimedia.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#0B0F19",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
