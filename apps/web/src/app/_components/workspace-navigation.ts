import { LayoutDashboard, Home, Users, Mail, BookOpen, Palette, CreditCard, Activity, NotebookPen, Target, Sparkles, UserRound } from "lucide-react";
import { adminNavSections } from "@/features/admin/model/navigation";

/** Presentation destinations only; authorization remains in session/API and route composition. */
export function workspaceNavigation(psych: boolean, path: string) {
  const nav = psych
    ? ([
        ["/app", "Visão geral", LayoutDashboard],
        ["/app/pacientes", "Pacientes", Users],
        ["/app/convites", "Convites", Mail],
        ["/app/biblioteca", "Biblioteca", BookOpen],
        ["/app/espaco", "Espaço profissional", Palette],
        ["/app/assinatura", "Assinatura", CreditCard],
      ] as const)
    : ([
        ["/app", "Hoje", Home],
        ["/app/historico", "Histórico", Activity],
        ["/app/sessao", "Sessão", NotebookPen],
        ["/app/metas", "Metas", Target],
        ["/app/ferramentas", "Ferramentas", Sparkles],
      ] as const);

  const patientMobileNav = [
    ["/app", "Hoje", Home],
    ["/app/historico", "Histórico", Activity],
    ["/app/sessao", "Sessão", NotebookPen],
    ["/app/metas", "Metas", Target],
    ["/app/ferramentas", "Ferramentas", Sparkles],
    ["/app/conta", "Perfil", UserRound],
  ] as const;

  const isActive = (href: string) => {
    if (href === "/app" || href === "/admin") return path === href;
    return path === href || path.startsWith(`${href}/`);
  };

  const isPatientMobileActive = (href: string) => {
    if (href === "/app") return path === "/app" || path === "/app/registro";
    return isActive(href);
  };

  return { nav, adminNavSections, patientMobileNav, isActive, isPatientMobileActive };
}
