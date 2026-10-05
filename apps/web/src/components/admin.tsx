"use client";
import { useState } from "react";
import Link from "next/link";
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
export function AdminHome() {
  const data = useResource<Record<string, number | string>>("/admin/overview");
  const stats = [
    ["patients", "Pacientes"],
    ["psychologists", "Profissionais"],
    ["activeRelationships", "Vínculos ativos"],
    ["currentTrials", "Em teste"],
    ["betaSubscriptions", "Participantes Beta"],
    ["activePaidSubscriptions", "Assinaturas pagas"],
    ["contractedMrrCents", "MRR contratado"],
  ];
  return (
    <>
      <Header
        eyebrow="ADMINISTRAÇÃO"
        title="Visão geral"
        description="A operação do Acolira, com acesso restrito ao necessário."
      />
      <Resource {...data}>
        <div className="stats">
          {stats.map(([key, label]) => (
            <Card className="stat" key={key}>
              <span className="stat-label">{label}</span>
              <strong>
                {key === "contractedMrrCents"
                  ? money(Number(data.data?.[key] || 0))
                  : (data.data?.[key] ?? "—")}
              </strong>
              {key === "contractedMrrCents" && (
                <small>Não equivale à receita recebida</small>
              )}
            </Card>
          ))}
        </div>
      </Resource>
      <Message>
        Este painel não dá acesso ao conteúdo de registros emocionais, notas ou
        áudios dos pacientes.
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
        description="Informações operacionais. Ações relevantes são auditadas."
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
  return <>
    <Header eyebrow="ADMINISTRAÇÃO" title="Visão financeira" description="Assinaturas e valor mensal contratado, sem acesso a dados de pagamento sensíveis." action={<Button variant="outline" onClick={data.reload}>Atualizar</Button>} />
    <Resource {...data}>
      <div className="stats">
        <Card className="stat"><span className="stat-label">MRR contratado</span><strong>{money(data.data?.contractedMrrCents ?? 0)}</strong><small>Estimativa mensal dos contratos ativos.</small></Card>
        <Card className="stat"><span className="stat-label">Assinaturas pagas ativas</span><strong>{data.data?.activePaidSubscriptions ?? 0}</strong></Card>
        <Card className="stat"><span className="stat-label">Contas em teste</span><strong>{data.data?.currentTrials ?? 0}</strong></Card>
        <Card className="stat"><span className="stat-label">Contas Beta</span><strong>{data.data?.betaSubscriptions ?? 0}</strong></Card>
        <Card className="stat"><span className="stat-label">Contas Convidado</span><strong>{data.data?.guestSubscriptions ?? 0}</strong></Card>
      </div>
      <Card><h2>Entenda os valores</h2><p>O MRR contratado normaliza assinaturas anuais por mês. Não equivale a pagamentos recebidos, saldo disponível ou lucro. Beta, Convidado e períodos de teste não geram receita nesta estimativa.</p><div className="row" style={{ marginTop: 20 }}><Button asChild><Link href="/admin/subscriptions">Gerenciar assinaturas</Link></Button><Button asChild variant="outline"><Link href="/admin/plans">Consultar planos</Link></Button></div></Card>
    </Resource>
  </>;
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
  async function toggle(row: Row) {
    if (
      !window.confirm(
        `${row.status === "ACTIVE" ? "Bloquear" : "Reativar"} o acesso desta conta?`,
      )
    )
      return;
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
    if (!window.confirm(confirmText)) return;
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
    if (
      !window.confirm(
        enabled
          ? "Conceder Plano Convidado a esta conta profissional?"
          : "Revogar o Plano Convidado desta conta profissional?",
      )
    )
      return;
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
    if (!window.confirm(confirmText)) return;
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
    if (
      !window.confirm(
        "Encerrar o Beta para todas as participantes ativas? Todas as contas Beta serão migradas para um novo Trial de 30 dias. Contas Convidado não serão alteradas.",
      )
    )
      return;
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
    const value = window.prompt("Nova data final do Trial (AAAA-MM-DD):");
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
  return (
    <Card>
      {resource === "subscriptions" && (
        <div className="row spread" style={{ marginBottom: 16 }}>
          <div>
            <strong>Programa Beta</strong>
            <div className="hint">
              Encerramento em massa preserva contas, pacientes e dados e migra
              apenas BETA → Trial.
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={endAllBeta}>
            Encerrar Beta em massa
          </Button>
        </div>
      )}
      <Resource {...data}>
        {error && <Message error>{error}</Message>}
        {message && <Message>{message}</Message>}
        {!data.data?.length ? (
          <Empty title="Nenhum resultado nesta página">
            Os dados disponíveis aparecerão aqui.
          </Empty>
        ) : (
          <div className="table-scroll">
            <table>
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
                    {columns[resource]?.map(([key]) => (
                      <td key={key}>
                        {r[key] == null ? (
                          "—"
                        ) : ["status", "role"].includes(key) ? (
                          <Status value={String(r[key])} />
                        ) : key === "amount" ? (
                          money(Number(r[key]))
                        ) : /_at$|_end$/.test(key) ? (
                          dateTime(String(r[key]))
                        ) : (
                          String(r[key])
                        )}
                      </td>
                    ))}
                    {resource === "users" && (
                      <td>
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
                      <td>
                        <div className="row">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => guest(r)}
                          >
                            {r.status === "GUEST" || r.plan_code === "GUEST"
                              ? "Revogar convidado"
                              : "Conceder convidado"}
                          </Button>
                          {r.status === "BETA" || r.plan_code === "BETA" ? (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => beta(r)}
                            >
                              Encerrar beta
                            </Button>
                          ) : [
                              "TRIALING",
                              "EXPIRED",
                              "SUSPENDED",
                              "PAST_DUE",
                            ].includes(String(r.status)) &&
                            r.plan_code !== "GUEST" ? (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => beta(r)}
                            >
                              Conceder beta
                            </Button>
                          ) : null}
                          {r.status === "TRIALING" && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => extendTrial(r)}
                            >
                              Estender trial
                            </Button>
                          )}
                        </div>
                      </td>
                    )}
                    {resource === "relationships" && (
                      <td>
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
                      <td>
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
    </Card>
  );
}

function BetaInvitationForm({ onCreated }: { onCreated: () => void }) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [error, setError] = useState("");
  return (
    <Card>
      <h2>Convidar para o Programa Beta</h2>
      <p>
        Acesso gratuito para até 4 pacientes. O convite permite criar conta ou
        entrar com uma conta existente.
      </p>
      <form
        className="stack"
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
    </Card>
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
        title="Operação em segundo plano"
        description="Processos e filas. Os registros de inicializações anteriores também permanecem no histórico."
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
      <div className="stack">
        <Card>
          <h2>Processos</h2>
          <Resource {...data}>
            {data.data?.items.length === 0 && <Empty title="Nenhum processo registrado">Os processos aparecerão após a primeira execução dos workers.</Empty>}
            <p className="hint">
              {data.data?.total} registros · {data.data?.needsAttention}{" "}
              sinalizados para atenção. Exibindo até 100 registros.
            </p>
            <div className="table-scroll">
              <table>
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
                      <td>
                        {queueNames[w.worker] || w.worker}
                        <small className="block">
                          Instância {w.instanceId.slice(0, 8)}
                        </small>
                      </td>
                      <td>
                        <Status value={w.state} />
                      </td>
                      <td>{dateTime(w.observedAt)}</td>
                      <td>
                        {w.lastHealthyCycleAt
                          ? dateTime(w.lastHealthyCycleAt)
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Resource>
        </Card>
        <Card>
          <h2>Filas</h2>
          <Resource {...overview}>
            {overview.data?.queues.length === 0 && <Empty title="Nenhuma fila registrada">Atualize a leitura após a inicialização do processamento em segundo plano.</Empty>}
            <div className="table-scroll">
              <table>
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
                      <td>{queueNames[q.queue] || q.queue}</td>
                      <td>{q.pending}</td>
                      <td>{q.ready}</td>
                      <td>{q.inFlight}</td>
                      <td>{q.succeeded}</td>
                      <td>{q.failed}</td>
                      <td>{q.review}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Resource>
        </Card>
      </div>
    </>
  );
}
