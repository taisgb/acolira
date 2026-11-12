import { useProfessionalSpace } from "@/providers/professional-space-provider";
import HelpCenter from "@/features/help/screens/HelpCenterScreen";
export default function HelpCenterRoute() {
  const { palette } = useProfessionalSpace();
  return <HelpCenter accentColor={palette.strong} />;
}
