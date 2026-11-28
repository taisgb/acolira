"use client";

import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./Account.module.css";
import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import {
  ChevronRight,
  CreditCard,
  Download,
  HeartHandshake,
  Clock3,
  Mail,
  MessageSquareText,
  Palette,
  ShieldCheck,
  TriangleAlert,
  UserRound,
} from "lucide-react";
import { api, download } from "@/lib/api";
import type { User } from "@/lib/types";
import { dateTime } from "@/shared/lib/utils";
import { SensitiveForm } from "@/shared/ui/SensitiveForm";
import { TimeZoneSettings } from "@/features/account/components/TimeZoneSettings";
import { Relationships } from "@/features/patient/relationships/screens/Relationships";
import { ProductFeedback } from "@/features/feedback/components/ProductFeedback";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card";
import { ErrorText } from "@/shared/lib/error-text";
import { Header } from "@/shared/ui/Header";
import { Message } from "@/shared/ui/Message";
import { Resource } from "@/shared/feedback/Resource";
import { useConfirmDialog } from "@/shared/hooks/useConfirmDialog";
import { useResource } from "@/shared/hooks/useResource";

type SettingsRowProps = {
  icon: ReactNode;
  title: string;
  description: string;
  href?: string;
  onClick?: () => void;
};

function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={withStyles(viewStyles, "account-settings-section")} aria-labelledby={`account-section-${title.replace(/\s+/g, "-").toLowerCase()}`}>
      <h2 id={`account-section-${title.replace(/\s+/g, "-").toLowerCase()}`} className={withStyles(viewStyles, "account-settings-title")}>
        {title}
      </h2>
      <div className={withStyles(viewStyles, "account-settings-list")}>{children}</div>
    </section>
  );
}

function SettingsRow({ icon, title, description, href, onClick }: SettingsRowProps) {
  const content = (
    <>
      <span className={withStyles(viewStyles, "account-settings-icon")} aria-hidden="true">{icon}</span>
      <span className={withStyles(viewStyles, "account-settings-copy")}>
        <strong>{title}</strong>
        <small>{description}</small>
      </span>
      <ChevronRight className={withStyles(viewStyles, "account-settings-chevron")} size={18} aria-hidden="true" />
    </>
  );

  if (href) {
    return (
      <Link className={withStyles(viewStyles, "account-settings-row")} href={href}>
        {content}
      </Link>
    );
  }

  return (
    <button type="button" className={withStyles(viewStyles, "account-settings-row")} onClick={onClick}>
      {content}
    </button>
  );
}


type AccountDisclosureProps = {
  icon: ReactNode;
  title: string;
  description: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
  status?: string;
  destructive?: boolean;
};

function AccountDisclosure({ icon, title, description, open, onToggle, children, status, destructive = false }: AccountDisclosureProps) {
  return (
    <Card className={withStyles(viewStyles, `account-detail-card ${open ? "is-open" : ""} ${destructive ? "is-danger" : ""}`)}>
      <button
        type="button"
        className={withStyles(viewStyles, "account-detail-trigger")}
        aria-expanded={open}
        onClick={onToggle}
      >
        <span className={withStyles(viewStyles, "account-settings-icon")} aria-hidden="true">{icon}</span>
        <span className={withStyles(viewStyles, "account-detail-summary")}>
          <strong>{title}</strong>
          <small>{description}</small>
        </span>
        {status && <span className={withStyles(viewStyles, "account-detail-status")}>{status}</span>}
        <ChevronRight className={withStyles(viewStyles, "account-settings-chevron")} size={18} aria-hidden="true" />
      </button>
      {open && <div className={withStyles(viewStyles, "account-detail-body")}>{children}</div>}
    </Card>
  );
}

