"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff } from "lucide-react";
import { api } from "@/lib/api";
import { ErrorText } from "@/shared/lib/error-text";
import { EntryLayout } from "@/shared/layout/EntryLayout/EntryLayout";
import { Button } from "@/shared/ui/Button/Button";
import { Logo } from "@/shared/ui/Logo";
import { Message } from "@/shared/ui/Message";
import styles from "./RegisterWizard.module.css";

type Role = "PATIENT" | "PSYCHOLOGIST";
type Pronouns = "SHE_HER" | "HE_HIM" | "THEY_THEM" | "PREFER_NOT_TO_SAY";
type Values = {
  role: Role | "";
  firstName: string;
  lastName: string;
  pronouns: Pronouns | "";
  crpNumber: string;
  crpUf: string;
  terms: boolean;
  email: string;
  password: string;
  confirmPassword: string;
};
type Errors = Partial<Record<keyof Values, string>>;

const STEPS = [
  { label: "Seu perfil", title: "Como você vai usar o Acolira?", text: "Escolha o perfil que combina com você." },
  { label: "Seus dados", title: "Como podemos chamar você?", text: "Seu nome aparece para quem acompanha você." },
  { label: "Seu acesso", title: "Crie seu acesso", text: "Você entra com e-mail e senha." },
] as const;
const ROLES: readonly { value: Role; title: string; detail: string }[] = [
  { value: "PATIENT", title: "Paciente", detail: "Acesso gratuito, sem assinatura." },
  { value: "PSYCHOLOGIST", title: "Psicóloga(o)", detail: "Para acompanhar pacientes. Contas profissionais têm planos e assinatura." },
];
const PRONOUNS: readonly { value: Pronouns; label: string }[] = [
  { value: "SHE_HER", label: "Ela/dela" },
  { value: "HE_HIM", label: "Ele/dele" },
  { value: "THEY_THEM", label: "Neutro" },
  { value: "PREFER_NOT_TO_SAY", label: "Prefiro não informar" },
];
const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"] as const;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(step: number, values: Values): Errors {
  const errors: Errors = {};
  if (step === 0 && !values.role) errors.role = "Escolha como vai usar o Acolira.";
  if (step === 1) {
    if (!values.firstName.trim()) errors.firstName = "Informe seu nome.";
    if (!values.lastName.trim()) errors.lastName = "Informe seu sobrenome.";
    if (!values.pronouns) errors.pronouns = "Escolha uma opção.";
    if (values.role === "PSYCHOLOGIST") {
      if (!/^\d{3,8}$/.test(values.crpNumber.trim())) errors.crpNumber = "Informe só os números do CRP.";
      if (!values.crpUf) errors.crpUf = "Escolha a UF.";
    }
  }
  if (step === 2) {
    if (!EMAIL_PATTERN.test(values.email.trim())) errors.email = "Informe um e-mail válido, como voce@exemplo.com.";
    if (values.password.length < 12) errors.password = "A senha precisa ter pelo menos 12 caracteres.";
    else if (values.password.length > 128) errors.password = "A senha pode ter no máximo 128 caracteres.";
    if (!errors.password && values.confirmPassword !== values.password) errors.confirmPassword = "As senhas não coincidem.";
    if (!values.terms) errors.terms = "Aceite os termos para criar a conta.";
  }
  return errors;
}

