import { Redirect } from "expo-router";

// Rota legada duplicada: preservada só para links antigos.
export default function LegacyAccountNotificationsRoute() {
  return <Redirect href="/(psychologist)/notifications" />;
}
