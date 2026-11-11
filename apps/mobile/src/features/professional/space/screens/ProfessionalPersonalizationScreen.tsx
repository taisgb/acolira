import { Redirect } from "expo-router";
import { View } from "react-native";
import { useAuth } from "@/providers/auth-provider";
import { useProfessionalVisualTheme } from "@/features/professional-space/model/use-professional-visual-theme";
import { colors } from "@/theme/tokens";
import ProfessionalAddressScreen from "./ProfessionalAddressScreen";

export default function ProfessionalPersonalizationScreen() {
  const { user } = useAuth();
  return <PersonalizationContent key={user?.id ?? ""} />;
}
function PersonalizationContent() {
  const theme = useProfessionalVisualTheme();
  if (!theme.ready) return <View style={{ flex: 1, backgroundColor: colors.surfaceWarm }} />;
  if (!theme.canPersonalize) return <Redirect href="/(psychologist)/(tabs)/profile" />;
  return <ProfessionalAddressScreen tabRoot />;
}
