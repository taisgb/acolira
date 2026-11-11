import { Redirect } from "expo-router";

// Rota legada (preparação de sessão sem paciente): hoje a preparação abre a partir do paciente.
export default function LegacySessionPrepareRoute() {
  return <Redirect href="/(psychologist)/(tabs)/patients" />;
}
