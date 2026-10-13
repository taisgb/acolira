"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { MoreHorizontal } from "lucide-react";
import { api } from "@/lib/api";
import { dateTime, money } from "@/lib/utils";
import {
  Card,
  Empty,
  ErrorText,
  Header,
  Message,
  Pager,
  Resource,
  Status,
  useConfirmDialog,
  useInputDialog,
  useResource,
} from "./common";
import { Button } from "./ui/button";
type Row = Record<string, unknown>;
const columns: Record<string, [string, string][]> = {
  users: [
    ["display_name", "Nome"],
    ["email", "E-mail"],
    ["role", "Perfil"],
    ["status", "Status"],
  ],
  subscriptions: [
    ["plan_code", "Plano"],
    ["status", "Status"],
    ["amount", "Valor"],
    ["current_period_end", "Fim do período"],
  ],
  plans: [
    ["name", "Plano"],
    ["kind", "Tipo"],
    ["patient_limit", "Limite de pacientes"],
  ],
  relationships: [
    ["patient_id", "Paciente (ID)"],
    ["psychologist_id", "Profissional (ID)"],
    ["status", "Status"],
    ["started_at", "Início"],
  ],
  invitations: [
    ["psychologist_id", "Profissional (ID)"],
    ["status", "Status"],
    ["expires_at", "Expiração"],
  ],
  audit: [
    ["action", "Ação"],
    ["resource_type", "Recurso"],
    ["actor_user_id", "Responsável (ID)"],
    ["created_at", "Data"],
  ],
};
const titles: Record<string, string> = {
  users: "Pessoas",
  subscriptions: "Assinaturas",
  plans: "Planos",
  relationships: "Vínculos",
  invitations: "Convites",
  audit: "Auditoria",
};
const descriptions: Record<string, string> = {
  users: "Contas cadastradas e status de acesso à plataforma.",
  subscriptions: "Planos ativos, períodos de teste e acessos internos.",
  plans: "Configuração operacional dos planos cadastrados.",
  relationships: "Vínculos entre profissionais e pacientes, sem acesso ao conteúdo clínico.",
  invitations: "Convites administrativos e participação no Programa Beta.",
  audit: "Registro de ações administrativas e eventos operacionais.",
};
const planLabels: Record<string, string> = {
  ESSENTIAL: "Essencial",
  PROFESSIONAL: "Profissional",
  ADVANCED: "Avançado",
  BETA: "Beta",
  GUEST: "Convidado",
  TRIAL: "Teste",
};
const planKindLabels: Record<string, string> = {
  PUBLIC: "Público",
  INTERNAL: "Interno",
  SYSTEM: "Sistema",
};
const emptyStates: Record<string, [string, string]> = {
  users: ["Nenhuma conta encontrada", "As contas cadastradas aparecerão aqui."],
  subscriptions: ["Nenhuma assinatura encontrada", "Assinaturas e acessos internos aparecerão aqui."],
  plans: ["Nenhum plano encontrado", "Os planos configurados aparecerão aqui."],
  relationships: ["Nenhum vínculo encontrado", "Os vínculos entre profissionais e pacientes aparecerão aqui."],
  invitations: ["Nenhum convite encontrado", "Convites enviados pela administração aparecerão aqui."],
  audit: ["Nenhum evento de auditoria", "As ações administrativas auditadas aparecerão aqui."],
};

function AdminCell({ field, value }: { field: string; value: unknown }) {
  if (value == null) return <>—</>;
  if (["status", "role"].includes(field)) return <Status value={String(value)} />;
  if (field === "plan_code") return <>{planLabels[String(value)] || String(value)}</>;
  if (field === "kind") return <>{planKindLabels[String(value)] || String(value)}</>;
  if (field === "amount") return <>{money(Number(value))}</>;
  if (/_at$|_end$/.test(field)) return <>{dateTime(String(value))}</>;
  if (/_id$/.test(field) || field === "actor_user_id") {
    return <code className="admin-id-value">{String(value)}</code>;
  }
  return <>{String(value)}</>;
}

