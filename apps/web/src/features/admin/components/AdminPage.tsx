"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./AdminPage.module.css";
import { useState } from "react";
import { api } from "@/lib/api";
import { Empty } from "@/shared/ui/Empty";
import { ErrorText } from "@/shared/lib/error-text";
import { Message } from "@/shared/ui/Message";
import { Pager } from "@/shared/ui/Pager";
import { Resource } from "@/shared/feedback/Resource";
import { useConfirmDialog } from "@/shared/hooks/useConfirmDialog";
import { useInputDialog } from "@/shared/hooks/useInputDialog";
import { useResource } from "@/shared/hooks/useResource";
import Link from "next/link";
import { Button } from "@/shared/ui/Button/Button";
import type { Row } from "@/features/admin/model/presentation";
import { columns } from "@/features/admin/model/presentation";
import { titles } from "@/features/admin/model/presentation";
import { emptyStates } from "@/features/admin/model/presentation";
import { AdminCell } from "@/features/admin/components/AdminCell";
import { AdminActionMenu } from "@/features/admin/components/AdminActionMenu";
export function AdminPage({
  resource,
  offset,
  setOffset,
}: {
  resource: string;
  offset: number;
  setOffset: (n: number) => void;
}) {
  const data = useResource<Row[]>(
    `/admin/${resource}?limit=20&offset=${offset}`,
  );
  const [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const confirmation = useConfirmDialog();
  const trialDateDialog = useInputDialog();
  async function toggle(row: Row) {
    const blocking = row.status === "ACTIVE";
    if (!(await confirmation.confirm({
      title: blocking ? "Bloquear acesso?" : "Reativar acesso?",
      description: blocking
        ? "Esta conta deixará de acessar a plataforma até ser reativada pela administração."
        : "A conta voltará a acessar a plataforma conforme suas permissões atuais.",
      confirmLabel: blocking ? "Bloquear acesso" : "Reativar acesso",
      destructive: blocking,
    }))) return;
    try {
      await api(`/admin/users/${row.id}/status`, "PATCH", {
        status: row.status === "ACTIVE" ? "BLOCKED" : "ACTIVE",
      });
      data.reload();
    } catch (e) {
      setError(ErrorText(e));
    }
  }
  async function mutate(
    path: string,
    body: unknown | undefined,
    success: string,
    confirmText: string,
  ) {
    if (!(await confirmation.confirm({
      title: success.replace(/\.$/, "") + "?",
      description: confirmText,
      confirmLabel: "Confirmar ação",
      destructive: true,
    }))) return;
    setError("");
    setMessage("");
    try {
      await api(path, "POST", body);
      setMessage(success);
      data.reload();
    } catch (e) {
      setError(ErrorText(e));
    }
  }
  async function guest(row: Row) {
    const enabled =
      String(row.status) !== "GUEST" && String(row.plan_code) !== "GUEST";
    if (!(await confirmation.confirm({
      title: enabled ? "Conceder Plano Convidado?" : "Revogar Plano Convidado?",
      description: enabled
        ? "A conta profissional receberá o Plano Convidado sem mensalidade e sem expiração automática."
        : "A condição de Plano Convidado será removida desta conta profissional.",
      confirmLabel: enabled ? "Conceder plano" : "Revogar plano",
      destructive: !enabled,
    }))) return;
    setError("");
    setMessage("");
    try {
      await api(`/admin/subscriptions/${row.id}/guest`, "PUT", { enabled });
      setMessage(
        enabled ? "Plano Convidado concedido." : "Plano Convidado revogado.",
      );
      data.reload();
    } catch (e) {
      setError(ErrorText(e));
    }
  }
  async function beta(row: Row) {
    const enabled =
      String(row.status) !== "BETA" && String(row.plan_code) !== "BETA";
    const confirmText = enabled
      ? "Mover esta conta profissional para o Plano Beta? O Beta é interno, gratuito, limitado a 4 pacientes e não aparece no checkout público."
      : "Encerrar o Beta desta conta profissional? A conta será migrada para um novo Trial de 30 dias, preservando pacientes e dados.";
    if (!(await confirmation.confirm({
      title: enabled ? "Conceder acesso Beta?" : "Encerrar acesso Beta?",
      description: confirmText,
      confirmLabel: enabled ? "Conceder Beta" : "Encerrar Beta",
      destructive: !enabled,
    }))) return;
    setError("");
    setMessage("");
    try {
      await api(`/admin/subscriptions/${row.id}/beta`, "PUT", { enabled });
      setMessage(
        enabled
          ? "Plano Beta concedido."
          : "Beta encerrado e conta migrada para Trial.",
      );
      data.reload();
    } catch (e) {
      setError(ErrorText(e));
    }
  }
  async function endAllBeta() {
    if (!(await confirmation.confirm({
      title: "Encerrar o Beta em massa?",
      description: "Todas as contas Beta ativas serão migradas para um novo Trial de 30 dias. Contas Convidado não serão alteradas.",
      confirmLabel: "Encerrar Beta em massa",
      destructive: true,
    }))) return;
    setError("");
    setMessage("");
    try {
      const result = await api<{ migrated: number }>(
        "/admin/beta/end",
        "POST",
        {},
      );
      setMessage(
        result.migrated
          ? `${result.migrated} conta(s) migrada(s) de Beta para Trial.`
          : "Não havia contas Beta ativas para migrar.",
      );
      data.reload();
    } catch (e) {
      setError(ErrorText(e));
    }
  }
  async function extendTrial(row: Row) {
    const value = await trialDateDialog.prompt({
      title: "Estender período de teste",
      description: "Informe a nova data final do Trial para esta conta profissional.",
      label: "Nova data final",
      type: "date",
      confirmLabel: "Atualizar data",
    });
    if (!value) return;
    const endsAt = new Date(`${value}T23:59:59.000Z`);
    if (Number.isNaN(endsAt.getTime())) {
      setError("Informe uma data válida.");
      return;
    }
    setError("");
    setMessage("");
    try {
      await api(`/admin/subscriptions/${row.id}/extend-trial`, "POST", {
        endsAt: endsAt.toISOString(),
      });
      setMessage("Trial estendido.");
      data.reload();
    } catch (e) {
      setError(ErrorText(e));
    }
  }
  const [emptyTitle, emptyDescription] = emptyStates[resource] || ["Nenhum resultado nesta página", "Os dados disponíveis aparecerão aqui."];
  return (
    <section className={withStyles(viewStyles, "admin-data-card")} aria-label={titles[resource] || "Dados administrativos"}>
      {resource === "subscriptions" && (
        <div className={withStyles(viewStyles, "admin-section-toolbar")}>
          <div>
            <strong>Programa Beta</strong>
            <div className={withStyles(viewStyles, "hint")}>
              Encerramento em massa preserva contas, pacientes e dados e migra
              apenas contas BETA para Trial.
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={endAllBeta}>
            Encerrar Beta em massa
          </Button>
        </div>
      )}
      <Resource {...data} loadingVariant="list">
        {error && <Message error>{error}</Message>}
        {message && <Message>{message}</Message>}
        {!data.data?.length ? (
          <Empty title={emptyTitle}>
            {emptyDescription}
          </Empty>
        ) : (
          <div className={withStyles(viewStyles, "table-scroll admin-table-scroll")}>
            <table className={withStyles(viewStyles, `admin-table admin-table-${resource}`)}>
              <caption className={withStyles(viewStyles, "sr-only")}>{titles[resource] || "Dados administrativos"}</caption>
              <thead>
                <tr>
                  {columns[resource]?.map(([key, label]) => (
                    <th key={key} scope="col">
                      {label}
                    </th>
                  ))}
                  {[
                    "users",
                    "subscriptions",
                    "relationships",
                    "invitations",
                  ].includes(resource) && <th scope="col">Ações</th>}
                </tr>
              </thead>
              <tbody>
                {data.data.map((r, i) => (
                  <tr key={String(r.id || i)}>
                    {columns[resource]?.map(([key, label]) => (
                      <td key={key} data-label={label}>
                        <AdminCell field={key} value={r[key]} />
                      </td>
                    ))}
                    {resource === "users" && (
                      <td data-label="Ações" className={withStyles(viewStyles, "admin-action-cell")}>
                        {r.role === "ADMIN" ? (
                          <span className={withStyles(viewStyles, "hint")}>
                            Gerenciado por CLI segura
                          </span>
                        ) : (
                          <>
                            {r.role === "PSYCHOLOGIST" && (
                              <Button asChild variant="ghost" size="sm">
                                <Link href={`/admin/psychologists/${String(r.id)}`}>Acesso e plano</Link>
                              </Button>
                            )}
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => toggle(r)}
                            >
                              {r.status === "ACTIVE" ? "Bloquear" : "Reativar"}
                            </Button>
                          </>
                        )}
                      </td>
                    )}
                    {resource === "subscriptions" && (
                      <td data-label="Ações" className={withStyles(viewStyles, "admin-action-cell")}>
                        <AdminActionMenu label="Gerenciar">
                          <Button asChild variant="ghost" size="sm">
                            <Link href={`/admin/psychologists/${String(r.psychologist_id)}`}>Acesso e plano</Link>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => guest(r)}
                          >
                            {r.status === "GUEST" || r.plan_code === "GUEST"
                              ? "Revogar Convidado"
                              : "Conceder Convidado"}
                          </Button>
                          {r.status === "BETA" || r.plan_code === "BETA" ? (
                            <Button variant="ghost" size="sm" onClick={() => beta(r)}>
                              Encerrar Beta
                            </Button>
                          ) : ["TRIALING", "EXPIRED", "SUSPENDED", "PAST_DUE"].includes(String(r.status)) && r.plan_code !== "GUEST" ? (
                            <Button variant="ghost" size="sm" onClick={() => beta(r)}>
                              Conceder Beta
                            </Button>
                          ) : null}
                          {r.status === "TRIALING" && (
                            <Button variant="ghost" size="sm" onClick={() => extendTrial(r)}>
                              Estender período de teste
                            </Button>
                          )}
                        </AdminActionMenu>
                      </td>
                    )}
                    {resource === "relationships" && (
                      <td data-label="Ações" className={withStyles(viewStyles, "admin-action-cell")}>
                        {r.status === "ACTIVE" ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              mutate(
                                `/admin/relationships/${r.id}/end`,
                                undefined,
                                "Vínculo encerrado.",
                                "Encerrar administrativamente este vínculo? O conteúdo clínico continuará indisponível ao Admin.",
                              )
                            }
                          >
                            Encerrar vínculo
                          </Button>
                        ) : (
                          "—"
                        )}
                      </td>
                    )}
                    {resource === "invitations" && (
                      <td data-label="Ações" className={withStyles(viewStyles, "admin-action-cell")}>
                        {r.status === "PENDING" ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              mutate(
                                `/admin/invitations/${r.id}/cancel`,
                                undefined,
                                "Convite cancelado.",
                                "Cancelar este convite pendente?",
                              )
                            }
                          >
                            Cancelar convite
                          </Button>
                        ) : (
                          "—"
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager
          offset={offset}
          count={data.data?.length || 0}
          onChange={setOffset}
        />
      </Resource>
      {confirmation.dialog}
      {trialDateDialog.dialog}
    </section>
  );
}
