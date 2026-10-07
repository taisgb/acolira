import { useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/lib/api";
import type { Subscription } from "@/lib/types";
import { Card, ErrorText, Screen, SectionHeader, Subtitle, TextButton, Title, uiStyles } from "@/components/ui";
import { useAuth } from "@/providers/auth-provider";
import { PushNotificationCard } from "@/components/push-notification-card";
import { colors, radius, spacing } from "@/theme/tokens";

function statusLabel(status: string) {
  if (status === "TRIALING") return "Período de teste";
  if (status === "BETA") return "Programa Beta";
  if (status === "GUEST") return "Convidado";
  if (status === "ACTIVE") return "Ativo";
  if (status === "PAST_DUE") return "Pagamento pendente";
  if (status === "CANCELED") return "Cancelamento solicitado";
  if (status === "EXPIRED") return "Expirado";
  if (status === "SUSPENDED") return "Suspenso";
  return status;
}

function AccountRow({
  icon,
  title,
  description,
  trailing,
  onPress,
}: {
  icon: ComponentProps<typeof Ionicons>["name"];
  title: string;
  description: string;
  trailing?: ReactNode;
  onPress(): void;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
      <View style={styles.rowIcon}><Ionicons name={icon} size={20} color={colors.primary} /></View>
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowDescription}>{description}</Text>
      </View>
      {trailing ?? <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />}
    </Pressable>
  );
}

export default function PsychologistProfile() {
  const router = useRouter();
  const { user, logout, logoutAll } = useAuth();
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void api<Subscription>("/subscriptions/me")
      .then(setSubscription)
      .catch((e) => setError(e instanceof Error ? e.message : "Não foi possível carregar o plano."));
  }, []);

  const planDescription = subscription
    ? `${subscription.plan_name} · ${statusLabel(subscription.status)}`
    : "Consulte seu plano, assinatura e cobranças";

  return (
    <Screen>
      <Title>Conta</Title>
      <Subtitle>Seu espaço profissional completo também está disponível pelo celular.</Subtitle>

      <Card>
        <View style={styles.identity}>
          <View style={styles.avatar}><Text style={styles.avatarText}>{user?.displayName?.slice(0, 1).toUpperCase()}</Text></View>
          <View style={styles.identityCopy}>
            <Text style={uiStyles.cardTitle}>{user?.displayName}</Text>
            <Text style={uiStyles.muted}>Profissional de psicologia</Text>
            <Text style={uiStyles.muted}>{user?.email}</Text>
          </View>
        </View>
      </Card>

      {error ? <ErrorText message={error} /> : null}

      <SectionHeader title="Conta profissional" />
      <View style={styles.list}>
        <AccountRow
          icon="card-outline"
          title="Plano e pagamentos"
          description={planDescription}
          onPress={() => router.push("/(psychologist)/account/billing" as never)}
        />
        <AccountRow
          icon="globe-outline"
          title="Espaço profissional"
          description="Nome, identidade visual e endereço exclusivo no Acolira"
          onPress={() => router.push("/(psychologist)/account/professional-address" as never)}
        />
      </View>

      <SectionHeader title="Notificações" />
      <PushNotificationCard />

      <SectionHeader title="Segurança" />
      <View style={styles.security}>
        <TextButton onPress={() => void logout()}>Sair deste dispositivo</TextButton>
        <TextButton
          danger
          onPress={() => void logoutAll().catch(() => Alert.alert(
            "Outras sessões não encerradas",
            "Não foi possível confirmar a revogação. Tente novamente. Você também pode sair apenas deste dispositivo.",
          ))}
        >
          Sair de todos os dispositivos
        </TextButton>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  identity: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  identityCopy: { flex: 1 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primaryFaint, alignItems: "center", justifyContent: "center" },
  avatarText: { color: colors.primary, fontWeight: "800" },
  list: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: "hidden", backgroundColor: colors.surface },
  row: { minHeight: 74, flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rowPressed: { backgroundColor: colors.primaryFaint },
  rowIcon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryFaint },
  rowCopy: { flex: 1, gap: 2 },
  rowTitle: { color: colors.text, fontSize: 14, fontWeight: "700" },
  rowDescription: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  security: { gap: spacing.xs },
});
