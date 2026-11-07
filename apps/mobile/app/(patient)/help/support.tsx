import { useProfessionalSpace } from "@/providers/professional-space-provider";
import HelpRequest from "@/features/help/screens/HelpRequestScreen";
export default function HelpRequestRoute() {
  const { palette } = useProfessionalSpace();
  return <HelpRequest accentColor={palette.strong} />;
}
