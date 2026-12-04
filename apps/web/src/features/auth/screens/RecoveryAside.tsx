import Link from "next/link";
import { Logo } from "@/shared/ui/Logo";

/** Painel verde perene das telas de recuperação: mesmo logo e tipografia do login, sem a lista de registros. */
export function RecoveryAside({ title = "Seu acesso, de volta.", text = "Enviaremos um link seguro para o e-mail da conta. Ele é temporário e deve ser usado só por você." }: { title?: string; text?: string }) {
  return (
    <aside className="auth-story">
      <Link href="/" className="brand" aria-label="Acolira — início">
        <Logo variant="horizontal" tone="paper" height={30} className="auth-logo-paper" />
        <Logo variant="horizontal" height={28} className="auth-logo-green" />
      </Link>
      <div className="story-body">
        <h1>{title}</h1>
        <p>{text}</p>
      </div>
    </aside>
  );
}
