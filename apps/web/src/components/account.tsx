"use client";
import { useState, type FormEvent } from "react";
import { Download, ShieldCheck, Mail } from "lucide-react";
import { api, download } from "@/lib/api";
import type { User } from "@/lib/types";
import { dateTime } from "@/lib/utils";
import { SensitiveForm } from "./sensitive-form";
import { Button } from "./ui/button";
import {
  Card,
  ErrorText,
  Header,
  Message,
  Resource,
  useResource,
} from "./common";
export function Account({
  user,
  onChanged,
  onLogout,
}: {
  user: User;
  onChanged: () => Promise<void>;
  onLogout: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState("");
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
        title="Conta e privacidade"
        description="Gerencie seus dados e a segurança da sua conta."
      />
      {error && <Message error>{error}</Message>}
      {message && <Message>{message}</Message>}
      <div className="grid-equal" style={{ marginTop: 20 }}>
        <div className="stack">
          <Card>
            <h2>Seu perfil</h2>
            <form
              className="stack"
              style={{ marginTop: 20 }}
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
              <span className="hint">
                {user.emailVerified
                  ? "E-mail confirmado"
                  : "Seu e-mail ainda não foi confirmado."}
              </span>
              {!user.emailVerified && user.role !== "ADMIN" && (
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
          </Card>
          {user.role !== "ADMIN" && (
            <Card>
              <h2>Alterar e-mail</h2>
              <SensitiveForm
                className="stack"
                style={{ marginTop: 20 }}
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
            </Card>
          )}
          {user.role === "PATIENT" && (
            <Card>
              <h2>Uma cópia dos seus registros</h2>
              <p className="hint" style={{ margin: "10px 0 18px" }}>
                Exporte seus dados em JSON. O arquivo contém informações
                pessoais; guarde-o em local seguro. Áudios são referenciados por
                metadados, sem os arquivos de mídia.
              </p>
              <SensitiveForm
                className="stack"
                onSubmit={(e) => {
                  const data = form(e);
                  return run(
                    () =>
                      download(
                        "/me/data-export",
                        "acolira-meus-dados.json",
                        data,
                      ),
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
            </Card>
          )}
        </div>
        <div className="stack">
          <Card>
            <div className="card-title">
              <h2>Segurança</h2>
              <ShieldCheck size={19} />
            </div>
            <p className="hint">
              Ao alterar a senha, todas as sessões serão encerradas.
            </p>
            <SensitiveForm
              className="stack"
              style={{ marginTop: 20 }}
              onSubmit={(e) => {
                const data = form(e);
                return run(async () => {
                  await api("/auth/password", "POST", data);
                  onLogout();
                }, "Senha alterada. Entre novamente.");
              }}
            >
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
          </Card>
          <Sessions onLogout={onLogout} />
          {user.role !== "ADMIN" && (
            <Card className="danger-zone">
              <h2>Desativar minha conta</h2>
              <p className="hint" style={{ margin: "10px 0 18px" }}>
                Seu acesso e seus vínculos serão encerrados. Os dados serão
                preservados até a definição da política de retenção. Esta ação
                não é uma exclusão definitiva.
              </p>
              <SensitiveForm
                className="stack"
                onSubmit={(e) => {
                  const data = form(e);
                  if (
                    !window.confirm(
                      "Confirma a desativação do acesso à sua conta?",
                    )
                  )
                    return;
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
                <label className="checkbox-label">
                  <input type="checkbox" required />
                  Entendo que o acesso será encerrado e os dados serão
                  preservados.
                </label>
                <Button variant="destructive" disabled={busy}>
                  Desativar acesso
                </Button>
              </SensitiveForm>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
function Sessions({ onLogout }: { onLogout: () => void }) {
  const data =
    useResource<{ id: string; createdAt: string; current: boolean }[]>(
      "/auth/sessions",
    );
  const [error, setError] = useState("");
  async function revoke(id: string) {
    try {
      await api("/auth/sessions/" + id, "DELETE");
      data.reload();
    } catch (e) {
      setError(ErrorText(e));
    }
  }
  async function revokeAll() {
    if (!window.confirm("Encerrar todas as sessões, inclusive este acesso?"))
      return;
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
    <Card>
      <div className="row spread">
        <h2>Sessões ativas</h2>
        <Button size="sm" variant="outline" onClick={revokeAll}>
          Sair de todos os dispositivos
        </Button>
      </div>
      {error && <Message error>{error}</Message>}
      <Resource {...data}>
        {data.data?.map((s) => (
          <div className="entry" key={s.id}>
            <div className="row spread">
              <span>{s.current ? "Este acesso" : "Outro acesso"}</span>
              {!s.current && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => revoke(s.id)}
                >
                  Encerrar
                </Button>
              )}
            </div>
            <small>Desde {dateTime(s.createdAt)}</small>
          </div>
        ))}
      </Resource>
    </Card>
  );
}
