import { OfficialAcoliraLogo } from "@/shared/ui/OfficialAcoliraLogo";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api, professionalLogoDataUri } from "@/lib/api";
import type { ComponentProps } from "react";
import type { ProfessionalSpace, Subscription } from "@/lib/types";
import { useAuth } from "@/providers/auth-provider";
import { Button, ErrorText, Screen, Skeleton } from "@/shared/ui";
import { ProfessionalSpacePreview } from "@/features/professional/space/components/ProfessionalSpacePreview";
import { colors, radius, spacing } from "@/theme/tokens";

type IconName = ComponentProps<typeof Ionicons>["name"];

type ActionProps = { icon: IconName; title: string; description: string; onPress: () => void; last?: boolean };
function Action({ icon, title, description, onPress, last = false }: ActionProps) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress}
      style={({ pressed }) => [styles.action, !last && styles.actionDivider, pressed && styles.pressed]}>
      <View style={styles.actionIcon}><Ionicons name={icon} size={20} color={colors.primary} /></View>
      <View style={styles.actionBody}>
        <Text style={styles.actionTitle}>{title}</Text>
        <Text style={styles.actionDescription}>{description}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
    </Pressable>
  );
}

function subscriptionLabel(status: Subscription["status"]) {
  switch (status) {
    case "BETA": return "Programa Beta";
    case "GUEST": return "Convidado";
    case "TRIALING": return "Período de teste";
    case "ACTIVE": return "Ativo";
    case "PAST_DUE": return "Pagamento pendente";
    case "CANCELED": return "Cancelamento solicitado";
    case "EXPIRED": return "Expirado";
    case "SUSPENDED": return "Suspenso";
  }
}

export default function ProfessionalSpaceHubScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [space, setSpace] = useState<ProfessionalSpace | null>(null);
  const [logoDataUri, setLogoDataUri] = useState<string | null>(null);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [loading, setLoading] = useState(true);
  const [spaceError, setSpaceError] = useState("");
  const [planError, setPlanError] = useState("");
  const load = useCallback(async (isCurrent: () => boolean) => {
    if (!isCurrent()) return;
    setLoading(true);
    setSpaceError("");
    setPlanError("");
    const [spaceResult, planResult] = await Promise.allSettled([
      api<ProfessionalSpace>("/me/professional-space"),
      api<Subscription>("/subscriptions/me"),
    ]);
    if (!isCurrent()) return;
    if (spaceResult.status === "fulfilled") {
      setSpace(spaceResult.value);
      setLogoDataUri(null);
    } else { setSpace(null); setLogoDataUri(null); setSpaceError("Não foi possível carregar a identidade do seu espaço."); }
    if (planResult.status === "fulfilled") setSubscription(planResult.value);
    else { setSubscription(null); setPlanError("Não foi possível consultar sua assinatura."); }
    setLoading(false);
    if (spaceResult.status === "fulfilled" && spaceResult.value.logoAvailable && spaceResult.value.enabled && spaceResult.value.active) {
      try {
        const image = await professionalLogoDataUri("/me/professional-space/logo");
        if (isCurrent()) setLogoDataUri(image);
      } catch { /* A prévia mostra iniciais quando a imagem não pode ser carregada. */ }
    }
  }, []);

  useFocusEffect(useCallback(() => {
    let active = true;
    void load(() => active);
    return () => { active = false; };
  }, [load, user?.id]));

  const personalized = space?.enabled === true && space.active === true;
  const logoSource = personalized && space?.logoAvailable && logoDataUri ? { uri: logoDataUri } : null;
  const open = (path: string) => router.push(path as never);

  return (
    <Screen>
      <View style={styles.topRow}>
        <OfficialAcoliraLogo />
        <View style={styles.topActions}>
          <Pressable accessibilityRole="button" accessibilityLabel="Abrir central de notificações" hitSlop={8}
            style={styles.roundAction} onPress={() => open("/(psychologist)/account/notifications")}>
            <Ionicons name="notifications-outline" size={22} color={colors.primary} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Perfil e configurações" hitSlop={8}
            style={styles.roundAction} onPress={() => open("/(psychologist)/account/settings")}>
            <Ionicons name="person-outline" size={22} color={colors.primary} />
          </Pressable>
        </View>
      </View>
      <View style={styles.intro}>
        <Text style={styles.eyebrow}>ESPAÇO PROFISSIONAL</Text>
        <Text style={styles.title}>Meu espaço</Text>
        <Text style={styles.subtitle}>Sua identidade e seus recursos de acompanhamento, em um só lugar.</Text>
      </View>

      {loading ? (
        <View style={styles.loadingArea}>
          <Skeleton height={90} /><Skeleton height={310} /><Skeleton height={72} /><Skeleton height={72} />
        </View>
      ) : (
        <>
          {spaceError ? <ErrorText message={spaceError} /> : null}
          {planError ? <ErrorText message={planError} /> : null}
          {(spaceError || planError) ? (
            <Button variant="secondary" onPress={() => void load(() => true)}>Tentar novamente</Button>
          ) : null}

          {space ? (
            <View style={styles.previewSection}>
              <View style={styles.sectionRow}>
                <Text style={styles.sectionTitle}>A experiência do paciente</Text>
                <View style={[styles.statusPill, personalized ? styles.statusLive : styles.statusInactive]}>
                  <Text style={[styles.statusText, personalized && styles.statusLiveText]}>
                    {personalized ? "Ativo" : space.enabled ? "Desativado" : "Acolira padrão"}
                  </Text>
                </View>
              </View>
              <ProfessionalSpacePreview
                spaceName={space.spaceName}
                welcomeMessage={space.welcomeMessage}
                guidance={space.guidance}
                accentTheme={space.accentTheme}
                accentHex={space.accentHex}
                customColorEnabled={space.customColorEnabled}
                logoSource={logoSource}
                personalized={personalized}
              />
              <Button variant="secondary" onPress={() => open("/(psychologist)/account/professional-address")}>
                {space.enabled ? "Personalizar meu espaço" : "Conhecer personalização"}
              </Button>
              {!space.enabled ? (
                <Text style={styles.info}>A identidade do Acolira permanece na experiência do paciente até que a personalização esteja habilitada.</Text>
              ) : null}
            </View>
          ) : null}

          {subscription ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Ver plano e assinatura"
              onPress={() => open("/(psychologist)/account/billing")}
              style={({ pressed }) => [styles.planCard, pressed && styles.pressed]}>
              <View style={styles.planIcon}><Ionicons name="sparkles-outline" size={23} color={colors.primary} /></View>
              <View style={styles.planCopy}>
                <Text style={styles.planKicker}>SEU PLANO</Text>
                <Text style={styles.planTitle}>{subscription.plan_name}</Text>
                <Text style={styles.planDescription}>{subscriptionLabel(subscription.status)}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.primary} />
            </Pressable>
          ) : null}

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Gestão profissional</Text>
            <View style={styles.actionList}>
              <Action icon="person-add-outline" title="Convites de pacientes" description="Convidar e acompanhar o aceite de vínculos"
                onPress={() => open("/(psychologist)/(tabs)/invitations")} />
              <Action icon="card-outline" title="Plano e assinatura" description="Recursos, limites e situação da sua assinatura"
                onPress={() => open("/(psychologist)/account/billing")} />
              <Action icon="notifications-outline" title="Central de avisos" description="Notificações profissionais sem conteúdo clínico"
                onPress={() => open("/(psychologist)/account/notifications")} />
              <Action icon="settings-outline" title="Perfil e configurações" description="Segurança, preferências e suporte"
                onPress={() => open("/(psychologist)/account/settings")} last />
            </View>
          </View>
          <Text style={styles.footer}>A personalização respeita o plano contratado e as permissões de cada vínculo. Pacientes não são cobrados pelo uso do Acolira.</Text>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  topActions: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  roundAction: { width: 44, height: 44, borderRadius: 22, justifyContent: "center", alignItems: "center", backgroundColor: colors.primaryFaint },
  intro: { gap: spacing.xs, paddingTop: spacing.xs },
  eyebrow: { color: colors.primary, fontSize: 10, letterSpacing: 1.5, fontWeight: "800" },
  title: { color: colors.text, fontSize: 32, lineHeight: 39, fontWeight: "800", letterSpacing: -0.9 },
  subtitle: { color: colors.textMuted, fontSize: 14, lineHeight: 21 },
  section: { gap: spacing.sm, marginTop: spacing.xs },
  previewSection: { gap: spacing.sm },
  sectionRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spacing.sm },
  sectionTitle: { flex: 1, color: colors.text, fontSize: 18, lineHeight: 25, fontWeight: "800", letterSpacing: -0.35 },
  statusPill: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: radius.pill },
  statusLive: { backgroundColor: colors.primarySoft },
  statusInactive: { backgroundColor: colors.surfaceMuted },
  statusText: { fontSize: 11, fontWeight: "700", color: colors.textMuted },
  statusLiveText: { color: colors.primary },
  planCard: { flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surfaceWarm },
  planIcon: { width: 46, height: 46, borderRadius: 23, justifyContent: "center", alignItems: "center", backgroundColor: colors.surface },
  planCopy: { flex: 1, gap: 2 },
  planKicker: { color: colors.textMuted, fontSize: 10, letterSpacing: 1.0, fontWeight: "800" },
  planTitle: { color: colors.text, fontSize: 17, fontWeight: "800" },
  planDescription: { color: colors.textMuted, fontSize: 12 },
  actionList: { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: "hidden" },
  action: { flexDirection: "row", alignItems: "center", minHeight: 76, paddingHorizontal: spacing.md, gap: spacing.sm },
  actionDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  actionIcon: { width: 40, height: 40, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryFaint },
  actionBody: { flex: 1, gap: 3 },
  actionTitle: { color: colors.text, fontSize: 14, fontWeight: "700" },
  actionDescription: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  info: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  footer: { fontSize: 11, lineHeight: 17, color: colors.textSubtle },
  loadingArea: { gap: spacing.md },
  pressed: { opacity: 0.72 },
});
