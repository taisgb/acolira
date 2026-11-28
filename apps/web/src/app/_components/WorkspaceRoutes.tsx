"use client";
import Link from "next/link";
import type { User } from "@/lib/types";
import { ProfessionalPatientsPage } from "@/features/professional/patients/screens/ProfessionalPatientsPage";
import { PatientHome } from "@/features/patient/home/screens/PatientHomePage";
import { EmotionalRecordPage } from "@/features/patient/emotional-records/screens/EmotionalRecordPage";
import { History } from "@/features/patient/emotional-history/screens/History";
import { SessionNotesPage } from "@/features/patient/session-notes/screens/SessionNotesPage";
import { ProfessionalHomeDashboard as ProfessionalHome } from "@/features/professional/dashboard/screens/ProfessionalDashboard";
import { Invitations } from "@/features/professional/invitations/screens/Invitations";
import { PatientDetail } from "@/features/professional/patients/screens/PatientDetail";
import { Account } from "@/features/account/screens/Account";
import { Billing } from "@/features/professional/subscription/screens/Billing";
import { ProfessionalSpaceSettings } from "@/features/professional-space/screens/ProfessionalSpaceSettings";
import { AdminHome, AdminList, Operations, Finance } from "@/features/admin/screens/Admin";
import { AdminFeedback } from "@/features/admin/feedback/screens/AdminFeedback";
import { PsychologistAccessPlan } from "@/features/admin/plan-access/screens/PsychologistAccessPlan";
import { Library } from "@/features/professional/tools/screens/Library";
import { PatientTools } from "@/features/patient/tools/screens/PatientTools";
import { ToolSessionView } from "@/features/patient/tools/screens/ToolSessionView";
import { PatientGoalsPage } from "@/features/patient/goals/screens/PatientGoalsPage";
import { Button } from "@/shared/ui/Button/Button";
import { Empty } from "@/shared/ui/Empty";

export function WorkspaceRoutes({ path, user, onChanged, onLogout }: {
  path: string;
  user: User;
  onChanged: () => Promise<void>;
  onLogout: () => void;
}) {
  const home = [
    "/",
    "/entrar",
    "/cadastro",
    "/recuperar",
    "/app",
    "/admin/entrar",
  ].includes(path);
  let content;
  if (path === "/app/conta")
    content = <Account user={user} onChanged={onChanged} onLogout={onLogout} />;
  else if (user.role === "ADMIN") {
    if (home || path === "/admin") content = <AdminHome />;
    else if (path === "/admin/operacao") content = <Operations />;
    else if (path === "/admin/financeiro") content = <Finance />;
    else if (path === "/admin/feedback") content = <AdminFeedback />;
    else if (/^\/admin\/psychologists\/[a-f0-9-]{36}$/.test(path))
      content = <PsychologistAccessPlan id={path.split("/")[3]!} />;
    else if (
      /^\/admin\/(users|subscriptions|plans|relationships|invitations|audit)$/.test(
        path,
      )
    )
      content = <AdminList resource={path.split("/")[2]} />;
  } else if (user.role === "PATIENT") {
    if (home) content = <PatientHome user={user} />;
    else if (path === "/app/registro") content = <EmotionalRecordPage />;
    else if (path === "/app/historico") content = <History />;
    else if (path === "/app/sessao") content = <SessionNotesPage />;
    else if (path === "/app/vinculos") content = <Account user={user} onChanged={onChanged} onLogout={onLogout} initialPanel="relationships" />;
    else if (path === "/app/metas") content = <PatientGoalsPage />;
    else if (path === "/app/ferramentas") content = <PatientTools />;
    else if (/^\/app\/ferramentas\/sessoes\/[a-f0-9-]{36}$/.test(path))
      content = <ToolSessionView id={path.split("/")[4]} />;
  } else if (user.role === "PSYCHOLOGIST") {
    if (home) content = <ProfessionalHome user={user} />;
    else if (path === "/app/pacientes") content = <ProfessionalPatientsPage />;
    else if (/^\/app\/pacientes\/[a-f0-9-]{36}$/.test(path))
      content = <PatientDetail id={path.split("/")[3]} />;
    else if (path === "/app/convites") content = <Invitations />;
    else if (path === "/app/assinatura") content = <Billing userId={user.id} />;
    else if (path === "/app/espaco") content = <ProfessionalSpaceSettings professionalName={user.displayName} />;
    else if (path === "/app/biblioteca") content = <Library />;
    else if (/^\/app\/ferramentas\/sessoes\/[a-f0-9-]{36}$/.test(path))
      content = <ToolSessionView id={path.split("/")[4]} readOnly />;
  }
  return content || (
    <Empty
            title="Página indisponível"
            action={
              <Button asChild>
                <Link href={user.role === "ADMIN" ? "/admin" : "/app"}>
                  Voltar ao início
                </Link>
              </Button>
            }
          >
            Esta página não existe ou não está disponível para o seu perfil.
          </Empty>
  );
}
