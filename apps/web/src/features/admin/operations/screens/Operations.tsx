"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./Operations.module.css";
import { dateTime } from "@/shared/lib/utils";
import { Empty } from "@/shared/ui/Empty";
import { Header } from "@/shared/ui/Header";
import { Resource } from "@/shared/feedback/Resource";
import { Status } from "@/shared/ui/Status";
import { useResource } from "@/shared/hooks/useResource";
import { Button } from "@/shared/ui/Button/Button";
export const queueNames: Record<string, string> = {
  PASSWORD_MAIL: "Recuperação de senha",
  ACCOUNT_MAIL: "Conta e privacidade",
  CARE_MAIL: "Convites e confirmação de e-mail",
  BILLING_RECOVERY: "Recuperação de checkout",
  STORAGE_CLEANUP: "Limpeza de arquivos",
};

export type Workers = {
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

export type Queues = {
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
      <div className={withStyles(viewStyles, "admin-operations-stack")}>
        <section className={withStyles(viewStyles, "admin-operation-panel")} aria-labelledby="admin-workers-title">
          <div className={withStyles(viewStyles, "admin-operation-heading")}>
            <div>
              <div className={withStyles(viewStyles, "eyebrow")}>PROCESSOS</div>
              <h2 id="admin-workers-title">Workers</h2>
              <p>Instâncias responsáveis por e-mails, cobrança e tarefas de manutenção.</p>
            </div>
            <Resource {...data} loadingVariant="stats">
              <div className={withStyles(viewStyles, "admin-operation-summary")} aria-label="Resumo dos processos">
                <span><strong>{data.data?.total ?? 0}</strong> registros</span>
                <span className={withStyles(viewStyles, (data.data?.needsAttention ?? 0) > 0 ? "needs-attention" : "")}><strong>{data.data?.needsAttention ?? 0}</strong> com atenção</span>
              </div>
            </Resource>
          </div>
          <Resource {...data} loadingVariant="list">
            {data.data?.items.length === 0 ? (
              <Empty title="Nenhum processo registrado">Os processos aparecerão após a primeira execução dos workers.</Empty>
            ) : (
              <div className={withStyles(viewStyles, "table-scroll admin-table-scroll")}>
                <table className={withStyles(viewStyles, "admin-table admin-operations-table")}>
                  <caption className={withStyles(viewStyles, "sr-only")}>Processos em segundo plano</caption>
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
                          <small className={withStyles(viewStyles, "block")}>Instância {w.instanceId.slice(0, 8)}</small>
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

        <section className={withStyles(viewStyles, "admin-operation-panel")} aria-labelledby="admin-queues-title">
          <div className={withStyles(viewStyles, "admin-operation-heading")}>
            <div>
              <div className={withStyles(viewStyles, "eyebrow")}>FILAS</div>
              <h2 id="admin-queues-title">Estado das filas</h2>
              <p>Volume atual de tarefas pendentes, em execução, concluídas ou que exigem revisão.</p>
            </div>
          </div>
          <Resource {...overview} loadingVariant="list">
            {overview.data?.queues.length === 0 ? (
              <Empty title="Nenhuma fila registrada">Atualize a leitura após a inicialização do processamento em segundo plano.</Empty>
            ) : (
              <div className={withStyles(viewStyles, "table-scroll admin-table-scroll")}>
                <table className={withStyles(viewStyles, "admin-table admin-operations-table admin-queue-table")}>
                  <caption className={withStyles(viewStyles, "sr-only")}>Estado das filas de processamento</caption>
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
                        <td data-label="Falhas" className={withStyles(viewStyles, q.failed > 0 ? "admin-cell-attention" : "")}>{q.failed}</td>
                        <td data-label="Revisão" className={withStyles(viewStyles, q.review > 0 ? "admin-cell-attention" : "")}>{q.review}</td>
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
