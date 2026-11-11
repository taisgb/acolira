import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, AppState, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api, ApiError } from "@/lib/api";
import type { Entitlements, Subscription } from "@/lib/types";
import {
  clearPendingCheckout,
  readPendingCheckout,
  writePendingCheckout,
  type PendingCheckout,
} from "@/features/professional/subscription/model/billing-pending";
import { Button, Card, ErrorText, Loading, Screen, SectionHeader, TextButton, uiStyles } from "@/shared/ui";
import { colors, radius, spacing } from "@/theme/tokens";
import { idempotencyKey } from "@/lib/id";
import { useProfessionalVisualTheme } from "@/features/professional-space/model/use-professional-visual-theme";
import { ThemePending } from "@/features/professional/patients/components/PatientSubscreen";

type BillingCycle = "MONTHLY" | "ANNUAL";
type Plan = {
  id: string;
  code: string;
  name: string;
  patient_limit: number;
  features: Record<string, boolean>;
  prices: { id: string; billingCycle: BillingCycle; amount: number; currency: "BRL" }[];
};
type BillingEvent = {
  status: "APPROVED" | "REJECTED" | "REVERSED";
  amount: number;
  currency: "BRL";
  period_start: string;
  period_end: string;
  created_at: string;
};
type CheckoutCreate = {
  id: string;
  url: string;
  amount: number;
  currency: "BRL";
  billingCycle: BillingCycle;
  proration: false;
};
type CheckoutView = {
  id: string;
  status: "CREATING" | "READY" | "UNCERTAIN" | "CANCELED";
  priceId: string;
  amount: number;
  currency: "BRL";
  billingCycle: BillingCycle;
  url: string | null;
};


function money(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value / 100);
}

function shortDate(value: string | null) {
  return value ? new Date(value).toLocaleDateString("pt-BR") : null;
}

function statusLabel(status: Subscription["status"]) {
  const labels: Record<Subscription["status"], string> = {
    TRIALING: "Período de teste",
    ACTIVE: "Ativo",
    PAST_DUE: "Pagamento pendente",
    CANCELED: "Cancelamento solicitado",
    EXPIRED: "Expirado",
    SUSPENDED: "Suspenso",
    GUEST: "Convidado",
    BETA: "Programa Beta",
  };
  return labels[status];
}

function statusTone(status: Subscription["status"]) {
  if (["ACTIVE", "TRIALING", "GUEST", "BETA"].includes(status)) return styles.statusPositive;
  if (status === "PAST_DUE") return styles.statusWarning;
  return styles.statusDanger;
}

function errorMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === "BILLING_UNAVAILABLE") return "Pagamentos estão temporariamente indisponíveis. Tente novamente em alguns minutos.";
    if (error.code === "USE_SCHEDULED_PLAN_CHANGE") return "Para reduzir o plano atual, use a opção de agendar a mudança para o fim do período pago.";
    if (error.code === "PLAN_CHANGE_NOT_ALLOWED") return "Essa mudança de plano não pode ser agendada nesse ciclo. Escolha outra opção.";
    if (error.code === "PLAN_CHANGE_RECONCILIATION_REQUIRED") return "Há uma alteração de plano pendente. Atualize a situação da assinatura antes de continuar.";
  }
  return error instanceof Error ? error.message : "Não foi possível concluir. Tente novamente.";
}

function featureLines(plan: Plan) {
  const lines = ["Registros emocionais e histórico", "Recursos de acompanhamento entre sessões"];
  if (plan.features.AUDIO_SESSION_ITEMS) lines.push("Áudios de até 1 minuto");
  if (plan.features.ADVANCED_ANALYTICS) lines.push("Indicadores avançados");
  if (plan.features.PDF_REPORTS) lines.push("Relatórios em PDF");
  if (plan.features.PROFESSIONAL_SPACE) lines.push("Espaço profissional");
  if (plan.features.THERAPEUTIC_LIBRARY) lines.push("Biblioteca terapêutica ampliada");
  return lines;
}

