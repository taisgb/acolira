import { CareGoals } from "@/features/goals/components/CareGoals";
import { useProfessionalVisualTheme } from "@/features/professional-space/model/use-professional-visual-theme";
import { PatientSubscreenHeader, ThemePending } from "@/features/professional/patients/components/PatientSubscreen";
import { Screen } from "@/shared/ui";
import { useLocalSearchParams, useRouter } from "expo-router";

/** Tela 4 — Metas. Reutiliza CareGoals (criação, edição, check-ins); permissões no backend. */
export default function ProfessionalPatientGoals() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useProfessionalVisualTheme();
  if (!theme.ready) return <ThemePending/>;
  return <Screen>
    <PatientSubscreenHeader title="Metas" subtitle="Metas em acompanhamento, pendentes de aceite e concluídas, com progresso e check-ins." accent={theme.strong} onBack={() => router.back()}/>
    {id ? <CareGoals patientId={id} filterable accent={{ strong: theme.strong, soft: theme.soft }}/> : null}
  </Screen>;
}
