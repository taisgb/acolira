"use client";

import { EntryLayout } from "@/shared/layout/EntryLayout/EntryLayout";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./PasswordResetScreen.module.css";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, Leaf, ShieldCheck } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { Message } from "@/shared/ui/Message";

type ResetScreenProps = {
  adminRecovery?: boolean;
  token: string;
  tokenReady: boolean;
  busy: boolean;
  error: string;
  message: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
};

/** Reuses the general-login visual language; token confirmation remains in LinkAction. */
export function PasswordResetScreen({ adminRecovery = false, token, tokenReady, busy, error, message, onSubmit }: ResetScreenProps) {
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmationVisible, setConfirmationVisible] = useState(false);
  const [mismatch, setMismatch] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const values = new FormData(event.currentTarget);
    const password = values.get("newPassword");
    const confirmation = values.get("passwordConfirmation");
    if (password !== confirmation) {
      event.preventDefault();
      setMismatch("As senhas não coincidem. Confira e tente novamente.");
      return;
    }
    setMismatch("");
    void onSubmit(event);
  }

  return (
    <EntryLayout className={withStyles(viewStyles, "auth-layout auth-layout--general-login auth-layout--password-reset")}>
      <aside className={withStyles(viewStyles, "auth-story")}>
        <Link href="/" className={withStyles(viewStyles, "brand")} aria-label="Acolira — início">
          <Leaf aria-hidden="true" />
          acolira<span>•</span>
        </Link>
        <div className={withStyles(viewStyles, "story-body")}>
          <div className={withStyles(viewStyles, "eyebrow")}>UM ESPAÇO PARA O QUE VOCÊ SENTE</div>
          <h1>Pequenos registros.<br />Novas perspectivas.</h1>
          <p>Entre uma sessão e outra, há uma vida acontecendo. Acolha suas emoções e leve o que importa para a conversa.</p>
          <div className={withStyles(viewStyles, "botanical")} aria-hidden="true"><div /><div /><div /><span /></div>
        </div>
        <div className={withStyles(viewStyles, "story-footer")}><ShieldCheck size={18} aria-hidden="true" /> Cuidado começa com privacidade.</div>
      </aside>
      <main className={withStyles(viewStyles, "auth-main")} id="conteudo" tabIndex={-1}>
        <section className={withStyles(viewStyles, "auth-form")} aria-labelledby="reset-password-title">
          <div className={withStyles(viewStyles, "auth-heading")}>
            <span className={withStyles(viewStyles, "badge")}>NOVA SENHA</span>
            <h2 id="reset-password-title">Crie sua nova senha</h2>
            <p>Defina uma senha para voltar a acessar sua conta com segurança.</p>
          </div>
          {message ? (
            <div className={withStyles(viewStyles, "auth-password-flow-success")} role="status">
              <CheckCircle2 size={24} aria-hidden="true" />
              <div><strong>Senha atualizada</strong><p>{message}</p></div>
              <Button asChild><Link href={adminRecovery ? "/admin/entrar" : "/entrar"}>Entrar na conta <ArrowRight aria-hidden="true" size={16} /></Link></Button>
            </div>
          ) : !tokenReady ? (
            <p className={withStyles(viewStyles, "auth-password-flow-check")} role="status">Verificando link de recuperação…</p>
          ) : !token ? (
            <div className={withStyles(viewStyles, "auth-password-flow-unavailable")}>
              <Message error>Este link está incompleto, expirou ou não contém o código necessário. Abra novamente o e-mail de recuperação ou solicite outro link.</Message>
              <Button asChild><Link href={adminRecovery ? "/admin/recuperar" : "/recuperar"}>Solicitar novo link <ArrowRight aria-hidden="true" size={16} /></Link></Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className={withStyles(viewStyles, "stack auth-fields")} noValidate={false}>
              <div className={withStyles(viewStyles, "auth-password-field")}>
                <label htmlFor="new-password">Nova senha</label>
                <div className={withStyles(viewStyles, "auth-password-control")}>
                  <input id="new-password" name="newPassword" type={passwordVisible ? "text" : "password"} autoComplete="new-password" minLength={12} maxLength={128} required placeholder="Pelo menos 12 caracteres" aria-describedby="new-password-help" />
                  <button type="button" className={withStyles(viewStyles, "auth-password-toggle")} onClick={() => setPasswordVisible((value) => !value)} aria-label={passwordVisible ? "Ocultar nova senha" : "Mostrar nova senha"} aria-pressed={passwordVisible}>
                    {passwordVisible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                  </button>
                </div>
                <span id="new-password-help" className={withStyles(viewStyles, "field-help")}>Use de 12 a 128 caracteres.</span>
              </div>
              <div className={withStyles(viewStyles, "auth-password-field")}>
                <label htmlFor="confirm-new-password">Confirme a nova senha</label>
                <div className={withStyles(viewStyles, "auth-password-control")}>
                  <input id="confirm-new-password" name="passwordConfirmation" type={confirmationVisible ? "text" : "password"} autoComplete="new-password" minLength={12} maxLength={128} required placeholder="Digite novamente sua senha" />
                  <button type="button" className={withStyles(viewStyles, "auth-password-toggle")} onClick={() => setConfirmationVisible((value) => !value)} aria-label={confirmationVisible ? "Ocultar confirmação de senha" : "Mostrar confirmação de senha"} aria-pressed={confirmationVisible}>
                    {confirmationVisible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                  </button>
                </div>
              </div>
              {mismatch && <Message error>{mismatch}</Message>}
              {error && <Message error>{error}</Message>}
              <Button disabled={busy} type="submit">{busy ? "Salvando…" : "Salvar nova senha"} <ArrowRight size={18} aria-hidden="true" /></Button>
            </form>
          )}
          {!message && (
            <div className={withStyles(viewStyles, "auth-switch")}><Link href={adminRecovery ? "/admin/recuperar" : "/recuperar"}><ArrowLeft size={15} aria-hidden="true" /> Solicitar outro link</Link></div>
          )}
          <div className={withStyles(viewStyles, "auth-note")}>Seus dados de acesso são pessoais e não devem ser compartilhados.</div>
        </section>
        <footer>Acolira · Um cuidado que continua.</footer>
      </main>
    </EntryLayout>
  );
}
