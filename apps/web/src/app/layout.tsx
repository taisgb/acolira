import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import localFont from "next/font/local";
import { DM_Sans } from "next/font/google";
import "@/app/globals.css";
import { SkipLink } from "@/shared/accessibility/SkipLink";

// Títulos em Chillax (ITF Free Font License) e texto em DM Sans, ambos hospedados por nós.
const display = localFont({
  src: "./fonts/Chillax-Variable.woff2",
  variable: "--font-display",
  weight: "200 700",
  display: "swap",
});
const body = DM_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-body", display: "swap" });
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
    <html lang="pt-BR" className={`${display.variable} ${body.variable}`}>
      <body>
        <SkipLink />
        {children}
      </body>
    </html>
  );
}
