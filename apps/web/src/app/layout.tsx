import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import "@/app/globals.css";
import { SkipLink } from "@/shared/accessibility/SkipLink";
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: "Acolira · Seu espaço de cuidado",
  description:
    "Registre emoções e acompanhe sua jornada com cuidado e privacidade.",
  robots: { index: false, follow: false },
};
export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Renderização dinâmica: o nonce da CSP (src/proxy.ts) é por requisição.
  await connection();
  return (
    <html lang="pt-BR">
      <body>
        <SkipLink />
        {children}
      </body>
    </html>
  );
}
