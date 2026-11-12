import { useRouter } from "expo-router";
import { View } from "react-native";
import { useAuth } from "@/providers/auth-provider";
import { useProfessionalVisualTheme } from "@/features/professional-space/model/use-professional-visual-theme";
import { BILLING_ROUTE, PLAN_NOTICES, personalizationAccess } from "@/features/professional/model/plan-availability";
import { Button, Empty, Screen, Title } from "@/shared/ui";
import { colors } from "@/theme/tokens";
import ProfessionalAddressScreen from "./ProfessionalAddressScreen";

export default function ProfessionalPersonalizationScreen() {
  const { user } = useAuth();
  return <PersonalizationContent key={user?.id ?? ""} />;
}
function PersonalizationContent() {
  const theme = useProfessionalVisualTheme();
  const router = useRouter();
  if (!theme.ready) return <View style={{ flex: 1, backgroundColor: colors.surfaceWarm }} />;
  if (personalizationAccess(theme.canPersonalize) === "not-included") {
    return <Screen>
      <Title>Personalizar espaço</Title>
      <Empty title="Indisponível no seu plano" description={PLAN_NOTICES.personalization} />
      <Button accentColor={theme.strong} onPress={() => router.push(BILLING_ROUTE as never)}>Ver planos</Button>
    </Screen>;
  }
  return <ProfessionalAddressScreen tabRoot />;
}
