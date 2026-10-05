import { Redirect } from "expo-router";
import { Loading } from "@/components/ui";
import { useAuth } from "@/providers/auth-provider";

export default function Index() {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  if (!user) return <Redirect href="/(auth)/login" />;
  if (user.role === "PATIENT") return <Redirect href="/(patient)/(tabs)" />;
  if (user.role === "PSYCHOLOGIST") return <Redirect href="/(psychologist)/(tabs)" />;
  return <Redirect href="/(auth)/login" />;
}