export function Account({
  user,
  onChanged,
  onLogout,
  initialPanel = "profile",
}: {
  user: User;
  onChanged: () => Promise<void>;
  onLogout: () => void;
  initialPanel?: string;
}) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [feedbackOpen, setFeedbackOpen] = useState(false),
    [openPanel, setOpenPanel] = useState(initialPanel);
  const confirmation = useConfirmDialog();
  const patient = user.role === "PATIENT";
  const psych = user.role === "PSYCHOLOGIST";
  const admin = user.role === "ADMIN";

  async function run(fn: () => Promise<unknown>, success: string) {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await fn();
      setMessage(success);
    } catch (e) {
      setError(ErrorText(e));
    } finally {
      setBusy(false);
    }
  }

  function form(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    return Object.fromEntries(new FormData(e.currentTarget));
  }

  return (
    <>
      <Header
        eyebrow="SEU ACESSO, SUAS ESCOLHAS"
        title="Perfil e configurações"
        description={
          admin
            ? "Gerencie seus dados e a segurança do acesso administrativo."
            : psych
              ? "Conta profissional, privacidade, segurança e suporte."
              : "Conta, acompanhamento, privacidade, segurança e suporte."
        }
      />

      {error && <Message error>{error}</Message>}
      {message && <Message>{message}</Message>}

      <Card className={withStyles(viewStyles, "account-identity-card")}>
        <span className={withStyles(viewStyles, "account-identity-avatar")} aria-hidden="true">
          {user.displayName.slice(0, 2).toUpperCase()}
        </span>
        <div className={withStyles(viewStyles, "account-identity-copy")}>
          <strong>{user.displayName}</strong>
          <span>{admin ? "Administração" : psych ? "Profissional de psicologia" : "Paciente"}</span>
          <small>{user.email}</small>
        </div>
        <span className={withStyles(viewStyles, `account-verification-pill ${user.emailVerified ? "is-verified" : ""}`)}>
          {user.emailVerified ? "E-mail verificado" : "E-mail não verificado"}
        </span>
      </Card>

      {!admin && (
        <div className={withStyles(viewStyles, "account-settings-grid")}>
          {patient && (
            <AccountDisclosure
              icon={<HeartHandshake size={19} />}
              title="Meu acompanhamento"
              description="Vínculo profissional e compartilhamento do histórico"
              open={openPanel === "relationships"}
              onToggle={() => setOpenPanel(openPanel === "relationships" ? "" : "relationships")}
            >
              <Relationships embedded />
            </AccountDisclosure>
          )}

          {psych && (
            <SettingsSection title="Conta profissional">
              <SettingsRow
                icon={<CreditCard size={19} />}
                title="Plano e assinatura"
                description="Plano atual, limites, ciclo de cobrança e histórico financeiro"
                href="/app/assinatura"
              />
              <SettingsRow
                icon={<Palette size={19} />}
                title="Espaço profissional"
                description="Personalize o espaço apresentado aos seus pacientes"
                href="/app/espaco"
              />
            </SettingsSection>
          )}

          <SettingsSection title="Ajuda e suporte">
            <SettingsRow
              icon={<MessageSquareText size={19} />}
              title="Enviar feedback do beta"
              description="Conte o que funcionou bem ou o que podemos melhorar"
              onClick={() => setFeedbackOpen(true)}
            />
          </SettingsSection>
        </div>
      )}

      <section className={withStyles(viewStyles, "account-details-section")} aria-labelledby="account-details-title">
        <div className={withStyles(viewStyles, "account-section-heading")}>
          <span className={withStyles(viewStyles, "eyebrow")}>DADOS DA CONTA</span>
          <h2 id="account-details-title">Informações pessoais</h2>
          <p>Revise e atualize seus dados de acesso sem deixar informações sensíveis expostas o tempo todo.</p>
        </div>

        <div className={withStyles(viewStyles, "account-detail-list")}>
          <AccountDisclosure
            icon={<UserRound size={19} />}
            title="Perfil"
            description="Nome de exibição e e-mail principal da conta."
            status={user.emailVerified ? "E-mail verificado" : "E-mail não verificado"}
            open={openPanel === "profile"}
            onToggle={() => setOpenPanel((value) => value === "profile" ? "" : "profile")}
          >
            <form
              className={withStyles(viewStyles, "stack account-form")}
              onSubmit={(e) => {
                const data = form(e);
                void run(async () => {
                  await api("/me", "PATCH", data);
                  await onChanged();
                }, "Nome atualizado.");
              }}
            >
              <label>
                Nome
                <input
                  name="displayName"
                  defaultValue={user.displayName}
                  maxLength={100}
                  required
                />
              </label>
              <label>
                E-mail
                <input value={user.email} readOnly />
              </label>
              <span className={withStyles(viewStyles, "hint")}>
                {user.emailVerified
                  ? "E-mail confirmado"
                  : "Seu e-mail ainda não foi confirmado."}
              </span>
              {!user.emailVerified && !admin && (
                <Button
                  disabled={busy}
                  type="button"
                  variant="outline"
                  onClick={() =>
                    run(
                      () => api("/auth/email-verification/request", "POST"),
                      "Solicitação recebida. Confira seu e-mail.",
                    )
                  }
                >
                  <Mail />
                  Enviar confirmação
                </Button>
              )}
              <Button disabled={busy}>Salvar perfil</Button>
            </form>
          </AccountDisclosure>

          {!admin && (
            <AccountDisclosure
              icon={<Mail size={19} />}
              title="Alterar e-mail"
              description="Solicite a troca do endereço de acesso com confirmação no novo e-mail."
              open={openPanel === "email"}
              onToggle={() => setOpenPanel((value) => value === "email" ? "" : "email")}
            >
              <SensitiveForm
                className={withStyles(viewStyles, "stack account-form")}
                onSubmit={(e) => {
                  const data = form(e);
                  return run(
                    () => api("/me/email-change/request", "POST", data),
                    "Solicitação recebida. Confira o novo endereço para confirmar.",
                  );
                }}
              >
                <label>
                  Novo e-mail
                  <input
                    name="newEmail"
                    type="email"
                    autoComplete="email"
                    required
                  />
                </label>
                <label>
                  Senha atual
                  <input
                    name="currentPassword"
                    type="password"
                    autoComplete="off"
                    required
                  />
                </label>
                <Button variant="outline" disabled={busy}>
                  Solicitar alteração
                </Button>
              </SensitiveForm>
            </AccountDisclosure>
          )}

          {!admin && (
            <AccountDisclosure
              icon={<Clock3 size={19} />}
              title="Fuso horário"
              description="Define em que dia seus registros são contados."
              open={openPanel === "timezone"}
              onToggle={() => setOpenPanel((value) => value === "timezone" ? "" : "timezone")}
            >
              <TimeZoneSettings user={user} onChanged={onChanged} />
            </AccountDisclosure>
          )}

          <AccountDisclosure
            icon={<ShieldCheck size={19} />}
            title="Segurança"
            description="Altere sua senha e encerre sessões ativas quando necessário."
            open={openPanel === "security"}
            onToggle={() => setOpenPanel((value) => value === "security" ? "" : "security")}
          >
            <SensitiveForm
              className={withStyles(viewStyles, "stack account-form")}
              onSubmit={(e) => {
                const data = form(e);
                return run(async () => {
                  await api("/auth/password", "POST", data);
                  onLogout();
                }, "Senha alterada. Entre novamente.");
              }}
            >
              <p className={withStyles(viewStyles, "hint")}>Ao alterar a senha, todas as sessões serão encerradas.</p>
              <label>
                Senha atual
                <input
                  name="currentPassword"
                  type="password"
                  autoComplete="off"
                  required
                />
              </label>
              <label>
                Nova senha
                <input
                  name="newPassword"
                  type="password"
                  minLength={12}
                  maxLength={128}
                  autoComplete="new-password"
                  placeholder="Pelo menos 12 caracteres"
                  required
                />
              </label>
              <Button variant="outline" disabled={busy}>
                Alterar senha
              </Button>
            </SensitiveForm>
          </AccountDisclosure>

          <AccountDisclosure
            icon={<ShieldCheck size={19} />}
            title="Sessões ativas"
            description="Revise onde sua conta está conectada e encerre acessos antigos."
            open={openPanel === "sessions"}
            onToggle={() => setOpenPanel((value) => value === "sessions" ? "" : "sessions")}
          >
            <Sessions onLogout={onLogout} embedded />
          </AccountDisclosure>

          {!admin && (
            <AccountDisclosure
              icon={<Download size={19} />}
              title="Privacidade e dados"
              description={psych ? "Exporte os dados da sua conta em JSON, sem dados de pacientes." : "Exporte seus dados em JSON para guardar ou consultar quando precisar."}
              open={openPanel === "privacy"}
              onToggle={() => setOpenPanel((value) => value === "privacy" ? "" : "privacy")}
            >
              <p className={withStyles(viewStyles, "hint account-section-copy")}>
                {psych
                  ? "Exporte os dados da sua conta profissional em JSON. O arquivo contém apenas os dados da sua própria conta e não inclui dados de pacientes. Fotos e logo são referenciados por metadados, sem os arquivos de mídia. Guarde-o em local seguro."
                  : "Exporte seus dados em JSON. O arquivo contém informações pessoais; guarde-o em local seguro. Fotos e áudios são referenciados por metadados, sem os arquivos de mídia."}
              </p>
              <SensitiveForm
                className={withStyles(viewStyles, "stack")}
                onSubmit={(e) => {
                  const data = form(e);
                  return run(
                    () => download("/me/data-export", "acolira-meus-dados.json", data),
                    "Exportação preparada para download.",
                  );
                }}
              >
                <label>
                  Confirme sua senha
                  <input
                    name="currentPassword"
                    type="password"
                    autoComplete="off"
                    required
                  />
                </label>
                <Button variant="outline" disabled={busy}>
                  <Download />
                  Exportar meus dados
                </Button>
              </SensitiveForm>
            </AccountDisclosure>
          )}

          {!admin && (
            <AccountDisclosure
              icon={<TriangleAlert size={19} />}
              title="Desativar conta"
              description="Encerre o acesso e os vínculos desta conta quando precisar interromper o uso."
              open={openPanel === "deactivation"}
              onToggle={() => setOpenPanel((value) => value === "deactivation" ? "" : "deactivation")}
              destructive
            >
              <p className={withStyles(viewStyles, "hint account-section-copy")}>
                Seu acesso e seus vínculos serão encerrados. Os dados serão preservados até a definição da política de retenção. Esta ação não é uma exclusão definitiva.
              </p>
              <p className={withStyles(viewStyles, "hint account-section-copy")}>
                Você poderá recuperar a conta em até 30 dias, pela tela de entrada. Vínculos, consentimentos e convites não são restaurados. Recomendamos exportar seus dados antes de desativar.
              </p>
              <SensitiveForm
                className={withStyles(viewStyles, "stack")}
                onSubmit={async (e) => {
                  const data = form(e);
                  if (!(await confirmation.confirm({
                    title: "Desativar sua conta?",
                    description: "Seu acesso e seus vínculos serão encerrados. Os dados serão preservados conforme a política de retenção informada nesta tela. Você poderá recuperar a conta em até 30 dias; vínculos, consentimentos e convites não serão restaurados.",
                    confirmLabel: "Desativar acesso",
                    destructive: true,
                  }))) return;
                  return run(async () => {
                    await api("/me/close-account", "POST", {
                      currentPassword: data.currentPassword,
                      confirmDeactivation: true,
                      acknowledgeDataRetention: true,
                    });
                    onLogout();
                  }, "Acesso desativado.");
                }}
              >
                <label>
                  Confirme sua senha
                  <input
                    name="currentPassword"
                    type="password"
                    autoComplete="off"
                    required
                  />
                </label>
                <label className={withStyles(viewStyles, "checkbox-label")}>
                  <input type="checkbox" required />
                  Entendo que o acesso será encerrado e os dados serão preservados.
                </label>
                <Button variant="destructive" disabled={busy}>
                  Desativar acesso
                </Button>
              </SensitiveForm>
            </AccountDisclosure>
          )}
        </div>
      </section>

      {!admin && (
        <ProductFeedback
          user={user}
          open={feedbackOpen}
          onOpenChange={setFeedbackOpen}
        />
      )}
      {confirmation.dialog}
    </>
  );
}

