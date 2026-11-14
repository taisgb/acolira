"use client";
import { EntryLayout } from "@/shared/layout/EntryLayout/EntryLayout";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./Auth.module.css";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Eye, EyeOff, Leaf, ShieldCheck } from "lucide-react";
import { api, session } from "@/lib/api";
import type { PublicProfessionalSpace } from "@/lib/types";
import { accentStyleVars, professionalSlugFromHostname } from "@/features/professional-space/model/professional-space";
import { Button } from "@/shared/ui/Button/Button";
import { ErrorText } from "@/shared/lib/error-text";
import { Loading } from "@/shared/ui/Loading";
import { Message } from "@/shared/ui/Message";
import { ProfessionalSpacePublicFrame } from "@/features/professional-space/components/ProfessionalSpacePublic";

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
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [inviteHelp, setInviteHelp] = useState(false),
    [professionalSpace, setProfessionalSpace] = useState<PublicProfessionalSpace | null>(null),
    [spaceSlug, setSpaceSlug] = useState<string | null>(null),
    [spaceResolved, setSpaceResolved] = useState(false);
  const register = mode === "cadastro",
    recovery = mode === "recuperar" || mode === "admin-recuperar",
    admin = mode === "admin" || mode === "admin-recuperar";
  const generalLogin = !register && !recovery && !admin;
  const authCopy = admin && !recovery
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
    ? (accentStyleVars(professionalSpace.accentTheme, professionalSpace.accentHex) as CSSProperties)
    : undefined;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    if (register && data.password !== data.confirmPassword) {
      setError("As senhas não coincidem. Confira e tente novamente.");
      return;
    }
    if (register) delete data.confirmPassword;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (register) {
        await api("/auth/register", "POST", data);
        form.reset();
        router.replace("/entrar?cadastro=recebido");
      } else if (recovery) {
        await api(admin ? "/admin/auth/password-recovery/request" : "/auth/password-recovery/request", "POST", {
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
      <div className={withStyles(viewStyles, "professional-public-loading")}>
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
          <div className={withStyles(viewStyles, "professional-public-actions")}>
            <Button asChild className={withStyles(viewStyles, "professional-public-primary")}>
              <Link href="/entrar">
                Entrar no meu espaço <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              className={withStyles(viewStyles, "professional-public-secondary")}
              onClick={() => setInviteHelp((current) => !current)}
              aria-expanded={inviteHelp}
              aria-controls="professional-invite-help"
            >
              Recebi um convite
            </Button>
            {inviteHelp && (
              <div
                id="professional-invite-help"
                className={withStyles(viewStyles, "professional-public-invite-help")}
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
        <div className={withStyles(viewStyles, "professional-public-divider")} />
        <section className={withStyles(viewStyles, "professional-public-access")} aria-labelledby="professional-access-title">
          <span className={withStyles(viewStyles, "professional-public-access-label")}>ACESSO AO ESPAÇO</span>
          <h2 id="professional-access-title">Acesse seu espaço</h2>
          <p>Entre com sua conta para continuar seu acompanhamento com segurança.</p>

          {searchParams.get("cadastro") === "recebido" && (
            <Message>
              Solicitação de cadastro recebida. Entre com seu e-mail e senha para continuar.
            </Message>
          )}

          <form id="acesso" onSubmit={submit} className={withStyles(viewStyles, "stack professional-public-login-form")}>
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
            <Link className={withStyles(viewStyles, "text-link align-right")} href={admin ? "/admin/recuperar" : "/recuperar"}>
              Esqueci minha senha
            </Link>
            <Link className={withStyles(viewStyles, "text-link align-right")} href="/recuperar-conta">
              Encerrou sua conta? Recupere em até 30 dias
            </Link>
            {error && <Message error>{error}</Message>}
            <Button disabled={busy} type="submit" className={withStyles(viewStyles, "professional-public-primary")}>
              {busy ? "Aguarde…" : "Entrar na conta"}
              <ArrowRight aria-hidden="true" />
            </Button>
          </form>

          <Link className={withStyles(viewStyles, "professional-public-back")} href="/">
            <ArrowLeft size={16} aria-hidden="true" />
            Voltar para o espaço
          </Link>
        </section>
      </ProfessionalSpacePublicFrame>
    );
  }

  return (
    <EntryLayout className={withStyles(viewStyles, `auth-layout${generalLogin || recovery || register ? " auth-layout--general-login" : ""}${recovery ? " auth-layout--password-recovery" : ""}${register ? " auth-layout--registration" : ""}`)} style={authStyle} data-accent={professionalSpace ? "personalized" : undefined}>
      <aside className={withStyles(viewStyles, "auth-story")}>
        <Link href="/" className={withStyles(viewStyles, "brand")}>
          <Leaf />
          acolira<span>•</span>
        </Link>
        <div className={withStyles(viewStyles, "story-body")}>
          <div className={withStyles(viewStyles, "eyebrow")}>UM ESPAÇO PARA O QUE VOCÊ SENTE</div>
          <h1>
            Pequenos registros.
            <br />
            Novas perspectivas.
          </h1>
          <p>
            Entre uma sessão e outra, há uma vida acontecendo. Acolha suas
            emoções e leve o que importa para a conversa.
          </p>
          <div className={withStyles(viewStyles, "botanical")} aria-hidden="true">
            <div />
            <div />
            <div />
            <span />
          </div>
        </div>
        <div className={withStyles(viewStyles, "story-footer")}>
          <ShieldCheck size={18} /> Cuidado começa com privacidade.
        </div>
      </aside>
      <main className={withStyles(viewStyles, "auth-main")} id="conteudo" tabIndex={-1}>
        <div className={withStyles(viewStyles, "auth-form")}>
          {spaceSlug && spaceResolved && !professionalSpace && (
            <Message error>
              Este Espaço Profissional não está disponível. Confira o endereço informado ou acesse o Acolira pelo endereço principal.
            </Message>
          )}
          <div className={withStyles(viewStyles, "auth-heading")}>
            <span className={withStyles(viewStyles, "badge")}>{authCopy.eyebrow}</span>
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
          <form id="acesso" onSubmit={submit} className={withStyles(viewStyles, "stack auth-fields")}>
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
                <fieldset className={withStyles(viewStyles, "auth-register-role")}>
                  <legend>Quero usar o Acolira como</legend>
                  <div className={withStyles(viewStyles, "auth-register-role-options")}>
                    <label className={withStyles(viewStyles, "auth-register-role-option")} htmlFor="auth-register-role-patient" aria-label="Paciente">
                      <input id="auth-register-role-patient" type="radio" name="role" value="PATIENT" defaultChecked required />
                      <span><strong>Paciente</strong><small>Acesso gratuito, sem assinatura</small></span>
                    </label>
                    <label className={withStyles(viewStyles, "auth-register-role-option")} htmlFor="auth-register-role-psychologist" aria-label="Psicóloga">
                      <input id="auth-register-role-psychologist" type="radio" name="role" value="PSYCHOLOGIST" required />
                      <span><strong>Psicóloga(o)</strong><small>Para acompanhar pacientes</small></span>
                    </label>
                  </div>
                  <span className={withStyles(viewStyles, "field-help")}>Apenas contas profissionais possuem planos e assinatura.</span>
                </fieldset>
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
              generalLogin ? (
                <div className={withStyles(viewStyles, "auth-password-field")}>
                  <label htmlFor="auth-general-password">Senha</label>
                  <div className={withStyles(viewStyles, "auth-password-control")}>
                    <input
                      id="auth-general-password"
                      name="password"
                      type={passwordVisible ? "text" : "password"}
                      required
                      minLength={1}
                      maxLength={128}
                      autoComplete="current-password"
                      placeholder="Sua senha"
                    />
                    <button
                      type="button"
                      className={withStyles(viewStyles, "auth-password-toggle")}
                      aria-label={passwordVisible ? "Ocultar senha" : "Mostrar senha"}
                      aria-pressed={passwordVisible}
                      onClick={() => setPasswordVisible((visible) => !visible)}
                    >
                      {passwordVisible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                    </button>
                  </div>
                </div>
              ) : register ? (
                <div className={withStyles(viewStyles, "auth-register-password-fields")}>
                  <div className={withStyles(viewStyles, "auth-password-field")}>
                    <label htmlFor="auth-register-password">Criar senha</label>
                    <div className={withStyles(viewStyles, "auth-password-control")}>
                      <input
                        id="auth-register-password"
                        name="password"
                        type={passwordVisible ? "text" : "password"}
                        required
                        minLength={12}
                        maxLength={128}
                        autoComplete="new-password"
                        placeholder="Pelo menos 12 caracteres"
                        aria-describedby="auth-password-help"
                      />
                      <button
                        type="button"
                        className={withStyles(viewStyles, "auth-password-toggle")}
                        aria-label={passwordVisible ? "Ocultar senha" : "Mostrar senha"}
                        aria-pressed={passwordVisible}
                        onClick={() => setPasswordVisible((visible) => !visible)}
                      >
                        {passwordVisible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                      </button>
                    </div>
                    <span id="auth-password-help" className={withStyles(viewStyles, "field-help")}>Use de 12 a 128 caracteres.</span>
                  </div>
                  <div className={withStyles(viewStyles, "auth-password-field")}>
                    <label htmlFor="auth-register-confirm-password">Confirmar senha</label>
                    <div className={withStyles(viewStyles, "auth-password-control")}>
                      <input
                        id="auth-register-confirm-password"
                        name="confirmPassword"
                        type={confirmVisible ? "text" : "password"}
                        required
                        minLength={12}
                        maxLength={128}
                        autoComplete="new-password"
                        placeholder="Repita a senha escolhida"
                      />
                      <button
                        type="button"
                        className={withStyles(viewStyles, "auth-password-toggle")}
                        aria-label={confirmVisible ? "Ocultar confirmação da senha" : "Mostrar confirmação da senha"}
                        aria-pressed={confirmVisible}
                        onClick={() => setConfirmVisible((visible) => !visible)}
                      >
                        {confirmVisible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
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
              )
            )}
            {admin && !recovery && (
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
            {!register && !recovery && (
              <Link className={withStyles(viewStyles, "text-link align-right")} href={admin ? "/admin/recuperar" : "/recuperar"}>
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
          <div className={withStyles(viewStyles, "auth-switch")}>
            {register || recovery ? (
              <Link href={admin ? "/admin/entrar" : "/entrar"}>Voltar para entrar</Link>
            ) : admin ? (
              <Link href="/entrar">Acesso de paciente e profissional</Link>
            ) : (
              <>
                Ainda não tem uma conta?{" "}
                <Link href="/cadastro">Criar conta</Link>
              </>
            )}
            {generalLogin && (
              <div>
                <Link href="/recuperar-conta">Encerrou sua conta? Recupere em até 30 dias</Link>
              </div>
            )}
          </div>
          <div className={withStyles(viewStyles, "auth-note")}>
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
    </EntryLayout>
  );
}
