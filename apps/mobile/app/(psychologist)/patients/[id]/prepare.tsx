import { Redirect, useLocalSearchParams } from "expo-router";

// Rota legada duplicada: a canônica é session-items (alvo das notificações).
export default function LegacyPatientPrepareRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Redirect href={{ pathname: "/(psychologist)/patients/[id]/session-items", params: { id } } as never} />;
}