/** Cadastro em três etapas: perfil, dados pessoais e acesso. Cada etapa cabe na tela sem rolagem. */
export function RegisterWizard() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [values, setValues] = useState<Values>({
    role: "", firstName: "", lastName: "", pronouns: "", crpNumber: "", crpUf: "", terms: false, email: "", password: "", confirmPassword: "",
  });
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const mounted = useRef(false);

  useEffect(() => {
    if (mounted.current) heading.current?.focus();
    mounted.current = true;
  }, [step]);

  const set = <K extends keyof Values>(key: K, value: Values[K]) => {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => (current[key] ? { ...current, [key]: undefined } : current));
  };
  const focusFirst = (found: Errors) => {
    const first = (Object.keys(found) as (keyof Values)[])[0];
    if (first) window.setTimeout(() => document.getElementById(`register-${first}`)?.focus(), 0);
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = validate(step, values);
    setErrors(found);
    if (Object.keys(found).length) {
      focusFirst(found);
      return;
    }
    if (step < STEPS.length - 1) {
      setStep(step + 1);
      return;
    }
    setBusy(true);
    setFormError("");
    try {
      await api("/auth/register", "POST", {
        role: values.role,
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim(),
        pronouns: values.pronouns,
        ...(values.role === "PSYCHOLOGIST" ? { crpNumber: values.crpNumber.trim(), crpUf: values.crpUf } : {}),
        termsAccepted: true,
        email: values.email.trim(),
        password: values.password,
      });
      router.replace("/entrar?cadastro=recebido");
    } catch (error) {
      setFormError(ErrorText(error));
    } finally {
      setBusy(false);
    }
  }

  const current = STEPS[step]!;
  const fieldProps = (key: keyof Values) => ({
    id: `register-${key}`,
    "aria-invalid": errors[key] ? true : undefined,
    "aria-describedby": errors[key] ? `register-${key}-error` : undefined,
  });
  const fieldError = (key: keyof Values) =>
    errors[key] ? <span id={`register-${key}-error`} className={styles.error}>{errors[key]}</span> : null;

  return (
    <EntryLayout className="auth-layout auth-layout--general-login auth-layout--login">
      <aside className="auth-story">
        <Link href="/" className="brand">
          <Logo variant="horizontal" tone="paper" height={30} className="auth-logo-paper" />
          <Logo variant="horizontal" height={28} className="auth-logo-green" />
        </Link>
        <div className={`story-body ${styles.panel}`}>
          <h1>Seu espaço de cuidado começa aqui.</h1>
          <p>Três passos rápidos. Leva menos de dois minutos.</p>
          <ol className={styles.steps} aria-hidden="true">
            {STEPS.map((item, index) => (
              <li key={item.label} className={styles.stepItem} data-state={index < step ? "done" : index === step ? "current" : "next"}>
                <span className={styles.stepNode}>{index < step ? <Check size={12} strokeWidth={3} /> : null}</span>
                {item.label}
              </li>
            ))}
          </ol>
        </div>
      </aside>
      <main className="auth-main" id="conteudo" tabIndex={-1}>
        <div className="auth-form">
          <p className={styles.progress}>
            <span>Etapa {step + 1} de {STEPS.length}</span>
            <span className={styles.bar} aria-hidden="true">
              {STEPS.map((item, index) => <span key={item.label} data-on={index <= step} />)}
            </span>
          </p>
          <div className="auth-heading">
            <h2 ref={heading} tabIndex={-1} className={styles.title}>{current.title}</h2>
            <p>{current.text}</p>
          </div>
          <form id="cadastro" noValidate onSubmit={submit} className={styles.form}>
            {step === 0 && (
              <fieldset className={styles.group}>
                <legend className={styles.srOnly}>Perfil</legend>
                <div className={styles.roles}>
                  {ROLES.map((role, index) => (
                    <label key={role.value} className={styles.card}>
                      <input
                        {...(index === 0 ? fieldProps("role") : {})}
                        type="radio"
                        name="role"
                        value={role.value}
                        checked={values.role === role.value}
                        onChange={() => set("role", role.value)}
                      />
                      <span className={styles.cardText}>
                        <strong>{role.title}</strong>
                        <small>{role.detail}</small>
                      </span>
                      <span className={styles.cardCheck} aria-hidden="true"><Check size={14} strokeWidth={3} /></span>
                    </label>
                  ))}
                </div>
                {fieldError("role")}
              </fieldset>
            )}

            {step === 1 && (
              <>
                <div className={`auth-fields ${styles.fields}`}>
                  <div className={styles.names}>
                    <label>
                      Nome
                      <input
                        {...fieldProps("firstName")}
                        name="firstName"
                        autoComplete="given-name"
                        maxLength={100}
                        value={values.firstName}
                        onChange={(event) => set("firstName", event.target.value)}
                      />
                      {fieldError("firstName")}
                    </label>
                    <label>
                      Sobrenome
                      <input
                        {...fieldProps("lastName")}
                        name="lastName"
                        autoComplete="family-name"
                        maxLength={100}
                        value={values.lastName}
                        onChange={(event) => set("lastName", event.target.value)}
                      />
                      {fieldError("lastName")}
                    </label>
                  </div>
                </div>
                <fieldset className={styles.group}>
                  <legend className={styles.legend}>Como devemos tratar você?</legend>
                  <div className={styles.chips}>
                    {PRONOUNS.map((option, index) => (
                      <label key={option.value} className={styles.chip}>
                        <input
                          {...(index === 0 ? fieldProps("pronouns") : {})}
                          type="radio"
                          name="pronouns"
                          value={option.value}
                          checked={values.pronouns === option.value}
                          onChange={() => set("pronouns", option.value)}
                        />
                        <span>{option.label}</span>
                      </label>
                    ))}
                  </div>
                  {fieldError("pronouns")}
                </fieldset>
                {values.role === "PSYCHOLOGIST" && (
                  <div className={`auth-fields ${styles.fields}`}>
                    <div className={styles.crp}>
                      <label>
                        CRP
                        <input
                          {...fieldProps("crpNumber")}
                          name="crpNumber"
                          inputMode="numeric"
                          autoComplete="off"
                          maxLength={8}
                          placeholder="Só números"
                          value={values.crpNumber}
                          onChange={(event) => set("crpNumber", event.target.value.replace(/\D/g, ""))}
                        />
                        {fieldError("crpNumber")}
                      </label>
                      <label>
                        UF
                        <select {...fieldProps("crpUf")} aria-label="UF" name="crpUf" value={values.crpUf} onChange={(event) => set("crpUf", event.target.value)}>
                          <option value="">Escolher</option>
                          {UFS.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
                        </select>
                        {fieldError("crpUf")}
                      </label>
                    </div>
                  </div>
                )}
              </>
            )}

            {step === 2 && (
              <div className={`auth-fields ${styles.fields}`}>
                <label>
                  E-mail
                  <input
                    {...fieldProps("email")}
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="voce@exemplo.com"
                    value={values.email}
                    onChange={(event) => set("email", event.target.value)}
                  />
                  {fieldError("email")}
                </label>
                <div className="auth-password-field">
                  <label htmlFor="register-password">Criar senha</label>
                  <div className="auth-password-control">
                    <input
                      {...fieldProps("password")}
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      maxLength={128}
                      placeholder="Pelo menos 12 caracteres"
                      value={values.password}
                      onChange={(event) => set("password", event.target.value)}
                    />
                    <button
                      type="button"
                      className="auth-password-toggle"
                      aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                      aria-pressed={showPassword}
                      onClick={() => setShowPassword((visible) => !visible)}
                    >
                      {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                    </button>
                  </div>
                  {fieldError("password")}
                </div>
                <div className="auth-password-field">
                  <label htmlFor="register-confirmPassword">Confirmar senha</label>
                  <div className="auth-password-control">
                    <input
                      {...fieldProps("confirmPassword")}
                      name="confirmPassword"
                      type={showConfirm ? "text" : "password"}
                      autoComplete="new-password"
                      maxLength={128}
                      placeholder="Repita a senha"
                      value={values.confirmPassword}
                      onChange={(event) => set("confirmPassword", event.target.value)}
                    />
                    <button
                      type="button"
                      className="auth-password-toggle"
                      aria-label={showConfirm ? "Ocultar confirmação da senha" : "Mostrar confirmação da senha"}
                      aria-pressed={showConfirm}
                      onClick={() => setShowConfirm((visible) => !visible)}
                    >
                      {showConfirm ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                    </button>
                  </div>
                  {fieldError("confirmPassword")}
                </div>
                <div className={styles.terms}>
                  <label className={styles.termsLabel}>
                    <input
                      {...fieldProps("terms")}
                      type="checkbox"
                      name="terms"
                      checked={values.terms}
                      onChange={(event) => set("terms", event.target.checked)}
                    />
                    <span>
                      Li e aceito os <Link href="/termos" target="_blank">Termos de Uso</Link> e a <Link href="/privacidade" target="_blank">Política de Privacidade</Link>.
                    </span>
                  </label>
                  {fieldError("terms")}
                </div>
              </div>
            )}

            {formError && <Message error>{formError}</Message>}
            <div className={styles.actions}>
              {step > 0 && (
                <Button type="button" variant="outline" disabled={busy} onClick={() => setStep(step - 1)}>
                  <ArrowLeft aria-hidden="true" /> Voltar
                </Button>
              )}
              <Button type="submit" disabled={busy} className={styles.next}>
                {busy ? "Aguarde…" : step === STEPS.length - 1 ? "Criar conta" : "Continuar"}
                <ArrowRight aria-hidden="true" />
              </Button>
            </div>
          </form>
          <div className="auth-switch">
            Já tem uma conta? <Link href="/entrar">Entrar</Link>
          </div>
        </div>
      </main>
    </EntryLayout>
  );
}
