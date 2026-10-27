import { Redirect, Stack } from "expo-router";
import { Loading } from "@/components/ui";
import { useAuth } from "@/providers/auth-provider";
import { ProfessionalSpaceProvider } from "@/providers/professional-space-provider";
import { PatientOnboardingCoordinator } from "@/providers/onboarding-provider";

export default function PatientLayout() {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  if (!user) return <Redirect href="/(auth)/login" />;
  if (user.role !== "PATIENT") return <Redirect href="/" />;
  return (
    <ProfessionalSpaceProvider>
      <PatientOnboardingCoordinator>
        <Stack screenOptions={{ headerShown: false }} />
      </PatientOnboardingCoordinator>
    </ProfessionalSpaceProvider>
  );
}
