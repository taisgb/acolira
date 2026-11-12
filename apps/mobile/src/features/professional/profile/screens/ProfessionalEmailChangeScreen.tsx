import { EmailChangeScreen } from "@/features/account/email-change/screens/EmailChangeScreen";
import { useProfessionalVisualTheme } from "@/features/professional-space/model/use-professional-visual-theme";

export default function ProfessionalEmailChangeScreen() {
  const theme = useProfessionalVisualTheme();
  return <EmailChangeScreen accent={theme.strong} fallbackRoute="/(psychologist)/(tabs)/profile" />;
}
