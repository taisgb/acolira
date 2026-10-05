import type { Metadata } from "next";
import "./globals.css";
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
        <a href="#conteudo" className="skip-link">
          Ir para o conteúdo
        </a>
        {children}
      </body>
    </html>
  );
}
