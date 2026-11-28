"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./Billing.module.css";
import { useRef, useState } from "react";
import { ArrowUpRight, Check, History } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { dateTime, money } from "@/shared/lib/utils";
import type { Patient, Plan, Subscription } from "@/lib/types";
import { Card } from "@/shared/ui/Card";
import { ErrorText } from "@/shared/lib/error-text";
import { Header } from "@/shared/ui/Header";
import { Message } from "@/shared/ui/Message";
import { Resource } from "@/shared/feedback/Resource";
import { Status } from "@/shared/ui/Status";
import { useConfirmDialog } from "@/shared/hooks/useConfirmDialog";
import { useResource } from "@/shared/hooks/useResource";
import { Button } from "@/shared/ui/Button/Button";
type CheckoutAttempt = { key: string; priceId: string };

const planCopy: Record<string, { description: string }> = {
  ESSENTIAL: {
    description: "Para organizar o acompanhamento emocional e os registros entre sessões.",
  },
  PROFESSIONAL: {
    description: "Para uma rotina clínica com mais pacientes e recursos de acompanhamento.",
  },
  ADVANCED: {
    description: "Para ampliar o atendimento e personalizar a experiência profissional.",
  },
};

function planFeatureLabels(plan: Plan) {
  const labels = [
    "Registros emocionais e histórico",
    "Assuntos para a próxima sessão",
  ];
  if (plan.features.SELF_GUIDED_TOOLS) labels.push("Práticas autoguiadas para pacientes");
  if (plan.features.AUDIO_SESSION_ITEMS) labels.push("Áudios de até 1 minuto na área de Sessão");
  if (plan.features.ADVANCED_ANALYTICS) labels.push("Indicadores de acompanhamento");
  if (plan.features.PDF_REPORTS) labels.push("Relatórios em PDF");
  if (plan.features.THERAPEUTIC_LIBRARY) labels.push("Biblioteca terapêutica para indicação");
  if (plan.features.PROFESSIONAL_SPACE) labels.push("Espaço profissional personalizado");
  if (plan.features.PROFESSIONAL_SUBDOMAIN) labels.push("Endereço personalizado para o seu espaço");
  return labels;
}
function storedAttempt(userId: string): CheckoutAttempt | null {
  try {
    const value = JSON.parse(
      sessionStorage.getItem("acolira-checkout:" + userId) || "null",
    );
    return value &&
      /^[a-f0-9-]{36}$/.test(value.key) &&
      /^[a-f0-9-]{36}$/.test(value.priceId)
      ? value
      : null;
  } catch {
    return null;
  }
}
export function Billing({ userId }: { userId: string }) {
  const plans = useResource<Plan[]>("/plans"),
    sub = useResource<Subscription>("/subscriptions/me"),
    patients = useResource<Patient[]>("/psychologist/patients?limit=100&offset=0");
  const [annual, setAnnual] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [checkout, setCheckout] = useState<{
      id: string;
      url: string | null;
    } | null>(null),
    [pending, setPending] = useState<CheckoutAttempt | null>(() =>
      storedAttempt(userId),
    );
  const confirmation = useConfirmDialog();
  const keys = useRef<Record<string, string>>({});
  async function buy(priceId: string) {
    setBusy(true);
    setError("");
    const key = (keys.current[priceId] ??=
      pending?.priceId === priceId ? pending.key : crypto.randomUUID());
    try {
      sessionStorage.setItem(
        "acolira-checkout:" + userId,
        JSON.stringify({ key, priceId }),
      );
      const result = await api<{ id: string; url: string }>(
        "/billing/checkouts",
        "POST",
        { priceId },
        { "idempotency-key": key },
      );
      setCheckout(result);
      setPending(null);
    } catch (e) {
      setError(ErrorText(e));
      if (e instanceof ApiError && [400, 403, 404].includes(e.status)) {
        sessionStorage.removeItem("acolira-checkout:" + userId);
        setPending(null);
      } else setPending({ key, priceId });
    } finally {
      setBusy(false);
    }
  }
  async function recover() {
    if (!pending) return;
    setBusy(true);
    setError("");
    try {
      const c = await api<{ id: string; url: string | null }>(
        "/billing/checkouts/by-key/" + pending.key,
      );
      const result = await api<{ id: string; url: string | null }>(
        `/billing/checkouts/${c.id}/reconcile`,
        "POST",
        {},
      );
      setCheckout(result);
      if (result.url) setPending(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        await buy(pending.priceId);
        return;
      }
      setError(ErrorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function schedule(priceId: string) {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ status: "SCHEDULED"; effectiveAt: string }>(
        "/subscriptions/me/change-plan",
        "POST",
        { priceId },
        { "idempotency-key": crypto.randomUUID() },
      );
      setError("");
      setMessage(`Alteração agendada para ${dateTime(result.effectiveAt)}.`);
      sub.reload();
    } catch (e) {
      setError(ErrorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function cancel() {
    if (!sub.data?.current_checkout_id) return;
    if (!(await confirmation.confirm({
      title: "Solicitar cancelamento?",
      description: "O acesso permanece disponível até o fim do período pago, conforme as condições da assinatura.",
      confirmLabel: "Solicitar cancelamento",
      destructive: true,
    }))) return;
    setBusy(true);
    try {
      await api(
        `/billing/checkouts/${sub.data.current_checkout_id}/cancel`,
        "POST",
      );
      sub.reload();
    } catch (e) {
      setError(ErrorText(e));
    } finally {
      setBusy(false);
    }
  }
  const currentPlan = plans.data?.find((plan) => plan.code === sub.data?.plan_code);
  const activePatientCount = patients.data?.length;

  return (
    <>
      <Header
        eyebrow="SEU ESPAÇO PROFISSIONAL"
        title="Plano e assinatura"
        description="Consulte seu plano atual e compare limites e recursos disponíveis."
      />
      <Resource {...sub}>
        {sub.data && (
          <Card className={withStyles(viewStyles, "billing-current-card")}>
            <div className={withStyles(viewStyles, "row spread")}>
              <div>
                <div className={withStyles(viewStyles, "eyebrow")}>PLANO ATUAL</div>
                <h2>{sub.data.plan_name}</h2>
              </div>
              <Status value={sub.data.status} />
            </div>
            <p className={withStyles(viewStyles, "hint billing-current-copy")}>
              {sub.data.status === "TRIALING"
                ? `Período de teste até ${dateTime(sub.data.trial_ends_at)}`
                : sub.data.status === "BETA"
                  ? `Participação no programa Beta. Conta interna e gratuita${currentPlan ? `, com limite de ${currentPlan.patient_limit} pacientes ativos` : ""}.`
                : sub.data.current_period_end
                  ? `Período atual até ${dateTime(sub.data.current_period_end)}`
                  : "Confira abaixo os recursos disponíveis."}
            </p>
            <div className={withStyles(viewStyles, "billing-current-meta")}>
              {currentPlan && activePatientCount !== undefined && (
                <div>
                  <span>Pacientes ativos</span>
                  <strong>{activePatientCount} de {currentPlan.patient_limit}</strong>
                </div>
              )}
              {sub.data.billing_cycle && (
                <div>
                  <span>Cobrança</span>
                  <strong>{sub.data.billing_cycle === "ANNUAL" ? "Anual" : "Mensal"}</strong>
                </div>
              )}
              {sub.data.current_period_end && (
                <div>
                  <span>Próxima referência</span>
                  <strong>{dateTime(sub.data.current_period_end)}</strong>
                </div>
              )}
            </div>
            {sub.data.current_checkout_id && (
              <Button disabled={busy} variant="ghost" onClick={cancel}>
                Solicitar cancelamento
              </Button>
            )}
          </Card>
        )}
      </Resource>
      <section className={withStyles(viewStyles, "billing-options-header")}>
        <div>
          <h2>Planos disponíveis</h2>
          <p className={withStyles(viewStyles, "hint")}>Escolha de acordo com o volume de pacientes e os recursos que fazem sentido para a sua rotina. O acesso dos pacientes é sempre gratuito.</p>
        </div>
        <div className={withStyles(viewStyles, "billing-cycle-control")} role="group" aria-label="Ciclo de cobrança">
          <button type="button" className={withStyles(viewStyles, !annual ? "active" : "")} aria-pressed={!annual} onClick={() => setAnnual(false)}>Mensal</button>
          <button type="button" className={withStyles(viewStyles, annual ? "active" : "")} aria-pressed={annual} onClick={() => setAnnual(true)}>Anual</button>
        </div>
      </section>
      {message && <Message>{message}</Message>}
      {error && <Message error>{error}</Message>}
      {pending && (
        <Message>
          O resultado da solicitação precisa ser confirmado.{" "}
          <Button variant="outline" disabled={busy} onClick={recover}>
            Consultar checkout existente
          </Button>
        </Message>
      )}
      {checkout?.url && (
        <Message>
          <div className={withStyles(viewStyles, "row spread")}>
            <span>
              Seu checkout está pronto. O plano só muda após a confirmação
              financeira.
            </span>
            {/^https:\/\//.test(checkout.url) && (
              <Button asChild>
                <a
                  href={checkout.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Ir para pagamento
                  <ArrowUpRight />
                </a>
              </Button>
            )}
          </div>
        </Message>
      )}
      <Resource {...plans} loadingVariant="stats">
        {(() => {
          const visiblePlans = (plans.data || [])
            .map((plan) => ({
              plan,
              price: plan.prices.find((p) => p.billingCycle === (annual ? "ANNUAL" : "MONTHLY")),
            }))
            .filter((item): item is { plan: Plan; price: Plan["prices"][number] } => Boolean(item.price))
            .sort((a, b) => a.price.amount - b.price.amount);

          return (
            <div className={withStyles(viewStyles, "plans-grid")}>
              {visiblePlans.map(({ plan, price }) => {
                const isCurrent = sub.data?.plan_code === plan.code;
                const sameCycle = Boolean(sub.data?.billing_cycle && price.billingCycle === sub.data.billing_cycle);
                const isDowngrade = Boolean(sub.data?.amount !== undefined && price.amount < sub.data.amount && sameCycle);
                const features = planFeatureLabels(plan);
                const copy = planCopy[plan.code];

                return (
                  <Card key={plan.id} className={withStyles(viewStyles, `plan-option-card ${isCurrent ? "is-current" : ""}`)}>
                    <div className={withStyles(viewStyles, "plan-option-heading")}>
                      <div>
                        <div className={withStyles(viewStyles, "eyebrow")}>PLANO</div>
                        <h3>{plan.name}</h3>
                      </div>
                      {isCurrent && <span className={withStyles(viewStyles, "badge")}>Plano atual</span>}
                    </div>
                    <p className={withStyles(viewStyles, "plan-description")}>
                      {copy?.description || "Recursos para acompanhar pacientes entre as sessões."}
                    </p>
                    <div className={withStyles(viewStyles, "price")}>
                      {money(price.amount)}
                      <small> / {annual ? "ano" : "mês"}</small>
                    </div>
                    <p className={withStyles(viewStyles, "plan-patient-limit")}>Até <strong>{plan.patient_limit} pacientes ativos</strong></p>
                    <div className={withStyles(viewStyles, "divider")} />
                    <div className={withStyles(viewStyles, "plan-features")} aria-label={`Recursos do plano ${plan.name}`}>
                      {features.map((feature) => (
                        <div key={feature}>
                          <Check size={14} className={withStyles(viewStyles, "inline")} aria-hidden="true" />
                          <span>{feature}</span>
                        </div>
                      ))}
                    </div>
                    <Button
                      className={withStyles(viewStyles, "plan-option-action")}
                      variant={isCurrent ? "outline" : "default"}
                      disabled={busy || Boolean(pending) || isCurrent}
                      onClick={() => isDowngrade ? schedule(price.id) : buy(price.id)}
                    >
                      {isCurrent ? "Seu plano atual" : isDowngrade ? "Agendar para o próximo ciclo" : "Escolher este plano"}
                    </Button>
                  </Card>
                );
              })}
            </div>
          );
        })()}
      </Resource>
      <div className={withStyles(viewStyles, "billing-history-section")}>
        <BillingEvents />
      </div>
      <p className={withStyles(viewStyles, "hint billing-legal-note")}>
        O pagamento ocorre no provedor. A contratação não aplica pró-rata.
        Downgrades elegíveis são agendados para o fim do período pago e preservam o ciclo atual. Consulte as condições antes de confirmar. Não armazenamos dados do seu cartão.
      </p>
      {confirmation.dialog}
    </>
  );
}


type BillingEvent = { status: "APPROVED" | "REJECTED" | "REVERSED"; amount: number; currency: "BRL"; period_start: string; period_end: string; created_at: string };
function BillingEvents() {
  const data = useResource<BillingEvent[]>("/billing/events?limit=10&offset=0");
  return (
    <Card>
      <div className={withStyles(viewStyles, "card-title")}><h2>Histórico financeiro</h2><History size={18} /></div>
      <Resource {...data} loadingVariant="list">
        {!data.data?.length ? <p className={withStyles(viewStyles, "hint")}>Nenhum evento financeiro registrado.</p> : data.data.map((event, i) => (
          <div className={withStyles(viewStyles, "entry")} key={`${event.created_at}-${i}`}>
            <div className={withStyles(viewStyles, "row spread")}><strong>{event.status === "APPROVED" ? "Pagamento aprovado" : event.status === "REJECTED" ? "Pagamento rejeitado" : "Pagamento revertido"}</strong><span>{money(event.amount)}</span></div>
            <small>{dateTime(event.created_at)} · período {dateTime(event.period_start)} a {dateTime(event.period_end)}</small>
          </div>
        ))}
      </Resource>
    </Card>
  );
}
