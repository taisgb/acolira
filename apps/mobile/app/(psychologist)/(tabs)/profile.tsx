import { Alert, StyleSheet, Text, View } from "react-native";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Subscription } from "@/lib/types";
import { Card, ErrorText, Screen, SectionHeader, Subtitle, TextButton, Title, uiStyles } from "@/components/ui";
import { useAuth } from "@/providers/auth-provider";
import { PushNotificationCard } from "@/components/push-notification-card";
import { colors, spacing } from "@/theme/tokens";

function statusLabel(status: string) {
  if (status === "TRIALING") return "Período de teste";
  if (status === "BETA") return "Programa Beta";
  if (status === "GUEST") return "Convidado";
  if (status === "ACTIVE") return "Ativo";
  return status;
}

export default function PsychologistProfile() {
  const { user, logout, logoutAll } = useAuth();
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void api<Subscription>("/subscriptions/me")
      .then(setSubscription)
      .catch((e) => setError(e instanceof Error ? e.message : "Não foi possível carregar o plano."));
  }, []);

  return (
    <Screen>
      <Title>Conta</Title>
      <Subtitle>Gerencie seu perfil, plano, notificações e segurança pelo Acolira.</Subtitle>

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

      {subscription ? (
        <>
          <SectionHeader title="Plano e assinatura" />
          <View style={styles.plan}>
            <View style={styles.planCopy}>
              <Text style={styles.planTitle}>{subscription.plan_name}</Text>
              <Text style={styles.planMeta}>{statusLabel(subscription.status)}</Text>
            </View>
            {subscription.current_period_end ? (
              <Text style={styles.planMeta}>até {new Date(subscription.current_period_end).toLocaleDateString("pt-BR")}</Text>
            ) : null}
          </View>
        </>
      ) : null}
      {error ? <ErrorText message={error} /> : null}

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
  plan: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  planCopy: { flex: 1, gap: 2 },
  planTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  planMeta: { color: colors.textMuted, fontSize: 12 },
  security: { gap: spacing.xs },
});
