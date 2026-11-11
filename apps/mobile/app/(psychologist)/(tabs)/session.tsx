import { Redirect } from "expo-router";

// Rota legada (antiga central Acompanhar): preservada só para links antigos.
export default function LegacySessionRoute() {
  return <Redirect href="/(psychologist)/(tabs)" />;
}