function AdminActionMenu({ label = "Ações", children }: { label?: string; children: ReactNode }) {
  return (
    <details className="admin-action-menu">
      <summary aria-label={label}>
        <span>{label}</span>
        <MoreHorizontal size={17} aria-hidden="true" />
      </summary>
      <div className="admin-action-menu-popover">{children}</div>
    </details>
  );
}
export function AdminHome() {
  const data = useResource<Record<string, number | string>>("/admin/overview");
  const accountStats = [
    ["psychologists", "Profissionais"],
    ["patients", "Pacientes"],
    ["activeRelationships", "Vínculos ativos"],
  ];
  const accessStats = [
    ["currentTrials", "Em teste"],
    ["betaSubscriptions", "Participantes Beta"],
    ["activePaidSubscriptions", "Assinaturas pagas"],
  ];

  return (
    <>
      <Header
        eyebrow="ADMINISTRAÇÃO"
        title="Visão geral"
        description="Indicadores operacionais da plataforma, sem exposição de conteúdo clínico."
      />
      <Resource {...data} loadingVariant="stats">
        <div className="admin-overview-stack">
          <section className="admin-overview-section" aria-labelledby="admin-accounts-title">
            <div className="admin-overview-heading">
              <div>
                <div className="eyebrow">GESTÃO</div>
                <h2 id="admin-accounts-title">Contas e vínculos</h2>
              </div>
              <Link href="/admin/users" className="text-link">Gerenciar pessoas</Link>
            </div>
            <div className="stats admin-stats admin-stats-primary">
              {accountStats.map(([key, label]) => (
                <Card className="stat admin-stat" key={key}>
                  <span className="stat-label">{label}</span>
                  <strong>{data.data?.[key] ?? "—"}</strong>
                </Card>
              ))}
            </div>
          </section>

          <section className="admin-overview-section" aria-labelledby="admin-access-title">
            <div className="admin-overview-heading">
              <div>
                <div className="eyebrow">ACESSO E RECEITA</div>
                <h2 id="admin-access-title">Assinaturas e acessos</h2>
              </div>
              <Link href="/admin/subscriptions" className="text-link">Gerenciar assinaturas</Link>
            </div>
            <div className="admin-overview-finance-grid">
              <div className="stats admin-stats admin-stats-access">
                {accessStats.map(([key, label]) => (
                  <Card className="stat admin-stat" key={key}>
                    <span className="stat-label">{label}</span>
                    <strong>{data.data?.[key] ?? "—"}</strong>
                  </Card>
                ))}
              </div>
              <Card className="admin-mrr-card">
                <span className="stat-label">MRR contratado</span>
                <strong>{money(Number(data.data?.contractedMrrCents || 0))}</strong>
                <small>Valor mensal normalizado dos contratos ativos. Não equivale à receita recebida.</small>
                <Link href="/admin/financeiro" className="text-link">Ver visão financeira</Link>
              </Card>
            </div>
          </section>
        </div>
      </Resource>
      <Message>
        O painel administrativo é operacional e não dá acesso aos registros emocionais, conteúdos de Sessão ou áudios dos pacientes.
      </Message>
    </>
  );
}
export function AdminList({ resource }: { resource: string }) {
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  return (
    <>
      <Header
        eyebrow="ADMINISTRAÇÃO"
        title={titles[resource] || "Administração"}
        description={descriptions[resource] || "Informações operacionais. Ações relevantes são auditadas."}
      />
      {resource === "invitations" && <BetaInvitationForm onCreated={() => { setOffset(0); setRevision((value) => value + 1); }} />}
      <AdminPage
        key={`${resource}-${offset}-${revision}`}
        resource={resource}
        offset={offset}
        setOffset={setOffset}
      />
    </>
  );
}
export function Finance() {
  const data = useResource<Record<string, number>>("/admin/overview");
  const accessStats = [
    ["activePaidSubscriptions", "Assinaturas pagas"],
    ["currentTrials", "Em teste"],
    ["betaSubscriptions", "Programa Beta"],
    ["guestSubscriptions", "Plano Convidado"],
  ];
  return (
    <>
      <Header
        eyebrow="ADMINISTRAÇÃO"
        title="Visão financeira"
        description="Contratos e distribuição das contas por modalidade, sem dados sensíveis de pagamento."
        action={<Button variant="outline" onClick={data.reload}>Atualizar</Button>}
      />
      <Resource {...data} loadingVariant="stats">
        <div className="admin-finance-layout">
          <Card className="admin-finance-primary">
            <div className="eyebrow">RECEITA CONTRATADA</div>
            <span className="stat-label">MRR contratado</span>
            <strong>{money(data.data?.contractedMrrCents ?? 0)}</strong>
            <p>Valor mensal normalizado das assinaturas pagas ativas.</p>
          </Card>
          <div className="stats admin-stats admin-finance-access-stats">
            {accessStats.map(([key, label]) => (
              <Card className="stat admin-stat" key={key}>
                <span className="stat-label">{label}</span>
                <strong>{data.data?.[key] ?? 0}</strong>
              </Card>
            ))}
          </div>
        </div>
        <section className="admin-finance-explainer" aria-labelledby="admin-finance-explainer-title">
          <div>
            <h2 id="admin-finance-explainer-title">Como interpretar</h2>
            <p>O MRR contratado normaliza assinaturas anuais por mês. Não representa pagamentos recebidos, saldo disponível ou lucro. Beta, Convidado e períodos de teste não geram receita nesta estimativa.</p>
          </div>
          <div className="row admin-card-actions">
            <Button asChild><Link href="/admin/subscriptions">Gerenciar assinaturas</Link></Button>
            <Button asChild variant="outline"><Link href="/admin/plans">Consultar planos</Link></Button>
          </div>
        </section>
      </Resource>
    </>
  );
}
function AdminPage({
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
    <section className="admin-data-card" aria-label={titles[resource] || "Dados administrativos"}>
      {resource === "subscriptions" && (
        <div className="admin-section-toolbar">
          <div>
            <strong>Programa Beta</strong>
            <div className="hint">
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
          <div className="table-scroll admin-table-scroll">
            <table className={`admin-table admin-table-${resource}`}>
              <caption className="sr-only">{titles[resource] || "Dados administrativos"}</caption>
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
                      <td data-label="Ações" className="admin-action-cell">
                        {r.role === "ADMIN" ? (
                          <span className="hint">
                            Gerenciado por CLI segura
                          </span>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => toggle(r)}
                          >
                            {r.status === "ACTIVE" ? "Bloquear" : "Reativar"}
                          </Button>
                        )}
                      </td>
                    )}
                    {resource === "subscriptions" && (
                      <td data-label="Ações" className="admin-action-cell">
                        <AdminActionMenu label="Gerenciar">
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
                      <td data-label="Ações" className="admin-action-cell">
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
                      <td data-label="Ações" className="admin-action-cell">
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

function BetaInvitationForm({ onCreated }: { onCreated: () => void }) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [error, setError] = useState("");
  return (
    <section className="admin-beta-invite" aria-labelledby="admin-beta-invite-title">
      <div className="admin-beta-invite-copy">
        <div className="eyebrow">PROGRAMA BETA</div>
        <h2 id="admin-beta-invite-title">Convidar profissional</h2>
        <p>Acesso interno e gratuito, limitado a 4 pacientes durante o Beta.</p>
      </div>
      <form
        className="admin-beta-invite-form"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget;
          setBusy(true);
          setMessage("");
          setError("");
          try {
            await api("/admin/beta/invitations", "POST", {
              email: new FormData(form).get("email"),
            });
            form.reset();
            setMessage("Convite preparado para envio por e-mail.");
            onCreated();
          } catch (e) {
            setError(ErrorText(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          E-mail
          <input name="email" type="email" required autoComplete="off" />
        </label>
        <Button disabled={busy}>Enviar convite Beta</Button>
      </form>
      {message && <Message>{message}</Message>}
      {error && <Message error>{error}</Message>}
    </section>
  );
}

const queueNames: Record<string, string> = {
  PASSWORD_MAIL: "Recuperação de senha",
  ACCOUNT_MAIL: "Conta e privacidade",
  CARE_MAIL: "Convites e confirmação de e-mail",
  BILLING_RECOVERY: "Recuperação de checkout",
  STORAGE_CLEANUP: "Limpeza de arquivos",
};
type Workers = {
  total: number;
  needsAttention: number;
  sampledAt: string;
  items: {
    instanceId: string;
    worker: string;
    state: string;
    observedAt: string;
    lastHealthyCycleAt: string | null;
  }[];
};
type Queues = {
  sampledAt: string;
  queues: {
    queue: string;
    pending: number;
    ready: number;
    inFlight: number;
    failed: number;
    review: number;
    succeeded: number;
  }[];
};
export function Operations() {
  const data = useResource<Workers>("/admin/background-jobs/workers?limit=100");
  const overview = useResource<Queues>("/admin/background-jobs/overview");
  return (
    <>
      <Header
        eyebrow="ADMINISTRAÇÃO"
        title="Processamento"
        description="Saúde dos processos e das filas executadas em segundo plano."
        action={
          <Button
            variant="outline"
            onClick={() => {
              data.reload();
              overview.reload();
            }}
          >
            Atualizar leitura
          </Button>
        }
      />
      <div className="admin-operations-stack">
        <section className="admin-operation-panel" aria-labelledby="admin-workers-title">
          <div className="admin-operation-heading">
            <div>
              <div className="eyebrow">PROCESSOS</div>
              <h2 id="admin-workers-title">Workers</h2>
              <p>Instâncias responsáveis por e-mails, cobrança e tarefas de manutenção.</p>
            </div>
            <Resource {...data} loadingVariant="stats">
              <div className="admin-operation-summary" aria-label="Resumo dos processos">
                <span><strong>{data.data?.total ?? 0}</strong> registros</span>
                <span className={(data.data?.needsAttention ?? 0) > 0 ? "needs-attention" : ""}><strong>{data.data?.needsAttention ?? 0}</strong> com atenção</span>
              </div>
            </Resource>
          </div>
          <Resource {...data} loadingVariant="list">
            {data.data?.items.length === 0 ? (
              <Empty title="Nenhum processo registrado">Os processos aparecerão após a primeira execução dos workers.</Empty>
            ) : (
              <div className="table-scroll admin-table-scroll">
                <table className="admin-table admin-operations-table">
                  <caption className="sr-only">Processos em segundo plano</caption>
                  <thead>
                    <tr>
                      <th>Processo</th>
                      <th>Status</th>
                      <th>Último sinal</th>
                      <th>Último ciclo saudável</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.data?.items.map((w) => (
                      <tr key={w.instanceId + w.worker}>
                        <td data-label="Processo">
                          {queueNames[w.worker] || w.worker}
                          <small className="block">Instância {w.instanceId.slice(0, 8)}</small>
                        </td>
                        <td data-label="Status"><Status value={w.state} /></td>
                        <td data-label="Último sinal">{dateTime(w.observedAt)}</td>
                        <td data-label="Último ciclo saudável">{w.lastHealthyCycleAt ? dateTime(w.lastHealthyCycleAt) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Resource>
        </section>

        <section className="admin-operation-panel" aria-labelledby="admin-queues-title">
          <div className="admin-operation-heading">
            <div>
              <div className="eyebrow">FILAS</div>
              <h2 id="admin-queues-title">Estado das filas</h2>
              <p>Volume atual de tarefas pendentes, em execução, concluídas ou que exigem revisão.</p>
            </div>
          </div>
          <Resource {...overview} loadingVariant="list">
            {overview.data?.queues.length === 0 ? (
              <Empty title="Nenhuma fila registrada">Atualize a leitura após a inicialização do processamento em segundo plano.</Empty>
            ) : (
              <div className="table-scroll admin-table-scroll">
                <table className="admin-table admin-operations-table admin-queue-table">
                  <caption className="sr-only">Estado das filas de processamento</caption>
                  <thead>
                    <tr>
                      <th>Fila</th>
                      <th>Pendentes</th>
                      <th>Prontos</th>
                      <th>Em execução</th>
                      <th>Concluídos</th>
                      <th>Falhas</th>
                      <th>Revisão</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.data?.queues.map((q) => (
                      <tr key={q.queue}>
                        <td data-label="Fila">{queueNames[q.queue] || q.queue}</td>
                        <td data-label="Pendentes">{q.pending}</td>
                        <td data-label="Prontos">{q.ready}</td>
                        <td data-label="Em execução">{q.inFlight}</td>
                        <td data-label="Concluídos">{q.succeeded}</td>
                        <td data-label="Falhas" className={q.failed > 0 ? "admin-cell-attention" : ""}>{q.failed}</td>
                        <td data-label="Revisão" className={q.review > 0 ? "admin-cell-attention" : ""}>{q.review}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Resource>
        </section>
      </div>
    </>
  );
}

