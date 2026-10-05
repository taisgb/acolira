"use client";
import { useRef, useState } from "react";
import { ArrowUpRight, Check, Globe2, History } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { dateTime, money } from "@/lib/utils";
import type { Plan, Subscription } from "@/lib/types";
import {
  Card,
  ErrorText,
  Header,
  Message,
  Resource,
  Status,
  useResource,
} from "./common";
import { Button } from "./ui/button";
type CheckoutAttempt = { key: string; priceId: string };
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
    sub = useResource<Subscription>("/subscriptions/me");
  const [annual, setAnnual] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [checkout, setCheckout] = useState<{
      id: string;
      url: string | null;
    } | null>(null),
    [pending, setPending] = useState<CheckoutAttempt | null>(() =>
      storedAttempt(userId),
    );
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
      window.alert(`Alteração agendada para ${dateTime(result.effectiveAt)}.`);
      sub.reload();
    } catch (e) {
      setError(ErrorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function cancel() {
    if (
      !sub.data?.current_checkout_id ||
      !window.confirm(
        "Solicitar cancelamento? O acesso permanece até o fim do período pago, conforme a assinatura.",
      )
    )
      return;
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
  return (
    <>
      <Header
        eyebrow="SEU ESPAÇO PROFISSIONAL"
        title="Plano e assinatura"
        description="Recursos para acompanhar seus pacientes, no seu ritmo."
      />
      <Resource {...sub}>
        {sub.data && (
          <Card>
            <div className="row spread">
              <div>
                <div className="eyebrow">PLANO ATUAL</div>
                <h2>{sub.data.plan_name}</h2>
              </div>
              <Status value={sub.data.status} />
            </div>
            <p className="hint" style={{ marginTop: 14 }}>
              {sub.data.status === "TRIALING"
                ? `Período de teste até ${dateTime(sub.data.trial_ends_at)}`
                : sub.data.status === "BETA"
                  ? "Participação no programa Beta. Conta interna, gratuita e limitada a 4 pacientes."
                : sub.data.current_period_end
                  ? `Período atual até ${dateTime(sub.data.current_period_end)}`
                  : "Confira abaixo os recursos disponíveis."}
            </p>
            {sub.data.current_checkout_id && (
              <Button disabled={busy} variant="ghost" onClick={cancel}>
                Solicitar cancelamento
              </Button>
            )}
          </Card>
        )}
      </Resource>
      <div className="row" style={{ margin: "26px 0" }}>
        <Button
          variant={annual ? "outline" : "default"}
          onClick={() => setAnnual(false)}
        >
          Mensal
        </Button>
        <Button
          variant={annual ? "default" : "outline"}
          onClick={() => setAnnual(true)}
        >
          Anual
        </Button>
        <span className="hint">Pacientes utilizam gratuitamente.</span>
      </div>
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
          <div className="row spread">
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
      <Resource {...plans}>
        <div className="plans-grid" style={{ marginTop: 20 }}>
          {plans.data?.map((plan) => {
            const price = plan.prices.find(
              (p) => p.billingCycle === (annual ? "ANNUAL" : "MONTHLY"),
            );
            return (
              <Card key={plan.id}>
                <span className="badge">{plan.name}</span>
                <div className="price">
                  {price ? money(price.amount) : "Indisponível"}
                  <small> / {annual ? "ano" : "mês"}</small>
                </div>
                <p>Até {plan.patient_limit} pacientes ativos</p>
                <div className="divider" />
                <div className="plan-features">
                  <div>
                    <Check size={13} className="inline" /> Registros emocionais
                    e histórico
                  </div>
                  <div>
                    <Check size={13} className="inline" /> Assuntos em texto
                    para a sessão
                  </div>
                  {plan.features.AUDIO_SESSION_ITEMS && (
                    <div>
                      <Check size={13} className="inline" /> Áudios de até 1
                      minuto
                    </div>
                  )}
                  {plan.features.ADVANCED_ANALYTICS && (
                    <div>
                      <Check size={13} className="inline" /> Indicadores
                      avançados
                    </div>
                  )}
                  {plan.features.PDF_REPORTS && (
                    <div>
                      <Check size={13} className="inline" /> Relatórios em PDF
                    </div>
                  )}
                </div>
                {(() => {
                  const isCurrent = sub.data?.plan_code === plan.code;
                  const sameCycle = Boolean(price && sub.data?.billing_cycle && price.billingCycle === sub.data.billing_cycle);
                  const isDowngrade = Boolean(price && sub.data?.amount !== undefined && price.amount < sub.data.amount && sameCycle);
                  return (
                    <Button
                      disabled={busy || !price || Boolean(pending) || isCurrent}
                      onClick={() => price && (isDowngrade ? schedule(price.id) : buy(price.id))}
                    >
                      {isCurrent ? "Seu plano atual" : isDowngrade ? "Agendar downgrade" : "Preparar contratação"}
                    </Button>
                  );
                })()}
              </Card>
            );
          })}
        </div>
      </Resource>
      <div className="grid-two" style={{ marginTop: 24 }}>
        <ProfessionalSlug />
        <BillingEvents />
      </div>
      <p className="hint" style={{ marginTop: 22 }}>
        O pagamento ocorre no provedor. A contratação não aplica pró-rata.
        Downgrades elegíveis são agendados para o fim do período pago e preservam o ciclo atual. Consulte as condições antes de confirmar. Não armazenamos dados do seu cartão.
      </p>
    </>
  );
}


type BillingEvent = { status: "APPROVED" | "REJECTED" | "REVERSED"; amount: number; currency: "BRL"; period_start: string; period_end: string; created_at: string };
function BillingEvents() {
  const data = useResource<BillingEvent[]>("/billing/events?limit=10&offset=0");
  return (
    <Card>
      <div className="card-title"><h2>Histórico financeiro</h2><History size={18} /></div>
      <Resource {...data}>
        {!data.data?.length ? <p className="hint">Nenhum evento financeiro registrado.</p> : data.data.map((event, i) => (
          <div className="entry" key={`${event.created_at}-${i}`}>
            <div className="row spread"><strong>{event.status === "APPROVED" ? "Pagamento aprovado" : event.status === "REJECTED" ? "Pagamento rejeitado" : "Pagamento revertido"}</strong><span>{money(event.amount)}</span></div>
            <small>{dateTime(event.created_at)} · período {dateTime(event.period_start)} a {dateTime(event.period_end)}</small>
          </div>
        ))}
      </Resource>
    </Card>
  );
}
function ProfessionalSlug() {
  const data = useResource<{ slug: string; status: "ACTIVE" | "SUSPENDED"; hostname: string; enabled: boolean } | null>("/me/professional-slug");
  const [slug, setSlug] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function save() {
    setError(""); setMessage("");
    try {
      const result = await api<{ slug: string; hostname: string; enabled: boolean } | null>("/me/professional-slug", "PUT", { slug: (slug || data.data?.slug || "").toLowerCase() });
      setMessage(result?.enabled ? `Endereço ativo: ${result.hostname}` : "Endereço salvo. A disponibilidade depende do seu plano.");
      data.reload();
    } catch (e) { setError(ErrorText(e)); }
  }
  return (
    <Card>
      <div className="card-title"><h2>Endereço profissional</h2><Globe2 size={18} /></div>
      <Resource {...data}>
        <>
          <p className="hint">Disponível conforme os entitlements do seu plano. Use apenas letras minúsculas, números e hífen.</p>
          {data.data?.hostname && <p><strong>{data.data.hostname}</strong></p>}
          {message && <Message>{message}</Message>}
          {error && <Message error>{error}</Message>}
          <label style={{ marginTop: 12 }}>Seu identificador<input value={slug || data.data?.slug || ""} onChange={(e) => setSlug(e.target.value)} placeholder="marina" pattern="[a-z][a-z0-9-]{2,39}" /></label>
          <Button variant="outline" onClick={save} style={{ marginTop: 12 }}>Salvar endereço</Button>
        </>
      </Resource>
    </Card>
  );
}
