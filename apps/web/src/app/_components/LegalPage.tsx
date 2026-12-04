import Link from "next/link";
import { Logo } from "@/shared/ui/Logo";

/** Página pública de documento legal. O texto jurídico completo é fornecido pela equipe e entra em `children`. */
export function LegalPage({ title, version, children }: { title: string; version: string; children: React.ReactNode }) {
  return (
    <main id="conteudo" tabIndex={-1} style={{ maxWidth: 720, margin: "0 auto", padding: "40px 24px 64px", color: "var(--ink)" }}>
      <Link href="/entrar" aria-label="Acolira — voltar para entrar"><Logo variant="horizontal" height={28} /></Link>
      <h1 style={{ marginTop: 40 }}>{title}</h1>
      <p style={{ color: "var(--muted)", marginTop: 8 }}>Versão {version}</p>
      <div style={{ marginTop: 24, lineHeight: 1.7 }}>{children}</div>
      <p style={{ marginTop: 32 }}><Link href="/cadastro" style={{ color: "var(--primary)", fontWeight: 600 }}>Voltar ao cadastro</Link></p>
    </main>
  );
}
