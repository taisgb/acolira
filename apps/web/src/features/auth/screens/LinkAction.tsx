"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./LinkAction.module.css";
import Link from "next/link";
import { ArrowRight, CheckCircle2, KeyRound, MailCheck } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { api, ApiError } from "@/lib/api";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card";
import { ErrorText } from "@/shared/lib/error-text";
import { Message } from "@/shared/ui/Message";
import { PasswordResetScreen } from "@/features/auth/screens/PasswordResetScreen";
export function LinkAction({
  kind,
  adminRecovery = false,
  authenticated,
  onChanged,
}: {
  kind: string;
  adminRecovery?: boolean;
  authenticated: boolean;
  onChanged: () => Promise<void>;
}) {
  const [token, setToken] = useState(""),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [tokenReady, setTokenReady] = useState(false);
  useEffect(() => {
    const value =
      new URLSearchParams(window.location.hash.slice(1)).get("token") || "";
    queueMicrotask(() => { setToken(value); setTokenReady(true); });
  }, []);
  const [verificationRejected, setVerificationRejected] = useState(false);
  const [resendNotice, setResendNotice] = useState("");
  const reset = kind === "reset-password";
  async function resendVerification() {
    if (busy) return;
    setBusy(true); setError(""); setResendNotice("");
    try {
      await api("/auth/email-verification/request", "POST");
      setToken("");
      window.history.replaceState(null, "", window.location.pathname);
      setResendNotice("Solicitação recebida. Se o e-mail ainda precisa de confirmação, um novo link será enviado para a conta conectada. Abra o e-mail mais recente: o link vale por 30 minutos e substitui o anterior.");
    } catch (e) { setError(ErrorText(e)); }
    finally { setBusy(false); }
  }
  const titles: Record<string, string> = {
    "verify-email": "Confirmar meu e-mail",
    "accept-invitation": "Aceitar convite",
    "confirm-email-change": "Confirmar novo e-mail",
    "reset-password": "Definir nova senha",
  };
  const descriptions: Record<string, string> = {
    "verify-email": "Confirme o endereço usado na sua conta para manter seu acesso atualizado.",
    "accept-invitation": "Confira o convite antes de concluir o vínculo.",
    "confirm-email-change": "Confirme o novo endereço de e-mail solicitado para sua conta.",
    "reset-password": "Crie uma nova senha para voltar a acessar sua conta.",
  };
  const ActionIcon = reset ? KeyRound : MailCheck;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !token || message || verificationRejected) return;
    setBusy(true);
    setError("");
    try {
      const path = reset
        ? (adminRecovery ? "/admin/auth/password-recovery/confirm" : "/auth/password-recovery/confirm")
        : kind === "verify-email"
          ? "/auth/email-verification/confirm"
          : kind === "confirm-email-change"
            ? "/me/email-change/confirm"
            : "/invitations/accept";
      await api(path, "POST", {
        token,
        ...(reset
          ? { newPassword: new FormData(e.currentTarget).get("newPassword") }
          : {}),
      });
      window.history.replaceState(null, "", window.location.pathname);
      setToken("");
      setMessage(
        reset
          ? "Senha atualizada. Entre novamente usando a nova senha."
          : kind === "confirm-email-change"
            ? "Novo e-mail confirmado. Entre novamente com suas credenciais atualizadas."
            : "E-mail confirmado com sucesso.",
      );
      if (!reset && kind !== "confirm-email-change") await onChanged().catch(() => undefined);
    } catch (e) {
      if (kind === "verify-email" && e instanceof ApiError && ["INVALID_VERIFICATION_TOKEN", "VALIDATION_ERROR"].includes(e.code)) {
        setVerificationRejected(true);
        setError("Este link expirou, já foi utilizado ou não corresponde à conta conectada. Confira se entrou na conta que recebeu o e-mail e use o link mais recente. Se necessário, solicite um novo link abaixo.");
      } else setError(ErrorText(e));
    } finally {
      setBusy(false);
    }
  }
  if (reset) return (
    <PasswordResetScreen
      adminRecovery={adminRecovery}
      token={token}
      tokenReady={tokenReady}
      busy={busy}
      error={error}
      message={message}
      onSubmit={submit}
    />
  );
  return (
    <main id="conteudo" tabIndex={-1} className={withStyles(viewStyles, "content narrow link-action-page")}>
      <section className={withStyles(viewStyles, "link-action-shell")} aria-labelledby="link-action-title">
        <div className={withStyles(viewStyles, "link-action-heading")}>
          <span className={withStyles(viewStyles, "link-action-icon")} aria-hidden="true"><ActionIcon size={22} /></span>
          <div>
            <div className={withStyles(viewStyles, "eyebrow")}>ACOLIRA</div>
            <h1 id="link-action-title">{titles[kind]}</h1>
            <p>{descriptions[kind] || "Confirme a ação para continuar."}</p>
          </div>
        </div>

        <Card className={withStyles(viewStyles, "link-action-card")}>
          {!authenticated && !reset ? (
            <div className={withStyles(viewStyles, "stack link-action-auth-required")}>
              <Message>
                Entre na conta associada a esta solicitação para continuar com segurança.
              </Message>
              <Button asChild>
                <Link href="/entrar">Entrar na conta <ArrowRight aria-hidden="true" /></Link>
              </Button>
            </div>
          ) : (
            <form className={withStyles(viewStyles, "stack link-action-form")} onSubmit={submit}>
              {kind === "accept-invitation" && (
                <p>
                  Ao aceitar, o profissional terá acesso aos registros a partir do início do vínculo. O compartilhamento do histórico anterior depende do seu consentimento.
                </p>
              )}
              {reset && (
                <label>
                  Nova senha
                  <input
                    name="newPassword"
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={128}
                    required
                    placeholder="Pelo menos 12 caracteres"
                    aria-describedby="reset-password-help"
                  />
                  <span id="reset-password-help" className={withStyles(viewStyles, "field-help")}>Use pelo menos 12 caracteres.</span>
                </label>
              )}
              {error && <Message error>{error}</Message>}
              {message ? (
                <div className={withStyles(viewStyles, "link-action-success")} role="status">
                  <span aria-hidden="true"><CheckCircle2 size={22} /></span>
                  <div>
                    <strong>Concluído</strong>
                    <p>{message}</p>
                  </div>
                </div>
              ) : (
                <>
                  <Button disabled={busy || !token || verificationRejected} type="submit">
                    {busy ? "Confirmando…" : titles[kind]}
                  </Button>
                  {!token && !resendNotice && (
                    <Message error>
                      Este link está incompleto ou não contém o código necessário. Abra novamente o link recebido por e-mail.
                    </Message>
                  )}
                </>
              )}
              {resendNotice && <Message>{resendNotice}</Message>}
              {kind === "verify-email" && !message && (verificationRejected || !token) && <Button type="button" disabled={busy || !!resendNotice} onClick={() => void resendVerification()}>Solicitar novo link</Button>}
              {kind === "verify-email" && !message && <Link className={withStyles(viewStyles, "text-link")} href="/app/conta">Conferir minha conta e e-mail</Link>}
              <Link className={withStyles(viewStyles, "text-link")} href={message ? "/entrar" : "/app"}>
                {message ? "Ir para o login" : "Voltar ao meu espaço"}
              </Link>
            </form>
          )}
        </Card>
      </section>
    </main>
  );
}
