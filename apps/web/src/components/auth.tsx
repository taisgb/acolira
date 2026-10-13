"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Leaf, ShieldCheck } from "lucide-react";
import { api, session } from "@/lib/api";
import type { PublicProfessionalSpace } from "@/lib/types";
import { accentForTheme, professionalSlugFromHostname } from "@/lib/professional-space";
import { Button } from "./ui/button";
import { ErrorText, Loading, Message } from "./common";
import { ProfessionalSpacePublicFrame } from "./professional-space-public";

export function Auth({
  mode = "login",
  onLogin,
}: {
  mode?: string;
  onLogin: () => Promise<void>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [inviteHelp, setInviteHelp] = useState(false),
    [professionalSpace, setProfessionalSpace] = useState<PublicProfessionalSpace | null>(null),
    [spaceSlug, setSpaceSlug] = useState<string | null>(null),
    [spaceResolved, setSpaceResolved] = useState(false);
  const register = mode === "cadastro",
    recovery = mode === "recuperar",
    admin = mode === "admin";
  const authCopy = admin
    ? {
        eyebrow: "ACESSO ADMINISTRATIVO",
        title: "Administração",
        description: "Entre com sua conta administrativa e confirme o código de autenticação.",
      }
    : register
      ? {
          eyebrow: "CRIAR CONTA",
          title: "Crie seu acesso ao Acolira",
          description: "Leva apenas alguns minutos. Seus dados de acesso ficam vinculados ao perfil escolhido abaixo.",
        }
      : recovery
        ? {
            eyebrow: "RECUPERAR ACESSO",
            title: "Redefina sua senha",
            description: "Informe seu e-mail. Se a conta estiver elegível, enviaremos as instruções para continuar.",
          }
        : {
            eyebrow: "ENTRAR",
            title: "Acesse sua conta",
            description: "Continue seu acompanhamento ou acesse seu espaço profissional.",
          };

  useEffect(() => {
    if (admin) return;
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
  }, [admin]);

  const authStyle = professionalSpace
    ? ({ "--primary": accentForTheme(professionalSpace.accentTheme) } as CSSProperties)
    : undefined;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    setMessage("");
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      if (register) {
        await api("/auth/register", "POST", data);
        form.reset();
        router.replace("/entrar?cadastro=recebido");
      } else if (recovery) {
        await api("/auth/password-recovery/request", "POST", {
          email: data.email,
        });
        setMessage(
          "Se houver uma conta elegível, você receberá as instruções por e-mail.",
        );
      } else {
        await session({ action: admin ? "admin-login" : "login", ...data });
        await onLogin();
        router.replace(admin ? "/admin" : "/app");
      }
    } catch (e) {
      setError(ErrorText(e));
    } finally {
      setBusy(false);
    }
  }

  if (!spaceResolved && !admin) {
    return (
      <div className="professional-public-loading">
        <Loading variant="content" />
      </div>
    );
  }

  const professionalAccess =
    Boolean(professionalSpace && spaceSlug) && !register && !recovery && !admin;

  if (professionalAccess && professionalSpace && spaceSlug) {
    if (pathname === "/") {
      return (
        <ProfessionalSpacePublicFrame
          space={professionalSpace}
          slug={spaceSlug}
          showWelcome
          showLinks
        >
          <div className="professional-public-actions">
            <Button asChild className="professional-public-primary">
              <Link href="/entrar">
                Entrar no meu espaço <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="professional-public-secondary"
              onClick={() => setInviteHelp((current) => !current)}
              aria-expanded={inviteHelp}
              aria-controls="professional-invite-help"
            >
              Recebi um convite
            </Button>
            {inviteHelp && (
              <div
                id="professional-invite-help"
                className="professional-public-invite-help"
                role="status"
              >
                <strong>Abra o link que recebeu por e-mail.</strong>
                <span>
                  Por segurança, cada convite possui um endereço único e temporário para
                  criar ou confirmar seu vínculo com {professionalSpace.professionalName}.
                </span>
              </div>
            )}
          </div>
        </ProfessionalSpacePublicFrame>
      );
    }

    return (
      <ProfessionalSpacePublicFrame space={professionalSpace} slug={spaceSlug}>
        <div className="professional-public-divider" />
        <section className="professional-public-access" aria-labelledby="professional-access-title">
          <span className="professional-public-access-label">ACESSO AO ESPAÇO</span>
          <h2 id="professional-access-title">Acesse seu espaço</h2>
          <p>Entre com sua conta para continuar seu acompanhamento com segurança.</p>

          {searchParams.get("cadastro") === "recebido" && (
            <Message>
              Solicitação de cadastro recebida. Entre com seu e-mail e senha para continuar.
            </Message>
          )}

          <form id="acesso" onSubmit={submit} className="stack professional-public-login-form">
            <label>
              E-mail
              <input
                name="email"
                type="email"
                required
                autoComplete="email"
                placeholder="voce@exemplo.com"
              />
            </label>
            <label>
              Senha
              <input
                name="password"
                type="password"
                required
                minLength={1}
                maxLength={128}
                autoComplete="current-password"
                placeholder="Sua senha"
              />
            </label>
            <Link className="text-link align-right" href="/recuperar">
              Esqueci minha senha
            </Link>
            {error && <Message error>{error}</Message>}
            <Button disabled={busy} type="submit" className="professional-public-primary">
              {busy ? "Aguarde…" : "Entrar na conta"}
              <ArrowRight aria-hidden="true" />
            </Button>
          </form>

          <Link className="professional-public-back" href="/">
            <ArrowLeft size={16} aria-hidden="true" />
            Voltar para o espaço
          </Link>
        </section>
      </ProfessionalSpacePublicFrame>
    );
  }

  return (
    <div className="auth-layout" style={authStyle}>
      <aside className="auth-story">
        <Link href="/" className="brand">
          <Leaf />
          acolira<span>•</span>
        </Link>
        <div className="story-body">
          <div className="eyebrow">UM ESPAÇO PARA O QUE VOCÊ SENTE</div>
          <h1>
            Pequenos registros.
            <br />
            Novas perspectivas.
          </h1>
          <p>
            Entre uma sessão e outra, há uma vida acontecendo. Acolha suas
            emoções e leve o que importa para a conversa.
          </p>
          <div className="botanical" aria-hidden="true">
            <div />
            <div />
            <div />
            <span />
          </div>
        </div>
        <div className="story-footer">
          <ShieldCheck size={18} /> Cuidado começa com privacidade.
        </div>
      </aside>
      <main className="auth-main" id="conteudo" tabIndex={-1}>
        <div className="auth-form">
          {spaceSlug && spaceResolved && !professionalSpace && (
            <Message error>
              Este Espaço Profissional não está disponível. Confira o endereço informado ou acesse o Acolira pelo endereço principal.
            </Message>
          )}
          <div className="auth-heading">
            <span className="badge">{authCopy.eyebrow}</span>
            <h2>{authCopy.title}</h2>
            <p>{authCopy.description}</p>
          </div>
          {!register &&
            !recovery &&
            !admin &&
            searchParams.get("cadastro") === "recebido" && (
              <Message>
                Solicitação de cadastro recebida. Entre com seu e-mail e senha
                para continuar.
              </Message>
            )}
          <form id="acesso" onSubmit={submit} className="stack auth-fields">
            {register && (
              <>
                <label>
                  Como podemos chamar você?
                  <input
                    name="displayName"
                    autoComplete="name"
                    maxLength={100}
                    required
                    placeholder="Seu nome"
                  />
                </label>
                <label>
                  Quero usar o Acolira como
                  <select name="role" defaultValue="PATIENT">
                    <option value="PATIENT">Paciente — acesso gratuito</option>
                    <option value="PSYCHOLOGIST">
                      Profissional de psicologia — conhecer a plataforma
                    </option>
                  </select>
                  <span className="field-help">Pacientes não possuem cobrança. Planos e assinatura são exclusivos da conta profissional.</span>
                </label>
              </>
            )}
            <label>
              E-mail
              <input
                name="email"
                type="email"
                required
                autoComplete="email"
                placeholder="voce@exemplo.com"
              />
            </label>
            {!recovery && (
              <label>
                Senha
                <input
                  name="password"
                  type="password"
                  required
                  minLength={register ? 12 : 1}
                  maxLength={128}
                  autoComplete={register ? "new-password" : "current-password"}
                  placeholder={register ? "Pelo menos 12 caracteres" : "Sua senha"}
                  aria-describedby={register ? "auth-password-help" : undefined}
                />
                {register && <span id="auth-password-help" className="field-help">Use pelo menos 12 caracteres.</span>}
              </label>
            )}
            {admin && (
              <label>
                Código de autenticação
                <input
                  name="code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  autoComplete="one-time-code"
                  required
                  placeholder="000000"
                />
              </label>
            )}
            {!register && !recovery && !admin && (
              <Link className="text-link align-right" href="/recuperar">
                Esqueci minha senha
              </Link>
            )}
            {error && <Message error>{error}</Message>}
            {message && <Message>{message}</Message>}
            <Button disabled={busy} type="submit">
              {busy
                ? "Aguarde…"
                : register
                  ? "Criar conta"
                  : recovery
                    ? "Enviar instruções"
                    : admin
                    ? "Entrar na administração"
                    : "Entrar"}
              <ArrowRight />
            </Button>
          </form>
          <div className="auth-switch">
            {register || recovery ? (
              <Link href="/entrar">Voltar para entrar</Link>
            ) : admin ? (
              <Link href="/entrar">Acesso de paciente e profissional</Link>
            ) : (
              <>
                Ainda não tem uma conta?{" "}
                <Link href="/cadastro">Criar conta</Link>
              </>
            )}
          </div>
          <div className="auth-note">
            {admin
              ? "Acesso restrito à administração da plataforma."
              : recovery
                ? "O link enviado por e-mail é temporário e deve ser usado apenas por você."
                : register
                  ? "Ao criar sua conta, você terá acesso apenas aos recursos permitidos para o perfil selecionado."
                  : "Seus dados de acesso são protegidos e não devem ser compartilhados."}
          </div>
        </div>
        <footer>Acolira · Um cuidado que continua.</footer>
      </main>
    </div>
  );
}