function Sessions({ onLogout, embedded = false }: { onLogout: () => void; embedded?: boolean }) {
  const data = useResource<{ id: string; createdAt: string; current: boolean }[]>("/auth/sessions");
  const [error, setError] = useState("");
  const confirmation = useConfirmDialog();

  async function revoke(id: string) {
    try {
      await api("/auth/sessions/" + id, "DELETE");
      data.reload();
    } catch (e) {
      setError(ErrorText(e));
    }
  }

  async function revokeAll() {
    if (!(await confirmation.confirm({
      title: "Sair de todos os dispositivos?",
      description: "Todas as sessões serão encerradas, inclusive este acesso. Você precisará entrar novamente.",
      confirmLabel: "Encerrar sessões",
      destructive: true,
    }))) return;
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout-all" }),
      });
      if (!res.ok) throw Error("Não foi possível encerrar todas as sessões.");
      onLogout();
    } catch (e) {
      setError(ErrorText(e));
    }
  }

  return (
    <div className={withStyles(viewStyles, embedded ? "account-sessions-embedded" : "")}>
      <div className={withStyles(viewStyles, "row spread account-session-heading")}>
        <div>
          <h2>Sessões ativas</h2>
          <p className={withStyles(viewStyles, "hint")}>Revise onde sua conta está conectada.</p>
        </div>
        <Button size="sm" variant="outline" onClick={revokeAll}>
          Sair de todos
        </Button>
      </div>
      {error && <Message error>{error}</Message>}
      <Resource {...data} loadingVariant="form">
        {data.data?.map((s) => (
          <div className={withStyles(viewStyles, "entry")} key={s.id}>
            <div className={withStyles(viewStyles, "row spread")}>
              <span>{s.current ? "Este acesso" : "Outro acesso"}</span>
              {!s.current && (
                <Button size="sm" variant="outline" onClick={() => revoke(s.id)}>
                  Encerrar
                </Button>
              )}
            </div>
            <small>Desde {dateTime(s.createdAt)}</small>
          </div>
        ))}
      </Resource>
      {confirmation.dialog}
    </div>
  );
}
