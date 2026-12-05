import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { DM_Sans, Outfit } from "next/font/google";
import "@/app/globals.css";
import { SkipLink } from "@/shared/accessibility/SkipLink";
/** Outfit = títulos da interface. DM Sans = texto corrido. Chillax = só lettering da marca. */
const brand = localFont({
  src: "./fonts/Chillax-Variable.woff2",
  variable: "--font-brand",
  weight: "200 700",
  display: "swap",
});
const display = Outfit({
  subsets: ["latin", "latin-ext"],
  variable: "--font-display",
  display: "swap",
});
const body = DM_Sans({
  subsets: ["latin", "latin-ext"],
  variable: "--font-body",
  display: "swap",
});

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
  manifest: "/site.webmanifest",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" className={`${display.variable} ${brand.variable} ${body.variable}`}>
      <body>
        <SkipLink />
        {children}
      </body>
    </html>
  );
}
