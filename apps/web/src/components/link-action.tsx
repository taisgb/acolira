"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { Button } from "./ui/button";
import { Card, ErrorText, Header, Message } from "./common";
export function LinkAction({
  kind,
  authenticated,
  onChanged,
}: {
  kind: string;
  authenticated: boolean;
  onChanged: () => Promise<void>;
}) {
  const [token, setToken] = useState(""),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const value =
      new URLSearchParams(window.location.hash.slice(1)).get("token") || "";
    queueMicrotask(() => setToken(value));
  }, []);
  const reset = kind === "reset-password";
  const titles: Record<string, string> = {
    "verify-email": "Confirmar meu e-mail",
    "accept-invitation": "Aceitar convite",
    "confirm-email-change": "Confirmar novo e-mail",
    "reset-password": "Definir nova senha",
  };
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const path = reset
        ? "/auth/password-recovery/confirm"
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
        reset || kind === "confirm-email-change"
          ? "Alteração confirmada. Entre novamente com suas novas credenciais."
          : "Confirmação concluída.",
      );
      if (!reset && kind !== "confirm-email-change") await onChanged();
    } catch (e) {
      setError(ErrorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main id="conteudo" className="content narrow">
      <Header
        eyebrow="ACOLIRA"
        title={titles[kind]}
        description="Revise a ação antes de confirmar."
      />
      <Card>
        {!authenticated && !reset ? (
          <div className="stack">
            <Message>
              Entre na conta associada a esta solicitação. Para confirmar seu
              e-mail, use o endereço que recebeu a mensagem.
            </Message>
            <Button asChild>
              <Link href="/entrar">Entrar na conta</Link>
            </Button>
          </div>
        ) : (
          <form className="stack" onSubmit={submit}>
            {kind === "accept-invitation" && (
              <p>
                Ao aceitar, o profissional terá acesso aos registros a partir do
                início do vínculo. O histórico anterior depende do seu
                consentimento.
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
                />
              </label>
            )}
            {error && <Message error>{error}</Message>}
            {message ? (
              <Message>{message}</Message>
            ) : (
              <>
                <Button disabled={busy || !token} type="submit">
                  {busy ? "Confirmando…" : titles[kind]}
                </Button>
                {!token && (
                  <Message error>
                    Este link está incompleto. Abra o link recebido por e-mail.
                  </Message>
                )}
              </>
            )}
            <Link className="text-link" href="/app">
              Voltar ao meu espaço
            </Link>
          </form>
        )}
      </Card>
    </main>
  );
}
