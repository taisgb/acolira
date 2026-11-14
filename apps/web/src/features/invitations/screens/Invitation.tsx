"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./Invitation.module.css";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CircleAlert } from "lucide-react";
import { api, ApiError, session } from "@/lib/api";
import type { PublicProfessionalSpace, User } from "@/lib/types";
import { professionalSlugFromHostname } from "@/features/professional-space/model/professional-space";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card";
import { Header } from "@/shared/ui/Header";
import { Loading } from "@/shared/ui/Loading";
import { Message } from "@/shared/ui/Message";
import { ProfessionalSpacePublicFrame } from "@/features/professional-space/components/ProfessionalSpacePublic";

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

function invitationExpiry(value?: string) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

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
    [error, setError] = useState(""),
    [spaceSlug, setSpaceSlug] = useState<string | null>(null),
    [professionalSpace, setProfessionalSpace] = useState<PublicProfessionalSpace | null>(null),
    [spaceResolved, setSpaceResolved] = useState(false);

  async function resolve(value: string) {
    try {
      setInvite(await api<Invite>("/invitations/resolve", "POST", { token: value }));
    } catch {
      setInvite({ state: "TEMPORARY" });
    }
  }

  useEffect(() => {
    const slug = professionalSlugFromHostname(
      window.location.hostname,
      process.env.NEXT_PUBLIC_SPACE_DOMAIN || "acolira.com.br",
    );
    if (!slug) {
      setSpaceResolved(true);
      return;
    }
    let active = true;
    setSpaceSlug(slug);
    setSpaceResolved(false);
    void api<PublicProfessionalSpace | null>(`/public/professional-spaces/${slug}`)
      .then((value) => {
        if (active) {
          setProfessionalSpace(value);
          setSpaceResolved(true);
        }
      })
      .catch(() => {
        if (active) {
          setProfessionalSpace(null);
          setSpaceResolved(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);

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
  const expiresLabel = invitationExpiry(invite?.expiresAt);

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

  if (!invite || !spaceResolved) return <Loading />;
  const state = states[invite.state] || states.INVALID!;

  const validContent = (
    <div className={withStyles(viewStyles, "stack professional-invitation-content")}>
      <div className={withStyles(viewStyles, "invitation-intro-copy")}>
        <p>
          {beta
            ? "Você recebeu um acesso Beta para conhecer o Acolira como profissional de psicologia. Durante o período, você poderá testar os principais recursos e contribuir com a evolução do produto."
            : `Ao aceitar, você cria um vínculo de acompanhamento com ${invite.senderName || "o profissional que enviou o convite"}.`}
        </p>
        {!beta && (
          <p className={withStyles(viewStyles, "hint")}>
            Registros emocionais feitos a partir do início do vínculo ficam disponíveis para o profissional vinculado. O compartilhamento de registros anteriores é uma decisão separada e depende do seu consentimento.
          </p>
        )}
        {beta && (
          <p className={withStyles(viewStyles, "hint")}>Acesso Beta sem mensalidade, com limite de até 4 pacientes.</p>
        )}
      </div>

      <dl className={withStyles(viewStyles, "invitation-summary")} aria-label="Detalhes do convite">
        {invite.email && (
          <div>
            <dt>Convite enviado para</dt>
            <dd>{invite.email}</dd>
          </div>
        )}
        {!beta && invite.senderName && (
          <div>
            <dt>Profissional</dt>
            <dd>{invite.senderName}</dd>
          </div>
        )}
        {expiresLabel && (
          <div>
            <dt>Validade</dt>
            <dd>Até {expiresLabel}</dd>
          </div>
        )}
      </dl>

      {error && <Message error>{error}</Message>}
      {mismatch || (actor && actor.role !== expectedRole) ? (
        <div className={withStyles(viewStyles, "stack invitation-account-mismatch")}>
          <Message>
            {mismatch
              ? "Você está conectado com outro e-mail. Este convite só pode ser aceito pela conta que o recebeu."
              : "A conta conectada não possui o perfil compatível com este convite."}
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
                setError("Não foi possível trocar de conta. Tente novamente.");
              } finally {
                setBusy(false);
              }
            }}
          >
            Trocar de conta
          </Button>
        </div>
      ) : mode === "intro" && !actor ? (
        <div className={withStyles(viewStyles, "invitation-primary-actions")}>
          {!invite.hasAccount && (
            <Button onClick={() => setMode("register")}>
              {beta ? "Criar conta profissional" : "Criar conta e continuar"}
            </Button>
          )}
          <Button
            variant={invite.hasAccount ? "default" : "outline"}
            onClick={() => setMode("login")}
          >
            {invite.hasAccount ? "Entrar e aceitar convite" : "Já tenho uma conta"}
          </Button>
        </div>
      ) : (
        <form className={withStyles(viewStyles, "stack invitation-form")} onSubmit={submit}>
          {!actor && (
            <>
              <label>
                E-mail do convite
                <input
                  type="email"
                  value={invite.email || ""}
                  readOnly
                  autoComplete="username"
                  aria-describedby="invitation-email-help"
                />
                <span id="invitation-email-help" className={withStyles(viewStyles, "field-help")}>Este endereço é definido pelo convite e não pode ser alterado aqui.</span>
              </label>
              {mode === "register" && (
                <label>
                  Como podemos chamar você?
                  <input
                    name="displayName"
                    required
                    maxLength={100}
                    autoComplete="name"
                    placeholder="Seu nome"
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
                  autoComplete={mode === "register" ? "new-password" : "current-password"}
                  placeholder={mode === "register" ? "Pelo menos 12 caracteres" : "Sua senha"}
                />
                {mode === "register" && <span className={withStyles(viewStyles, "field-help")}>Use pelo menos 12 caracteres.</span>}
              </label>
            </>
          )}
          <div className={withStyles(viewStyles, "invitation-form-actions")}>
            <Button disabled={busy}>
              {busy
                ? "Aguarde…"
                : mode === "register"
                  ? "Criar conta e aceitar convite"
                  : actor
                    ? "Aceitar convite"
                    : "Entrar e aceitar convite"}
            </Button>
            {!actor && mode !== "intro" && (
              <Button type="button" variant="ghost" onClick={() => { setError(""); setMode("intro"); }}>
                Voltar
              </Button>
            )}
          </div>
        </form>
      )}
    </div>
  );

  const useProfessionalFrame = Boolean(
    !beta &&
      professionalSpace &&
      spaceSlug &&
      (invite.state !== "VALID" ||
        !invite.senderName ||
        invite.senderName === professionalSpace.professionalName),
  );

  if (useProfessionalFrame && professionalSpace && spaceSlug) {
    return (
      <ProfessionalSpacePublicFrame space={professionalSpace} slug={spaceSlug}>
        <div className={withStyles(viewStyles, "professional-public-divider")} />
        {invite.state !== "VALID" ? (
          <section className={withStyles(viewStyles, "professional-invitation-state")} aria-labelledby="invitation-state-title">
            <span className={withStyles(viewStyles, "professional-invitation-icon")} aria-hidden="true">
              <CircleAlert size={21} />
            </span>
            <h2 id="invitation-state-title">{state[0]}</h2>
            <p>{state[1]}</p>
            <div className={withStyles(viewStyles, "professional-public-actions")}>
              {invite.state === "TEMPORARY" ? (
                <Button
                  className={withStyles(viewStyles, "professional-public-primary")}
                  onClick={() => void resolve(token)}
                >
                  Tentar novamente <ArrowRight aria-hidden="true" />
                </Button>
              ) : (
                <Button asChild className={withStyles(viewStyles, "professional-public-primary")}>
                  <Link href="/entrar">
                    Entrar na conta <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
              )}
              <Button asChild variant="outline" className={withStyles(viewStyles, "professional-public-secondary")}>
                <Link href="/">
                  <ArrowLeft size={17} aria-hidden="true" /> Voltar para o espaço
                </Link>
              </Button>
            </div>
          </section>
        ) : (
          <section className={withStyles(viewStyles, "professional-invitation-state professional-invitation-valid")}>
            <div className={withStyles(viewStyles, "professional-public-access-label")}>SEU CONVITE</div>
            <h2>Convite para seu espaço de acompanhamento</h2>
            <p>
              {invite.senderName || professionalSpace.professionalName} convidou você para se conectar a este espaço no Acolira.
            </p>
            {validContent}
          </section>
        )}
      </ProfessionalSpacePublicFrame>
    );
  }

  return (
    <main id="conteudo" tabIndex={-1} className={withStyles(viewStyles, "content narrow invitation-page")}>
      <Header
        eyebrow={beta ? "PROGRAMA BETA" : "SEU CONVITE"}
        title={
          invite.state === "VALID"
            ? beta
              ? "Convite para participar do Beta"
              : "Convite para seu acompanhamento"
            : state[0]
        }
        description={
          invite.state === "VALID"
            ? beta
              ? "Confira os detalhes do acesso e continue com a conta profissional que recebeu o convite."
              : `${invite.senderName || "Um profissional"} convidou você para criar ou confirmar um vínculo de acompanhamento no Acolira.`
            : state[1]
        }
      />
      <Card className={withStyles(viewStyles, "invitation-card")}>
        {invite.state !== "VALID" ? (
          <div className={withStyles(viewStyles, "stack invitation-state")}>
            <span className={withStyles(viewStyles, "invitation-state-icon")} aria-hidden="true"><CircleAlert size={22} /></span>
            <div className={withStyles(viewStyles, "invitation-state-actions")}>
              {invite.state === "TEMPORARY" && (
                <Button onClick={() => void resolve(token)}>Tentar novamente</Button>
              )}
              <Button asChild variant={invite.state === "TEMPORARY" ? "outline" : "default"}>
                <Link href="/entrar">Entrar na conta</Link>
              </Button>
            </div>
          </div>
        ) : (
          validContent
        )}
      </Card>
    </main>
  );
}
