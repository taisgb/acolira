import { Redirect, Stack } from "expo-router";
import { Loading } from "@/components/ui";
import { useAuth } from "@/providers/auth-provider";
import { PsychologistOnboardingCoordinator } from "@/providers/onboarding-provider";

export default function PsychologistLayout() {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  if (!user) return <Redirect href="/(auth)/login" />;
  if (user.role !== "PSYCHOLOGIST") return <Redirect href="/" />;
  return (
    <PsychologistOnboardingCoordinator>
      <Stack screenOptions={{ headerShown: false }} />
    </PsychologistOnboardingCoordinator>
  );
}
