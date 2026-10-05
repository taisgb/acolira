import { Redirect, Stack } from "expo-router";
import { Loading } from "@/components/ui";
import { useAuth } from "@/providers/auth-provider";

export default function PsychologistLayout() {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  if (!user) return <Redirect href="/(auth)/login" />;
  if (user.role !== "PSYCHOLOGIST") return <Redirect href="/" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
