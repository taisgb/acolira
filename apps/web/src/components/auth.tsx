"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import { ArrowRight, Leaf, ShieldCheck } from "lucide-react";
import { api, session } from "@/lib/api";
import type { PublicProfessionalSpace } from "@/lib/types";
import { accentForTheme, professionalSlugFromHostname } from "@/lib/professional-space";
import { Button } from "./ui/button";
import { ErrorText, Message } from "./common";
export function Auth({
  mode = "login",
  onLogin,
}: {
  mode?: string;
  onLogin: () => Promise<void>;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [professionalSpace, setProfessionalSpace] = useState<PublicProfessionalSpace | null>(null),
    [spaceSlug, setSpaceSlug] = useState<string | null>(null),
    [spaceResolved, setSpaceResolved] = useState(false);
  const register = mode === "cadastro",
    recovery = mode === "recuperar",
    admin = mode === "admin";
  useEffect(() => {
    if (admin) return;
    const slug = professionalSlugFromHostname(
      window.location.hostname,
      process.env.NEXT_PUBLIC_SPACE_DOMAIN || "acolira.com.br",
    );
    if (!slug) { setSpaceResolved(true); return; }
    let active = true;
    setSpaceSlug(slug);
    setSpaceResolved(false);
    void api<PublicProfessionalSpace | null>(`/public/professional-spaces/${slug}`)
      .then((value) => { if (active) { setProfessionalSpace(value); setSpaceResolved(true); } })
      .catch(() => { if (active) { setProfessionalSpace(null); setSpaceResolved(true); } });
    return () => { active = false; };
  }, [admin]);
  const authStyle = professionalSpace ? ({ "--primary": accentForTheme(professionalSpace.accentTheme) } as CSSProperties) : undefined;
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
      <main className="auth-main">
        <div className="auth-form">
          {spaceSlug && spaceResolved && !professionalSpace && (
            <Message error>Este Espaço Profissional não está disponível. Confira o endereço informado ou acesse o Acolira pelo endereço principal.</Message>
          )}
          {professionalSpace && spaceSlug && (
            <section className="auth-professional-space public-space-card" aria-label="Espaço profissional">
              <div className="public-space-identity">
                <span className="auth-professional-mark">
                  {professionalSpace.logoAvailable ? (
                    <span className="space-image" style={{ backgroundImage: `url('/api/backend/public/professional-spaces/${spaceSlug}/logo')` }} aria-hidden />
                  ) : professionalSpace.spaceName.slice(0, 2).toUpperCase()}
                </span>
                <div>
                  <span>ESPAÇO PROFISSIONAL</span>
                  <strong>{professionalSpace.spaceName}</strong>
                  <small>Acompanhamento com {professionalSpace.professionalName}</small>
                  {professionalSpace.registration && <small>{professionalSpace.registration}</small>}
                </div>
              </div>
              {professionalSpace.welcomeMessage && <p>{professionalSpace.welcomeMessage}</p>}
              {professionalSpace.publicBio && <p className="hint">{professionalSpace.publicBio}</p>}
              {(professionalSpace.siteUrl || professionalSpace.schedulingUrl || professionalSpace.whatsappUrl || professionalSpace.instagramUrl) && (
                <div className="public-space-links" aria-label="Links profissionais">
                  {professionalSpace.siteUrl && <a href={professionalSpace.siteUrl} rel="noreferrer">Site</a>}
                  {professionalSpace.schedulingUrl && <a href={professionalSpace.schedulingUrl} rel="noreferrer">Agendamento</a>}
                  {professionalSpace.whatsappUrl && <a href={professionalSpace.whatsappUrl} rel="noreferrer">WhatsApp</a>}
                  {professionalSpace.instagramUrl && <a href={professionalSpace.instagramUrl} rel="noreferrer">Instagram</a>}
                </div>
              )}
              <div className="public-space-actions">
                <a className="text-link" href="#acesso">Entrar no meu espaço <ArrowRight size={15} /></a>
                <Link className="text-link" href="/accept-invitation">Recebi um convite</Link>
              </div>
              <small className="public-space-powered">Tecnologia Acolira</small>
            </section>
          )}
          <span className="badge">
            {admin ? "ACESSO ADMINISTRATIVO" : "SEU ESPAÇO DE CUIDADO"}
          </span>
          <h2>
            {register
              ? "Vamos começar?"
              : recovery
                ? "Recupere seu acesso"
                : admin
                  ? "Administração"
                  : "Que bom ter você aqui."}
          </h2>
          <p>
            {register
              ? "Crie sua conta e dê espaço ao que você sente."
              : recovery
                ? "Enviaremos um link para você definir uma nova senha."
                : admin
                  ? "Use sua conta administrativa e o código de autenticação."
                  : "Entre para continuar sua jornada no Acolira."}
          </p>
          {!register &&
            !recovery &&
            !admin &&
            searchParams.get("cadastro") === "recebido" && (
              <Message>
                Solicitação de cadastro recebida. Entre com seu e-mail e senha
                para continuar.
              </Message>
            )}
          <form id="acesso" onSubmit={submit} className="stack">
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
                  <select name="role">
                    <option value="PATIENT">Paciente — acesso gratuito</option>
                    <option value="PSYCHOLOGIST">
                      Profissional de psicologia — conhecer a plataforma
                    </option>
                  </select>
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
                  placeholder={
                    register ? "Pelo menos 12 caracteres" : "Sua senha"
                  }
                />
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
                    : "Entrar no meu espaço"}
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
                <Link href="/cadastro">Comece por aqui</Link>
              </>
            )}
          </div>
          <div className="auth-note">
            Os registros ajudam a organizar o acompanhamento e não substituem a
            relação terapêutica.
          </div>
        </div>
        <footer>Acolira · Um cuidado que continua.</footer>
      </main>
    </div>
  );
}
