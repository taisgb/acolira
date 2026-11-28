"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, Leaf, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "@/shared/ui/Button/Button";
import { Message } from "@/shared/ui/Message";
import {
  ACCOUNT_RECOVERY_PATH,
  REQUEST_NEUTRAL_MESSAGE,
  buildConfirmBody,
  describeRecoveryFailure,
  readRecoveryFragment,
  recoveryMessages,
  type ConfirmMode,
  type RecoveryFragment,
} from "@/features/account-recovery/model/account-recovery";

import { RecoveryFlow, RecoverySuccess, RecoveryUnavailable } from "@/shared/layout/EntryLayout/RecoveryFlow";
import { withStyles } from "@/shared/lib/css-modules";
import localStyles from "./AccountRecovery.module.css";

const viewStyles = { ...localStyles };

function Frame({ badge, title, description, children }: { badge: string; title: string; description: string; children: React.ReactNode }) {
  return (
    <RecoveryFlow >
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
        <section className={withStyles(viewStyles, "auth-form")} aria-labelledby="account-recovery-title">
          <div className={withStyles(viewStyles, "auth-heading")}>
            <span className={withStyles(viewStyles, "badge")}>{badge}</span>
            <h2 id="account-recovery-title">{title}</h2>
            <p>{description}</p>
          </div>
          {children}
          <div className={withStyles(viewStyles, "auth-note")}>Seus dados de acesso são pessoais e não devem ser compartilhados.</div>
        </section>
        <footer>Acolira · Um cuidado que continua.</footer>
      </main>
    </RecoveryFlow>
  );
}

function RequestForm() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [sent, setSent] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const email = String(new FormData(event.currentTarget).get("email") ?? "");
    setBusy(true);
    setError("");
    try {
      await api("/account-recovery/request", "POST", { email });
      setSent(true);
    } catch (e) {
      const outcome = describeRecoveryFailure(e);
      setError(outcome === "invalid" ? recoveryMessages["check-fields"] : recoveryMessages[outcome]);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Frame
      badge="RECUPERAR CONTA"
      title="Recupere sua conta encerrada"
      description="Se você encerrou sua conta há 30 dias ou menos, informe o e-mail cadastrado para receber um link de recuperação."
    >
      {sent ? (
        <RecoverySuccess  role="status">
          <CheckCircle2 size={24} aria-hidden="true" />
          <div><strong>Solicitação recebida</strong><p>{REQUEST_NEUTRAL_MESSAGE}</p></div>
          <Button asChild><Link href="/entrar">Voltar para entrar <ArrowRight aria-hidden="true" size={16} /></Link></Button>
        </RecoverySuccess>
      ) : (
        <form onSubmit={submit} className={withStyles(viewStyles, "stack auth-fields")}>
          <label>
            E-mail
            <input name="email" type="email" required autoComplete="email" placeholder="voce@exemplo.com" />
          </label>
          <p className={withStyles(viewStyles, "hint")}>Vínculos, consentimentos e convites anteriores não são restaurados.</p>
          {error && <Message error>{error}</Message>}
          <Button disabled={busy} type="submit">{busy ? "Enviando…" : "Enviar link"} <ArrowRight size={18} aria-hidden="true" /></Button>
        </form>
      )}
      {!sent && <div className={withStyles(viewStyles, "auth-switch")}><Link href="/entrar"><ArrowLeft size={15} aria-hidden="true" /> Voltar para entrar</Link></div>}
    </Frame>
  );
}

