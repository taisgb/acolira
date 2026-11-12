import { Redirect } from "expo-router";

// Rota legada duplicada: preservada só para links antigos.
export default function LegacyAccountSettingsRoute() {
  return <Redirect href="/(psychologist)/(tabs)/profile" />;
}
