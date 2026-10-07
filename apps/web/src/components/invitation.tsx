"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError, session } from "@/lib/api";
import type { User } from "@/lib/types";
import { Button } from "./ui/button";
import { Card, Header, Loading, Message } from "./common";

type Invite = {
  state: string;
  type?: "PATIENT" | "BETA";
  email?: string;
  hasAccount?: boolean;
  senderName?: string | null;
  expiresAt?: string;
};
const states: Record<string, [string, string]> = {
  INVALID: [
    "Não foi possível validar este convite.",
    "Confira o link recebido ou solicite um novo convite.",
  ],
  EXPIRED: [
    "Este convite não está mais disponível.",
    "O período de validade deste convite terminou. Solicite um novo convite para continuar.",
  ],
  ACCEPTED: [
    "Este convite já foi utilizado.",
    "Entre na sua conta para acessar o Acolira.",
  ],
  CANCELED: [
    "Este convite foi cancelado.",
    "Entre em contato com quem enviou o convite.",
  ],
  BETA_ENDED: [
    "Este programa beta foi encerrado.",
    "Entre em contato com o Acolira para saber mais.",
  ],
  ROLE_MISMATCH: [
    "Esta conta não é compatível com o convite.",
    "Use uma conta do perfil indicado no convite ou solicite orientação a quem enviou.",
  ],
  ACCOUNT_SUSPENDED: [
    "Esta conta está indisponível.",
    "Procure o suporte do Acolira para continuar.",
  ],
  UNAVAILABLE: [
    "Este convite está indisponível.",
    "Entre em contato com quem enviou o convite.",
  ],
  TEMPORARY: [
    "Não foi possível continuar agora.",
    "Tente novamente em alguns instantes.",
  ],
};
export function Invitation({
  user,
  onComplete,
}: {
  user: User | null;
  onComplete: () => Promise<void>;
}) {
  const router = useRouter();
  const [token, setToken] = useState(""),
    [invite, setInvite] = useState<Invite | null>(null),
    [actor, setActor] = useState(user),
    [mode, setMode] = useState<"intro" | "register" | "login">("intro"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function resolve(value: string) {
    try {
      setInvite(
        await api<Invite>("/invitations/resolve", "POST", { token: value }),
      );
    } catch {
      setInvite({ state: "TEMPORARY" });
    }
  }
  useEffect(() => {
    const url = new URL(window.location.href);
    const value =
      url.searchParams.get("token") ||
      new URLSearchParams(url.hash.slice(1)).get("token") ||
      "";
    // Query tokens are never propagated to login, navigation, storage or analytics.
    window.history.replaceState(
      null,
      "",
      url.pathname + (value ? "#token=" + encodeURIComponent(value) : ""),
    );
    queueMicrotask(() => {
      setToken(value);
      if (/^[A-Za-z0-9_-]{43}$/.test(value)) void resolve(value);
      else setInvite({ state: "INVALID" });
    });
  }, []);
  const beta = invite?.type === "BETA";
  const expectedRole = beta ? "PSYCHOLOGIST" : "PATIENT";
  const mismatch = Boolean(
    actor &&
    invite?.email &&
    actor.email.toLowerCase() !== invite.email.toLowerCase(),
  );
  async function accept() {
    await api("/invitations/redeem", "POST", { token });
    setToken("");
    window.history.replaceState(null, "", window.location.pathname);
    await onComplete();
    router.replace("/app");
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError("");
    try {
      if (mode === "register") {
        await session({
          action: "register-invitation",
          token,
          displayName: data.get("displayName"),
          password: data.get("password"),
        });
        setToken("");
        window.history.replaceState(null, "", window.location.pathname);
        await onComplete();
        router.replace("/app");
      } else if (mode === "login") {
        await session({
          action: "login",
          email: invite?.email,
          password: data.get("password"),
        });
        const current = await api<User>("/me");
        setActor(current);
        setMode("intro");
        if (
          current.email.toLowerCase() !== invite?.email?.toLowerCase() ||
          current.role !== expectedRole
        )
          throw new ApiError("INVITATION_ROLE_MISMATCH", 403);
        await accept();
      } else await accept();
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "";
      const state = code.replace(/^INVITATION_/, "");
      if (states[state]) setInvite({ state });
      else if (code === "INVITATION_LOGIN_REQUIRED") {
        setMode("login");
        setError("Entre com sua conta para aceitar este convite.");
      } else
        setError(
          code === "INVITATION_EMAIL_MISMATCH"
            ? "Este convite foi enviado para outro endereço de e-mail."
            : code === "RELATIONSHIP_ALREADY_ACTIVE"
              ? "Você já possui uma conexão ativa com esta pessoa."
              : code === "PATIENT_LIMIT_REACHED"
                ? "Não foi possível concluir a conexão. Entre em contato com quem enviou o convite."
                : code === "BETA_CHANGE_NOT_ALLOWED"
                  ? "Não é possível ativar o acesso Beta nesta conta. Procure o suporte."
                  : code === "AUTHENTICATION_FAILED"
                    ? "Confira sua senha e tente novamente."
                    : "Não foi possível continuar agora. Tente novamente em alguns instantes.",
        );
    } finally {
      form
        .querySelectorAll<HTMLInputElement>('input[type="password"]')
        .forEach((input) => {
          input.value = "";
        });
      setBusy(false);
    }
  }
  if (!invite) return <Loading />;
  const state = states[invite.state] || states.INVALID!;
  return (
    <main id="conteudo" className="content narrow">
      <Header
        eyebrow={beta ? "PROGRAMA BETA" : "SEU CONVITE"}
        title={
          invite.state === "VALID"
            ? beta
              ? "Seu convite para conhecer o Acolira"
              : "Seu convite para o Acolira"
            : state[0]
        }
        description={
          invite.state === "VALID"
            ? beta
              ? "Você recebeu um convite para participar do programa beta do Acolira."
              : `${invite.senderName || "Um profissional"} convidou você para utilizar um espaço de acompanhamento emocional no Acolira.`
            : state[1]
        }
      />
      <Card>
        {invite.state !== "VALID" ? (
          <div className="stack">
            {invite.state === "TEMPORARY" && (
              <Button onClick={() => void resolve(token)}>
                Tentar novamente
              </Button>
            )}
            <Link href="/entrar">Entrar na conta</Link>
          </div>
        ) : (
          <div className="stack">
            <p>
              {beta
                ? "Durante este período, você poderá conhecer e testar os principais recursos da plataforma e contribuir com a evolução do produto. Acesso Beta sem mensalidade, para até 4 pacientes."
                : "O Acolira é um espaço para registrar como você está se sentindo ao longo dos dias e organizar informações que podem apoiar suas conversas em terapia."}
            </p>
            {!beta && (
              <p className="hint">
                Ao aceitar, os registros a partir do início da conexão ficarão
                disponíveis para {invite.senderName || "o profissional"}.
                Registros anteriores só serão compartilhados com seu
                consentimento, em uma decisão separada em Conexões.
              </p>
            )}
            {error && <Message error>{error}</Message>}
            {mismatch || (actor && actor.role !== expectedRole) ? (
              <>
                <Message>
                  {mismatch
                    ? "Este convite foi enviado para outro endereço de e-mail."
                    : "Esta conta não é compatível com o convite."}{" "}
                  Entre com a conta que recebeu o convite para continuar.
                </Message>
                <Button
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await session({ action: "logout" });
                      setActor(null);
                      setMode("login");
                    } catch {
                      setError(
                        "Não foi possível trocar de conta. Tente novamente.",
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Trocar de conta
                </Button>
              </>
            ) : mode === "intro" && !actor ? (
              <>
                {!invite.hasAccount && (
                  <Button onClick={() => setMode("register")}>
                    {beta ? "Criar conta profissional" : "Criar minha conta"}
                  </Button>
                )}
                <Button
                  variant={invite.hasAccount ? "default" : "outline"}
                  onClick={() => setMode("login")}
                >
                  {invite.hasAccount
                    ? "Entrar e aceitar convite"
                    : "Já tenho uma conta"}
                </Button>
              </>
            ) : (
              <form className="stack" onSubmit={submit}>
                {!actor && (
                  <>
                    <label>
                      E-mail do convite
                      <input
                        type="email"
                        value={invite.email || ""}
                        readOnly
                        autoComplete="username"
                      />
                    </label>
                    {mode === "register" && (
                      <label>
                        Como podemos chamar você?
                        <input
                          name="displayName"
                          required
                          maxLength={100}
                          autoComplete="name"
                        />
                      </label>
                    )}
                    <label>
                      {mode === "register" ? "Crie uma senha" : "Senha"}
                      <input
                        name="password"
                        type="password"
                        required
                        minLength={mode === "register" ? 12 : 1}
                        maxLength={128}
                        autoComplete={
                          mode === "register"
                            ? "new-password"
                            : "current-password"
                        }
                      />
                    </label>
                  </>
                )}
                <Button disabled={busy}>
                  {busy
                    ? "Aguarde…"
                    : mode === "register"
                      ? "Criar conta e aceitar convite"
                      : actor
                        ? "Aceitar convite"
                        : "Entrar e aceitar convite"}
                </Button>
              </form>
            )}
          </div>
        )}
      </Card>
    </main>
  );
}
