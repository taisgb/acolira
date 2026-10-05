import { Alert } from "react-native";
import { useEffect, useState } from "react";
import { Text } from "react-native";
import { api } from "@/lib/api";
import type { Subscription } from "@/lib/types";
import { Button, Card, ErrorText, Screen, Subtitle, Title, uiStyles } from "@/components/ui";
import { useAuth } from "@/providers/auth-provider";
import { PushNotificationCard } from "@/components/push-notification-card";

export default function PsychologistProfile() {
  const { user, logout, logoutAll } = useAuth();
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { void api<Subscription>("/subscriptions/me").then(setSubscription).catch((e) => setError(e instanceof Error ? e.message : "Não foi possível carregar o plano.")); }, []);
  return <Screen><Title>Conta</Title><Subtitle>Sua conta é a mesma no mobile e no web.</Subtitle>
    <Card><Text style={uiStyles.cardTitle}>{user?.displayName}</Text><Text style={uiStyles.muted}>Psicóloga</Text><Text style={uiStyles.muted}>{user?.email}</Text></Card>
    {subscription ? <Card><Text style={uiStyles.cardTitle}>Plano {subscription.plan_name}</Text><Text style={uiStyles.muted}>Status: {subscription.status}</Text>{subscription.current_period_end ? <Text style={uiStyles.muted}>Período atual até {new Date(subscription.current_period_end).toLocaleDateString("pt-BR")}</Text> : null}<Text style={uiStyles.muted}>Alterações comerciais e configurações avançadas permanecem disponíveis na versão web.</Text></Card> : null}
    {error ? <ErrorText message={error} /> : null}
    <PushNotificationCard />
    <Button variant="secondary" onPress={() => void logout()}>Sair</Button><Button variant="danger" onPress={() => void logoutAll().catch(() => Alert.alert("Outras sessões não encerradas", "Não foi possível confirmar a revogação. Tente novamente. Você também pode sair apenas deste dispositivo."))}>Sair de todos os dispositivos</Button>
  </Screen>;
}