function ConfirmForm({ token, onRestart }: { token: string; onRestart: () => void }) {
  const [mode, setMode] = useState<ConfirmMode>("current"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [visible, setVisible] = useState(false),
    [done, setDone] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const built = buildConfirmBody(token, {
      mode,
      currentPassword: String(data.get("currentPassword") ?? ""),
      newPassword: String(data.get("newPassword") ?? ""),
      confirmation: String(data.get("passwordConfirmation") ?? ""),
    });
    if (!built.ok) { setError(built.error); return; }
    setBusy(true);
    setError("");
    try {
      await api("/account-recovery/confirm", "POST", built.body);
      // O código não permanece na barra de endereço depois do uso.
      window.history.replaceState(null, "", window.location.pathname);
      setDone(true);
    } catch (e) {
      setError(recoveryMessages[describeRecoveryFailure(e)]);
    } finally {
      setBusy(false);
    }
  }
  if (done) {
    return (
      <Frame badge="CONTA RECUPERADA" title="Sua conta foi reativada" description="O acesso foi recuperado. Entre normalmente com seu e-mail e sua senha.">
        <RecoverySuccess  role="status">
          <CheckCircle2 size={24} aria-hidden="true" />
          <div><strong>Conta reativada</strong><p>Vínculos, consentimentos e convites anteriores não foram restaurados. Enviamos um aviso de segurança para o seu e-mail.</p></div>
          <Button asChild><Link href="/entrar">Ir para o login <ArrowRight aria-hidden="true" size={16} /></Link></Button>
        </RecoverySuccess>
      </Frame>
    );
  }
  const toggle = (
    <button type="button" className={withStyles(viewStyles, "auth-password-toggle")} onClick={() => setVisible((value) => !value)} aria-label={visible ? "Ocultar senha" : "Mostrar senha"} aria-pressed={visible}>
      {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
    </button>
  );
  return (
    <Frame badge="RECUPERAR CONTA" title="Confirme a recuperação" description="Escolha como deseja confirmar que a conta é sua. Nenhuma sessão anterior é reaberta.">
      <form onSubmit={submit} className={withStyles(viewStyles, "stack auth-fields")}>
        <fieldset className={withStyles(viewStyles, "auth-register-role")}>
          <legend>Como você quer confirmar?</legend>
          <div className={withStyles(viewStyles, "auth-register-role-options")}>
            <label className={withStyles(viewStyles, "auth-register-role-option")} htmlFor="recovery-mode-current" aria-label="Confirmar com minha senha atual">
              <input id="recovery-mode-current" type="radio" name="mode" value="current" checked={mode === "current"} onChange={() => { setMode("current"); setError(""); }} />
              <span><strong>Confirmar com minha senha atual</strong></span>
            </label>
            <label className={withStyles(viewStyles, "auth-register-role-option")} htmlFor="recovery-mode-new" aria-label="Definir uma nova senha">
              <input id="recovery-mode-new" type="radio" name="mode" value="new" checked={mode === "new"} onChange={() => { setMode("new"); setError(""); }} />
              <span><strong>Definir uma nova senha</strong></span>
            </label>
          </div>
        </fieldset>
        {mode === "current" ? (
          <div className={withStyles(viewStyles, "auth-password-field")}>
            <label htmlFor="recovery-current-password">Senha atual</label>
            <div className={withStyles(viewStyles, "auth-password-control")}>
              <input id="recovery-current-password" name="currentPassword" type={visible ? "text" : "password"} autoComplete="current-password" maxLength={128} required placeholder="Sua senha" />
              {toggle}
            </div>
          </div>
        ) : (
          <>
            <div className={withStyles(viewStyles, "auth-password-field")}>
              <label htmlFor="recovery-new-password">Nova senha</label>
              <div className={withStyles(viewStyles, "auth-password-control")}>
                <input id="recovery-new-password" name="newPassword" type={visible ? "text" : "password"} autoComplete="new-password" minLength={12} maxLength={128} required placeholder="Pelo menos 12 caracteres" aria-describedby="recovery-new-password-help" />
                {toggle}
              </div>
              <span id="recovery-new-password-help" className={withStyles(viewStyles, "field-help")}>Use de 12 a 128 caracteres.</span>
            </div>
            <div className={withStyles(viewStyles, "auth-password-field")}>
              <label htmlFor="recovery-confirm-password">Confirme a nova senha</label>
              <div className={withStyles(viewStyles, "auth-password-control")}>
                <input id="recovery-confirm-password" name="passwordConfirmation" type={visible ? "text" : "password"} autoComplete="new-password" minLength={12} maxLength={128} required placeholder="Digite novamente sua senha" />
              </div>
            </div>
          </>
        )}
        <div ref={errorRef} tabIndex={-1}>{error && <Message error>{error}</Message>}</div>
        <Button disabled={busy} type="submit">{busy ? "Confirmando…" : "Recuperar minha conta"} <ArrowRight size={18} aria-hidden="true" /></Button>
      </form>
      <div className={withStyles(viewStyles, "auth-switch")}><Link href={ACCOUNT_RECOVERY_PATH} onClick={(event) => { event.preventDefault(); onRestart(); }}>Solicitar um novo link</Link></div>
    </Frame>
  );
}

export function AccountRecovery() {
  const [fragment, setFragment] = useState<RecoveryFragment | null>(null);
  useEffect(() => {
    const value = readRecoveryFragment(window.location.hash);
    queueMicrotask(() => setFragment(value));
  }, []);
  // Descarta o código da barra de endereço ao pedir outro link.
  const restart = () => { window.history.replaceState(null, "", window.location.pathname); setFragment({ state: "none" }); };
  if (!fragment) return <main className={withStyles(viewStyles, "workspace-bootstrap-state")} role="status">Verificando link de recuperação…</main>;
  if (fragment.state === "none") return <RequestForm />;
  if (fragment.state === "invalid") {
    return (
      <Frame badge="RECUPERAR CONTA" title="Link inválido" description="Este link está incompleto ou não contém o código necessário.">
        <RecoveryUnavailable >
          <Message error>Abra novamente o e-mail recebido ou solicite um novo link. O link vale por 30 minutos e só pode ser usado uma vez.</Message>
          <Button asChild><Link href={ACCOUNT_RECOVERY_PATH} onClick={(event) => { event.preventDefault(); restart(); }}>Solicitar novo link <ArrowRight aria-hidden="true" size={16} /></Link></Button>
        </RecoveryUnavailable>
      </Frame>
    );
  }
  return <ConfirmForm token={fragment.token} onRestart={restart} />;
}
