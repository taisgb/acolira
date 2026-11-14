"use client";
import screenStyles from "./PsychologistAccessPlan.module.css";
import { PlanFormActions } from "../components/PlanForm";
import { useCallback, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";
import { Header } from "@/shared/ui/Header";
import { Message } from "@/shared/ui/Message";
import { Status } from "@/shared/ui/Status";
import { Button } from "@/shared/ui/Button/Button";
import { Resource } from "@/shared/feedback/Resource";
import { useResource } from "@/shared/hooks/useResource";
import { dateTime, money } from "@/shared/lib/utils";
import { GrantForm } from "../components/GrantForm";
import { PatientLimitForm } from "../components/PatientLimitForm";
import { PlanActionDialog } from "../components/PlanActionDialog";
import { grantablePlans, PERMISSION_NOTICE, planAccessErrorMessage, reasonLabel } from "../model/plan-access";
import type { AdminPlan, GrantStatus, GrantView, PlanAccess } from "../model/plan-access";

const GRANT_STATUS: Record<GrantStatus, string> = { ACTIVE: "Vigente", SCHEDULED: "Agendada", EXPIRED: "Vencida", REVOKED: "Revogada" };
const PAYMENT_STATUS = { APPROVED: "Aprovado", REJECTED: "Recusado", REVERSED: "Estornado" } as const;
const CYCLE = { MONTHLY: "mensal", ANNUAL: "anual" } as const;
const PROGRAM = { BETA: "Programa Beta", GUEST: "Plano Convidado", NONE: "Nenhum programa especial" } as const;

function Section({ id, title, hint, children }: { id: string; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className={"plan-section" + " " + screenStyles["plan-section"]} aria-labelledby={`${id}-title`}>
      <div className={"plan-section-heading" + " " + screenStyles["plan-section-heading"]}>
        <h2 id={`${id}-title`}>{title}</h2>
        {hint && <p className="hint">{hint}</p>}
      </div>
      {children}
    </section>
  );
}
function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className={"plan-facts" + " " + screenStyles["plan-facts"]}>
      {items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
  );
}
const when = (value: string | null) => (value ? dateTime(value) : "—");

function GrantSummary({ grant }: { grant: GrantView }) {
  return (
    <Facts items={[
      ["Plano", grant.planName],
      ["Situação", GRANT_STATUS[grant.status]],
      ["Período", `${dateTime(grant.startsAt)} até ${dateTime(grant.endsAt)}`],
      ["Motivo", reasonLabel(grant.reasonCode)],
      ["Justificativa", grant.justification],
    ]} />
  );
}

