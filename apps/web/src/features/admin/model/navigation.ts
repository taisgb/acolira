import { LayoutDashboard, Users, HeartHandshake, Mail, MessageSquareText, CreditCard, BookOpen, Activity, ScrollText } from "lucide-react";

export const adminNavSections = [
    {
      label: "GESTÃO",
      items: [
        ["/admin", "Visão geral", LayoutDashboard],
        ["/admin/users", "Pessoas", Users],
        ["/admin/relationships", "Vínculos", HeartHandshake],
        ["/admin/invitations", "Convites", Mail],
        ["/admin/feedback", "Feedback do beta", MessageSquareText],
      ] as const,
    },
    {
      label: "PLANOS E RECEITA",
      items: [
        ["/admin/subscriptions", "Assinaturas", CreditCard],
        ["/admin/financeiro", "Financeiro", CreditCard],
        ["/admin/plans", "Planos", BookOpen],
      ] as const,
    },
    {
      label: "OPERAÇÃO",
      items: [
        ["/admin/operacao", "Processamento", Activity],
        ["/admin/audit", "Auditoria", ScrollText],
      ] as const,
    },
  ] as const;
