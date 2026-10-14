import type { Metadata, Viewport } from "next";
import "./globals.css";
import { SkipLink } from "@/components/skip-link";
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
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR">
      <body>
        <SkipLink />
        {children}
      </body>
    </html>
  );
}
