import { EmailChangeScreen } from "@/features/account/email-change/screens/EmailChangeScreen";
import { useProfessionalSpace } from "@/providers/professional-space-provider";

export default function PatientEmailChangeScreen() {
  const { palette } = useProfessionalSpace();
  return <EmailChangeScreen accent={palette.strong} fallbackRoute="/(patient)/(tabs)/profile" />;
}