export default function BillingScreen() {
  const router = useRouter();
  const theme = useProfessionalVisualTheme();
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [entitlements, setEntitlements] = useState<Entitlements>({});
  const [plans, setPlans] = useState<Plan[]>([]);
  const [events, setEvents] = useState<BillingEvent[]>([]);
  const [cycle, setCycle] = useState<BillingCycle>("MONTHLY");
  const [pending, setPending] = useState<PendingCheckout | null>(null);
  const [checkout, setCheckout] = useState<{ id: string; url: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [awaitingProvider, setAwaitingProvider] = useState(false);
  const [error, setError] = useState("");
  const appState = useRef(AppState.currentState);

  const load = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      const [sub, catalog, featureRows, eventRows, savedPending] = await Promise.all([
        api<Subscription>("/subscriptions/me"),
        api<Plan[]>("/plans"),
        api<Entitlements>("/subscriptions/me/entitlements"),
        api<BillingEvent[]>("/billing/events?limit=10&offset=0"),
        readPendingCheckout(),
      ]);
      setSubscription(sub);
      setPlans(catalog);
      setEntitlements(featureRows);
      setEvents(eventRows);
      setPending(savedPending);
      if (sub.billing_cycle) setCycle(sub.billing_cycle);
      if (sub.status === "ACTIVE" || sub.status === "GUEST" || sub.status === "BETA") {
        setAwaitingProvider(false);
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      if (quiet) setRefreshing(false);
      else setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const reconcileCurrentCheckout = useCallback(async () => {
    if (!checkout?.id) {
      await load(true);
      return;
    }
    setRefreshing(true);
    setError("");
    try {
      const reconciled = await api<CheckoutView>(`/billing/checkouts/${checkout.id}/reconcile`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      setCheckout({ id: reconciled.id, url: reconciled.url });
      if (reconciled.status === "CANCELED") {
        setAwaitingProvider(false);
        await clearPendingCheckout();
        setPending(null);
      }
      await load(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setRefreshing(false);
    }
  }, [checkout?.id, load]);

  useEffect(() => {
    const subscriptionState = AppState.addEventListener("change", (nextState) => {
      const wasAway = appState.current === "background" || appState.current === "inactive";
      appState.current = nextState;
      if (wasAway && nextState === "active") {
        void reconcileCurrentCheckout();
      }
    });
    return () => subscriptionState.remove();
  }, [reconcileCurrentCheckout]);

  const patientLimit = typeof entitlements.PATIENT_LIMIT === "number" ? entitlements.PATIENT_LIMIT : null;
  const publicPlans = useMemo(
    () => plans.filter((plan) => ["ESSENTIAL", "PROFESSIONAL", "ADVANCED"].includes(plan.code) && plan.prices.some((price) => price.amount > 0)),
    [plans],
  );
  const currentPlan = useMemo(() => plans.find((plan) => plan.code === subscription?.plan_code), [plans, subscription?.plan_code]);
  const internalPlan = subscription?.status === "GUEST" || subscription?.status === "BETA";

  async function prepareCheckout(priceId: string) {
    setBusy(true);
    setError("");
    const key = pending?.priceId === priceId ? pending.key : idempotencyKey();
    const attempt = { key, priceId };
    try {
      await writePendingCheckout(attempt);
      setPending(attempt);
      const result = await api<CheckoutCreate>("/billing/checkouts", {
        method: "POST",
        headers: { "idempotency-key": key },
        body: JSON.stringify({ priceId }),
      });
      await clearPendingCheckout();
      setPending(null);
      setCheckout({ id: result.id, url: result.url });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function recoverCheckout() {
    if (!pending) return;
    setBusy(true);
    setError("");
    try {
      const current = await api<CheckoutView>(`/billing/checkouts/by-key/${pending.key}`);
      const recovered = await api<CheckoutView>(`/billing/checkouts/${current.id}/reconcile`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      setCheckout({ id: recovered.id, url: recovered.url });
      if (recovered.url || recovered.status === "CANCELED") {
        await clearPendingCheckout();
        setPending(null);
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        await prepareCheckout(pending.priceId);
        return;
      }
      setError(errorMessage(e));
      setBusy(false);
    } finally {
      setBusy(false);
    }
  }

  async function openCheckout() {
    if (!checkout?.url || !checkout.url.startsWith("https://")) return;
    setError("");
    try {
      const supported = await Linking.canOpenURL(checkout.url);
      if (!supported) {
        setError("Não foi possível abrir o provedor de pagamento neste aparelho.");
        return;
      }
      setAwaitingProvider(true);
      await Linking.openURL(checkout.url);
    } catch {
      setAwaitingProvider(false);
      setError("Não foi possível abrir o provedor de pagamento neste aparelho.");
    }
  }

  async function scheduleDowngrade(priceId: string, planName: string) {
    Alert.alert(
      "Agendar mudança de plano?",
      `O plano ${planName} será aplicado ao fim do período pago atual. Até lá, seus recursos atuais permanecem disponíveis.`,
      [
        { text: "Voltar", style: "cancel" },
        {
          text: "Agendar",
          onPress: () => {
            void (async () => {
              setBusy(true);
              setError("");
              try {
                const result = await api<{ status: "SCHEDULED"; effectiveAt: string }>("/subscriptions/me/change-plan", {
                  method: "POST",
                  headers: { "idempotency-key": idempotencyKey() },
                  body: JSON.stringify({ priceId }),
                });
                Alert.alert("Mudança agendada", `A alteração entra em vigor em ${shortDate(result.effectiveAt) ?? "fim do período atual"}.`);
                await load();
              } catch (e) {
                setError(errorMessage(e));
              } finally {
                setBusy(false);
              }
            })();
          },
        },
      ],
    );
  }

  function requestCancellation() {
    const checkoutId = subscription?.current_checkout_id;
    if (!checkoutId) return;
    Alert.alert(
      "Solicitar cancelamento?",
      "O acesso permanece até o fim do período pago, conforme sua assinatura.",
      [
        { text: "Manter assinatura", style: "cancel" },
        {
          text: "Solicitar cancelamento",
          style: "destructive",
          onPress: () => {
            void (async () => {
              setBusy(true);
              setError("");
              try {
                await api<void>(`/billing/checkouts/${checkoutId}/cancel`, { method: "POST" });
                await load();
              } catch (e) {
                setError(errorMessage(e));
              } finally {
                setBusy(false);
              }
            })();
          },
        },
      ],
    );
  }

  // Sem tema confirmado não há cor a exibir (evita flash institucional em espaços personalizados).
  if (!theme.ready) return <ThemePending />;
  if (loading) return <Loading color={theme.ready ? theme.strong : undefined} />;

  return (
    <Screen>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Voltar" hitSlop={10} onPress={() => router.back()} style={[styles.backButton, { backgroundColor: theme.faint }]}>
          <Ionicons name="chevron-back" size={22} color={theme.strong} />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={[styles.eyebrow, { color: theme.strong }]}>CONTA PROFISSIONAL</Text>
          <Text style={styles.title}>Plano e pagamentos</Text>
          <Text style={styles.subtitle}>Gerencie assinatura, contratação e histórico financeiro pelo celular.</Text>
        </View>
      </View>

      {error ? <ErrorText message={error} /> : null}

      {subscription ? (
        <Card>
          <View style={styles.spread}>
            <View style={styles.flex}>
              <Text style={[styles.eyebrow, { color: theme.strong }]}>PLANO ATUAL</Text>
              <Text style={styles.planCurrent}>{subscription.plan_name}</Text>
            </View>
            <View style={[styles.statusPill, statusTone(subscription.status)]}>
              <Text style={styles.statusText}>{statusLabel(subscription.status)}</Text>
            </View>
          </View>
          <Text style={uiStyles.muted}>
            {subscription.status === "TRIALING"
              ? `Teste disponível até ${shortDate(subscription.trial_ends_at)}.`
              : subscription.status === "BETA"
                ? "Participação no programa Beta, sem cobrança durante o período Beta."
                : subscription.status === "GUEST"
                  ? "Plano Convidado, sem mensalidade e sem expiração automática."
                  : subscription.current_period_end
                    ? `Período atual até ${shortDate(subscription.current_period_end)}.`
                    : "Confira abaixo os recursos e opções disponíveis."}
          </Text>
          <View style={styles.summaryRow}>
            <View style={styles.summaryItem}>
              <Text style={styles.summaryValue}>{patientLimit ?? currentPlan?.patient_limit ?? "—"}</Text>
              <Text style={styles.summaryLabel}>pacientes ativos</Text>
            </View>
            <View style={styles.summaryItem}>
              <Text style={styles.summaryValue}>{subscription.amount > 0 ? money(subscription.amount) : "Sem cobrança"}</Text>
              <Text style={styles.summaryLabel}>{subscription.billing_cycle === "ANNUAL" ? "por ano" : subscription.billing_cycle === "MONTHLY" ? "por mês" : "plano atual"}</Text>
            </View>
          </View>
          {subscription.current_checkout_id && ["ACTIVE", "PAST_DUE"].includes(subscription.status) ? (
            <TextButton danger disabled={busy || refreshing} onPress={requestCancellation}>Solicitar cancelamento</TextButton>
          ) : null}
        </Card>
      ) : null}

      {internalPlan ? (
        <View style={[styles.internalPlanNotice, { backgroundColor: theme.faint }]}>
          <Ionicons name="shield-checkmark-outline" size={21} color={theme.strong} />
          <View style={styles.flex}>
            <Text style={styles.noticeTitle}>
              {subscription?.status === "GUEST" ? "Conta Convidado" : "Participação no Beta"}
            </Text>
            <Text style={uiStyles.muted}>
              {subscription?.status === "GUEST"
                ? "Esta conta não possui mensalidade nem expiração automática. Nenhuma contratação é necessária."
                : "Durante o programa Beta não há cobrança. Quando o Beta for encerrado, a situação da conta será atualizada pelo Acolira."}
            </Text>
          </View>
        </View>
      ) : (
        <>
          <View accessibilityRole="radiogroup" accessibilityLabel="Periodicidade do plano" style={styles.cycleRow}>
            <Pressable accessibilityRole="radio" accessibilityLabel="Mensal" accessibilityState={{ selected: cycle === "MONTHLY" }} hitSlop={{ top: 3, bottom: 3 }} onPress={() => setCycle("MONTHLY")} style={[styles.cycleButton, cycle === "MONTHLY" && { backgroundColor: theme.strong }]}>
              <Text style={[styles.cycleText, cycle === "MONTHLY" && styles.cycleTextActive]}>Mensal</Text>
            </Pressable>
            <Pressable accessibilityRole="radio" accessibilityLabel="Anual" accessibilityState={{ selected: cycle === "ANNUAL" }} hitSlop={{ top: 3, bottom: 3 }} onPress={() => setCycle("ANNUAL")} style={[styles.cycleButton, cycle === "ANNUAL" && { backgroundColor: theme.strong }]}>
              <Text style={[styles.cycleText, cycle === "ANNUAL" && styles.cycleTextActive]}>Anual</Text>
            </Pressable>
          </View>
          <Text style={uiStyles.muted}>Pacientes utilizam o Acolira gratuitamente.</Text>

          {pending ? (
            <View style={styles.notice}>
              <Ionicons name="time-outline" size={20} color={colors.warning} />
              <View style={styles.flex}>
                <Text style={styles.noticeTitle}>Contratação pendente de confirmação</Text>
                <Text style={uiStyles.muted}>Podemos consultar a solicitação existente sem criar uma nova cobrança.</Text>
                <TextButton accentColor={theme.strong} disabled={busy || refreshing} onPress={() => void recoverCheckout()}>Retomar contratação</TextButton>
              </View>
            </View>
          ) : null}

          {checkout?.url ? (
            <View style={[styles.checkoutReady, { backgroundColor: theme.faint }]}>
              <Ionicons name={awaitingProvider ? "time-outline" : "shield-checkmark-outline"} size={22} color={theme.strong} />
              <View style={styles.flex}>
                <Text style={styles.noticeTitle}>{awaitingProvider ? "Aguardando confirmação financeira" : "Checkout pronto"}</Text>
                <Text style={uiStyles.muted}>
                  {awaitingProvider
                    ? "Ao voltar para o Acolira, atualizamos sua assinatura. A liberação ocorre somente após a confirmação do provedor."
                    : "O plano só muda após a confirmação financeira do provedor."}
                </Text>
                <Button accentColor={theme.strong} compact disabled={busy || refreshing} onPress={() => void openCheckout()}>Continuar para pagamento</Button>
                <TextButton accentColor={theme.strong} disabled={busy || refreshing} onPress={() => void reconcileCurrentCheckout()}>
                  {refreshing ? "Atualizando…" : "Já paguei · atualizar situação"}
                </TextButton>
              </View>
            </View>
          ) : null}

          <SectionHeader title="Planos disponíveis" />
          {publicPlans.map((plan) => {
            const price = plan.prices.find((item) => item.billingCycle === cycle);
            const current = subscription?.plan_code === plan.code;
            const sameCycle = Boolean(price && subscription?.billing_cycle && price.billingCycle === subscription.billing_cycle);
            const downgrade = Boolean(price && subscription && subscription.amount > 0 && price.amount < subscription.amount && sameCycle);
            return (
              <Card key={plan.id} muted={current}>
                <View style={styles.spread}>
                  <View style={styles.flex}>
                    <Text style={styles.planName}>{plan.name}</Text>
                    <Text style={uiStyles.muted}>Até {plan.patient_limit} pacientes ativos</Text>
                  </View>
                  {current ? <View style={[styles.currentBadge, { backgroundColor: theme.soft }]}><Text style={[styles.currentBadgeText, { color: theme.strong }]}>Atual</Text></View> : null}
                </View>
                <Text style={styles.price}>{price ? money(price.amount) : "Indisponível"}<Text style={styles.priceSuffix}> / {cycle === "ANNUAL" ? "ano" : "mês"}</Text></Text>
                <View style={styles.features}>
                  {featureLines(plan).map((line) => (
                    <View key={line} style={styles.featureRow}>
                      <Ionicons name="checkmark-circle-outline" size={18} color={colors.positive} />
                      <Text style={styles.featureText}>{line}</Text>
                    </View>
                  ))}
                </View>
                <Button
                  accentColor={theme.strong}
                  disabled={busy || refreshing || !price || Boolean(pending) || current}
                  variant={current ? "secondary" : "primary"}
                  onPress={() => {
                    if (!price) return;
                    if (downgrade) void scheduleDowngrade(price.id, plan.name);
                    else void prepareCheckout(price.id);
                  }}
                >
                  {current ? "Seu plano atual" : downgrade ? "Agendar mudança" : "Contratar este plano"}
                </Button>
              </Card>
            );
          })}
        </>
      )}

      <SectionHeader title="Pagamento" />
      <View style={styles.paymentInfo}>
        <Ionicons name="card-outline" size={22} color={theme.strong} />
        <View style={styles.flex}>
          <Text style={styles.noticeTitle}>Pagamento seguro pelo provedor</Text>
          <Text style={uiStyles.muted}>A contratação abre no provedor de pagamento pelo seu celular. O Acolira não armazena os dados do seu cartão.</Text>
        </View>
      </View>

      <SectionHeader accentColor={theme.strong} title="Histórico financeiro" action={refreshing ? "Atualizando…" : "Atualizar"} onAction={() => void load(true)} />
      {events.length === 0 ? (
        <Card muted><Text style={uiStyles.muted}>Nenhum evento financeiro registrado.</Text></Card>
      ) : (
        <View style={styles.events}>
          {events.map((event, index) => (
            <View key={`${event.created_at}-${index}`} style={styles.eventRow}>
              <View style={[styles.eventIcon, event.status === "APPROVED" ? styles.eventApproved : event.status === "REVERSED" ? styles.eventReversed : styles.eventRejected]}>
                <Ionicons name={event.status === "APPROVED" ? "checkmark" : event.status === "REVERSED" ? "return-down-back" : "close"} size={15} color="#FFFFFF" />
              </View>
              <View style={styles.flex}>
                <Text style={styles.eventTitle}>{event.status === "APPROVED" ? "Pagamento aprovado" : event.status === "REJECTED" ? "Pagamento rejeitado" : "Pagamento revertido"}</Text>
                <Text style={styles.eventMeta}>{new Date(event.created_at).toLocaleDateString("pt-BR")} · período {shortDate(event.period_start)} a {shortDate(event.period_end)}</Text>
              </View>
              <Text style={styles.eventAmount}>{money(event.amount)}</Text>
            </View>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  backButton: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", marginTop: 2 },
  headerCopy: { flex: 1, gap: 5 },
  eyebrow: { fontSize: 11, fontWeight: "800", letterSpacing: 1.15 },
  title: { color: colors.text, fontSize: 27, lineHeight: 32, fontWeight: "800", letterSpacing: -0.7 },
  subtitle: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  spread: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: spacing.sm },
  flex: { flex: 1 },
  planCurrent: { color: colors.text, fontSize: 22, lineHeight: 28, fontWeight: "800", marginTop: 3 },
  statusPill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill },
  statusPositive: { backgroundColor: colors.primarySoft },
  statusWarning: { backgroundColor: colors.warningSoft },
  statusDanger: { backgroundColor: colors.dangerSoft },
  statusText: { color: colors.text, fontSize: 11, fontWeight: "700" },
  summaryRow: { flexDirection: "row", gap: spacing.sm, paddingTop: spacing.xs },
  summaryItem: { flex: 1, backgroundColor: colors.surfaceMuted, borderRadius: radius.sm, padding: spacing.sm, gap: 2 },
  summaryValue: { color: colors.text, fontSize: 15, fontWeight: "800" },
  summaryLabel: { color: colors.textMuted, fontSize: 11, lineHeight: 15 },
  cycleRow: { flexDirection: "row", alignSelf: "flex-start", padding: 3, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted },
  cycleButton: { minWidth: 92, minHeight: 38, paddingHorizontal: spacing.md, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  cycleText: { color: colors.textMuted, fontSize: 13, fontWeight: "700" },
  cycleTextActive: { color: colors.textOnAction },
  notice: { flexDirection: "row", gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.warningSoft },
  internalPlanNotice: { flexDirection: "row", gap: spacing.sm, padding: spacing.md, borderRadius: radius.md },
  checkoutReady: { flexDirection: "row", gap: spacing.sm, padding: spacing.md, borderRadius: radius.md },
  noticeTitle: { color: colors.text, fontSize: 14, fontWeight: "700", marginBottom: 3 },
  planName: { color: colors.text, fontSize: 18, fontWeight: "800" },
  currentBadge: { borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 5 },
  currentBadgeText: { fontSize: 11, fontWeight: "800" },
  price: { color: colors.text, fontSize: 24, fontWeight: "800", letterSpacing: -0.5 },
  priceSuffix: { color: colors.textMuted, fontSize: 13, fontWeight: "500" },
  features: { gap: 7 },
  featureRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  featureText: { flex: 1, color: colors.text, fontSize: 13, lineHeight: 18 },
  paymentInfo: { flexDirection: "row", gap: spacing.sm, paddingVertical: spacing.sm },
  events: { borderTopWidth: 1, borderTopColor: colors.border },
  eventRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.sm + 2, borderBottomWidth: 1, borderBottomColor: colors.border },
  eventIcon: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  eventApproved: { backgroundColor: colors.positive },
  eventRejected: { backgroundColor: colors.danger },
  eventReversed: { backgroundColor: colors.warning },
  eventTitle: { color: colors.text, fontSize: 13, fontWeight: "700" },
  eventMeta: { color: colors.textMuted, fontSize: 11, lineHeight: 16, marginTop: 2 },
  eventAmount: { color: colors.text, fontSize: 12, fontWeight: "800" },
});
