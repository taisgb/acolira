import { Redirect } from "expo-router";
import { Loading } from "@/shared/ui";
import { useAuth } from "@/providers/auth-provider";
import { getPendingEmailChangeToken } from "@/features/account/email-change/model/pending-token";

export default function Index() {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  if (!user) return <Redirect href="/(auth)/login" />;
  // Link de confirmação de e-mail aberto antes do login: retorna à confirmação (token ainda em memória).
  if (getPendingEmailChangeToken()) return <Redirect href="/confirm-email-change" />;
  if (user.role === "PATIENT") return <Redirect href="/(patient)/(tabs)" />;
  if (user.role === "PSYCHOLOGIST") return <Redirect href="/(psychologist)/(tabs)" />;
  return <Redirect href="/(auth)/login" />;
}