export function PsychologistAccessPlan({ id }: { id: string }) {
  const path = `/admin/psychologists/${id}/access-plan`;
  const view = useResource<PlanAccess>(path);
  const permissions = useResource<{ planGrants: boolean }>("/admin/me/permissions");
  const canManage = permissions.data?.planGrants === true;
  const plans = useResource<AdminPlan[]>(canManage ? "/admin/plans?limit=100&offset=0" : null);
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; message: string } | null>(null);
  const [revoking, setRevoking] = useState<GrantView | null>(null);
  const [removingLimit, setRemovingLimit] = useState(false);
  const { replace } = view;

  const refresh = useCallback(async () => {
    try { replace(await api<PlanAccess>(path)); } catch (e) { setFeedback({ kind: "error", message: planAccessErrorMessage(e) }); }
  }, [path, replace]);
  const notify = useCallback((kind: "success" | "error", message: string) => setFeedback({ kind, message }), []);

  const data = view.data;
  const grantPlans = grantablePlans(plans.data ?? []);
  const readOnlyHint = "plan-readonly-note";

  return (
    <>
      <Header
        eyebrow="ADMINISTRAÇÃO"
        title="Acesso e plano"
        description={data ? `${data.psychologist.displayName}. Concessões e limites são auditados e não alteram o pagamento real.` : "Assinatura, concessões e limite de pacientes da profissional."}
        action={<Button asChild variant="outline" size="sm"><Link href="/admin/users"><ArrowLeft aria-hidden="true" /> Pessoas</Link></Button>}
      />
      <Resource loading={view.loading} error={view.error} errorCode={"errorCode" in view ? view.errorCode : undefined} reload={view.reload} errorTitle="Não foi possível abrir Acesso e plano">
        {data && (
          <div className={"plan-access" + " " + screenStyles["plan-access"]}>
            <div aria-live="polite" className={"plan-feedback" + " " + screenStyles["plan-feedback"]}>
              {feedback && <Message error={feedback.kind === "error"}>{feedback.message}</Message>}
            </div>
            {permissions.loading ? (
              <p className="hint" role="status">Verificando permissões…</p>
            ) : !canManage ? (
              <p id={readOnlyHint} className="notice" role="status">
                {permissions.error ? "Não foi possível confirmar suas permissões. Esta área está em modo somente leitura." : PERMISSION_NOTICE}
              </p>
            ) : null}

            <Section id="plan-subscription" title="Plano e assinatura comercial" hint="Somente leitura. A concessão nunca altera a assinatura.">
              {data.subscription ? (
                <Facts items={[
                  ["Plano", `${data.subscription.planName} (${data.subscription.planCode})`],
                  ["Situação", <Status key="s" value={data.subscription.displayStatus} />],
                  ["Ciclo", data.subscription.billingCycle ? `${CYCLE[data.subscription.billingCycle]}, ${money(data.subscription.amountCents)}` : "Sem cobrança"],
                  ["Período atual", data.subscription.currentPeriodEnd ? `${when(data.subscription.currentPeriodStart)} até ${when(data.subscription.currentPeriodEnd)}` : "—"],
                  ["Válida agora", data.subscription.validNow ? "Sim" : "Não"],
                  ["Acesso efetivo", `${data.effective.hasAccess ? "Com acesso" : "Sem acesso"}${data.effective.features.length ? `. Recursos: ${data.effective.features.join(", ")}` : ""}`],
                ]} />
              ) : <p className="hint">Esta profissional ainda não tem assinatura registrada.</p>}
            </Section>

            <Section id="plan-payment" title="Situação real do pagamento" hint="Vem do provedor de pagamento; não é afetada por concessões.">
              <Facts items={[
                ["Assinatura", data.payment.subscriptionStatus ?? "—"],
                ["Pago até", when(data.payment.paidUntil)],
                ["Checkout pendente", data.payment.pendingCheckout ? "Sim" : "Não"],
                ["Último pagamento", data.payment.lastPayment
                  ? `${PAYMENT_STATUS[data.payment.lastPayment.status]}, ${money(data.payment.lastPayment.amountCents)}, recebido em ${dateTime(data.payment.lastPayment.receivedAt)}`
                  : "Nenhum pagamento registrado"],
              ]} />
            </Section>

            <Section id="plan-program" title="Beta ou Convidado" hint="Programas internos, separados das concessões e sem expiração por concessão.">
              <Facts items={[
                ["Programa", PROGRAM[data.program.kind]],
                ["Biblioteca Terapêutica (Beta)", data.program.therapeuticLibraryBetaEnabled ? "Ativa" : "Inativa"],
              ]} />
            </Section>

            <Section id="plan-trial" title="Período de teste">
              {data.trial.startedAt || data.trial.endsAt ? (
                <Facts items={[["Início", when(data.trial.startedAt)], ["Fim", when(data.trial.endsAt)], ["Situação", data.trial.active ? "Em andamento" : "Encerrado"]]} />
              ) : <p className="hint">Sem período de teste registrado.</p>}
            </Section>

            <Section id="plan-grant" title="Concessão de plano" hint="Acesso com início e fim, de até 90 dias por operação. Renovar é criar uma nova concessão começando no fim da anterior.">
              {data.currentGrant ? (
                <div className={"plan-current" + " " + screenStyles["plan-current"]}>
                  <GrantSummary grant={data.currentGrant} />
                  <Button variant="outline" size="sm" disabled={!canManage} aria-describedby={canManage ? undefined : readOnlyHint} onClick={() => setRevoking(data.currentGrant)}>Revogar concessão</Button>
                </div>
              ) : <p className="hint">Nenhuma concessão vigente.</p>}
              {data.scheduledGrant && (
                <div className={"plan-current" + " " + screenStyles["plan-current"]}>
                  <p className={"plan-subtitle" + " " + screenStyles["plan-subtitle"]}>Agendada</p>
                  <GrantSummary grant={data.scheduledGrant} />
                  <Button variant="outline" size="sm" disabled={!canManage} aria-describedby={canManage ? undefined : readOnlyHint} onClick={() => setRevoking(data.scheduledGrant)}>Revogar concessão agendada</Button>
                </div>
              )}
              {canManage ? (
                <>
                  <h3 className={"plan-subtitle" + " " + screenStyles["plan-subtitle"]}>Nova concessão</h3>
                  {plans.loading ? <p className="hint" role="status">Carregando planos…</p>
                    : plans.error ? <p className="notice error" role="alert">{plans.error}</p>
                    : !grantPlans.length ? <p className="hint">Nenhum plano pago ativo disponível para conceder.</p>
                    : <GrantForm psychologistId={id} plans={grantPlans} onDone={refresh} onFeedback={notify} />}
                </>
              ) : <Button disabled aria-describedby={readOnlyHint}>Nova concessão</Button>}
            </Section>

            <Section id="plan-limit" title="Limite de pacientes" hint="O limite personalizado prevalece sobre o do plano. Reduzir nunca encerra vínculos existentes.">
              <Facts items={[
                ["Limite padrão", data.patientLimit.default ?? "—"],
                ["Limite personalizado", data.patientLimit.individual ?? "Não definido"],
                ["Limite efetivo", data.patientLimit.effective ?? "—"],
                ["Vínculos ativos", data.patientLimit.activeRelationships],
              ]} />
              {canManage ? (
                <>
                  <PatientLimitForm psychologistId={id} effective={data.patientLimit.effective} activeRelationships={data.patientLimit.activeRelationships} onDone={refresh} onFeedback={notify} />
                  {data.patientLimit.individual !== null && (
                    <PlanFormActions className="plan-form-actions"><Button variant="outline" onClick={() => setRemovingLimit(true)}>Remover limite personalizado</Button></PlanFormActions>
                  )}
                </>
              ) : (
                <PlanFormActions className="plan-form-actions">
                  <Button disabled aria-describedby={readOnlyHint}>Definir limite</Button>
                  {data.patientLimit.individual !== null && <Button variant="outline" disabled aria-describedby={readOnlyHint}>Remover limite personalizado</Button>}
                </PlanFormActions>
              )}
            </Section>

            <Section id="plan-history" title="Histórico">
              <h3 className={"plan-subtitle" + " " + screenStyles["plan-subtitle"]}>Concessões</h3>
              {data.history.grants.length ? (
                <div className="table-scroll admin-table-scroll"><table className={"admin-table plan-history-table" + " " + screenStyles["plan-history-table"]}>
                  <caption className="sr-only">Histórico de concessões de plano</caption>
                  <thead><tr><th scope="col">Plano</th><th scope="col">Período</th><th scope="col">Situação</th><th scope="col">Motivo</th></tr></thead>
                  <tbody>{data.history.grants.map((g) => (
                    <tr key={g.id}>
                      <td data-label="Plano">{g.planName}</td>
                      <td data-label="Período">{dateTime(g.startsAt)} até {dateTime(g.endsAt)}</td>
                      <td data-label="Situação">{GRANT_STATUS[g.status]}{g.revokedAt ? ` em ${dateTime(g.revokedAt)}` : ""}</td>
                      <td data-label="Motivo">{reasonLabel(g.reasonCode)}: {g.justification}{g.revokeJustification ? ` Revogação (${reasonLabel(g.revokeReasonCode)}): ${g.revokeJustification}` : ""}</td>
                    </tr>))}</tbody>
                </table></div>
              ) : <p className="hint">Nenhuma concessão registrada.</p>}
              <h3 className={"plan-subtitle" + " " + screenStyles["plan-subtitle"]}>Limites personalizados</h3>
              {data.history.patientLimits.length ? (
                <div className="table-scroll admin-table-scroll"><table className={"admin-table plan-history-table" + " " + screenStyles["plan-history-table"]}>
                  <caption className="sr-only">Histórico de limites personalizados</caption>
                  <thead><tr><th scope="col">Limite</th><th scope="col">Definido em</th><th scope="col">Situação</th><th scope="col">Motivo</th></tr></thead>
                  <tbody>{data.history.patientLimits.map((l) => (
                    <tr key={l.id}>
                      <td data-label="Limite">{l.limit}</td>
                      <td data-label="Definido em">{dateTime(l.createdAt)}</td>
                      <td data-label="Situação">{l.active ? "Em vigor" : l.clearKind === "REMOVED" ? `Removido em ${when(l.clearedAt)}` : `Substituído em ${when(l.clearedAt)}`}</td>
                      <td data-label="Motivo">{reasonLabel(l.reasonCode)}: {l.justification}</td>
                    </tr>))}</tbody>
                </table></div>
              ) : <p className="hint">Nenhum limite personalizado registrado.</p>}
            </Section>
          </div>
        )}
      </Resource>

      {revoking && (
        <PlanActionDialog
          title="Revogar esta concessão?"
          confirmLabel="Revogar concessão"
          onClose={() => setRevoking(null)}
          onSubmit={async (reason) => {
            await api(`/admin/plan-grants/${revoking.id}/revoke`, "POST", reason);
            setRevoking(null);
            notify("success", "Concessão revogada. O efeito é imediato.");
            await refresh();
          }}
        >
          <p>A concessão de {revoking.planName} deixa de valer agora. Recursos que dependiam só dela ficam indisponíveis; a assinatura comercial não é alterada.</p>
        </PlanActionDialog>
      )}
      {removingLimit && data && (
        <PlanActionDialog
          title="Remover o limite personalizado?"
          confirmLabel="Remover limite"
          onClose={() => setRemovingLimit(false)}
          onSubmit={async (reason) => {
            await api(`/admin/psychologists/${id}/patient-limit/clear`, "POST", reason);
            setRemovingLimit(false);
            notify("success", "Limite personalizado removido. Vale novamente o limite do plano.");
            await refresh();
          }}
        >
          <p>Volta a valer o limite padrão{data.patientLimit.default !== null ? ` de ${data.patientLimit.default} pacientes` : ""}. Os vínculos existentes não são encerrados; apenas novos vínculos ficam bloqueados se o limite for menor que o atual.</p>
        </PlanActionDialog>
      )}
    </>
  );
}
