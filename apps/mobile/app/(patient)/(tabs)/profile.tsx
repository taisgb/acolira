import { Alert } from "react-native";
import { router } from "expo-router";
import { Text } from "react-native";
import { Button, Card, Screen, Subtitle, Title, uiStyles } from "@/components/ui";
import { PushNotificationCard } from "@/components/push-notification-card";
import { useAuth } from "@/providers/auth-provider";

export default function ProfileScreen() {
  const { user, logout, logoutAll } = useAuth();
  return <Screen>
    <Title>Perfil</Title><Subtitle>Gerencie sua conta, acompanhamento e segurança.</Subtitle>
    <Card><Text style={uiStyles.cardTitle}>{user?.displayName}</Text><Text style={uiStyles.muted}>{user?.email}</Text><Text style={uiStyles.muted}>{user?.emailVerified ? "E-mail verificado" : "E-mail ainda não verificado"}</Text></Card>
    <Button variant="secondary" onPress={() => router.push("/(patient)/relationships")}>Meu acompanhamento e consentimentos</Button>
    <PushNotificationCard />
    <Button variant="secondary" onPress={() => void logout()}>Sair</Button>
    <Button variant="danger" onPress={() => void logoutAll().catch(() => Alert.alert("Outras sessões não encerradas", "Não foi possível confirmar a revogação. Tente novamente. Você também pode sair apenas deste dispositivo."))}>Sair de todos os dispositivos</Button>
  </Screen>;
}
