"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  Leaf,
  LayoutDashboard,
  BookOpen,
  NotebookPen,
  Users,
  HeartHandshake,
  CreditCard,
  Settings,
  LogOut,
  ShieldCheck,
  Menu,
  X,
  Activity,
  Mail,
  ScrollText,
} from "lucide-react";
import type { User } from "@/lib/types";
import { Button } from "./ui/button";
import { session } from "@/lib/api";
import { ErrorText } from "./common";
export function Shell({
  user,
  onLogout,
  children,
}: {
  user: User;
  onLogout: () => void;
  children: ReactNode;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false),
    [error, setError] = useState("");
  const admin = user.role === "ADMIN",
    psych = user.role === "PSYCHOLOGIST";
  const nav = admin
    ? ([
        ["/admin", "Visão geral", LayoutDashboard],
        ["/admin/users", "Pessoas", Users],
        ["/admin/subscriptions", "Assinaturas", CreditCard],
        ["/admin/financeiro", "Financeiro", CreditCard],
        ["/admin/plans", "Planos", BookOpen],
        ["/admin/relationships", "Vínculos", HeartHandshake],
        ["/admin/invitations", "Convites", Mail],
        ["/admin/operacao", "Operação", Activity],
        ["/admin/audit", "Auditoria", ScrollText],
      ] as const)
    : psych
      ? ([
          ["/app", "Visão geral", LayoutDashboard],
          ["/app/pacientes", "Pacientes", Users],
          ["/app/convites", "Convites", Mail],
          ["/app/biblioteca", "Biblioteca", BookOpen],
          ["/app/assinatura", "Assinatura", CreditCard],
        ] as const)
      : ([
          ["/app", "Meu espaço", LayoutDashboard],
          ["/app/historico", "Meu histórico", Activity],
          ["/app/sessao", "Próxima sessão", NotebookPen],
          ["/app/vinculos", "Meu acompanhamento", HeartHandshake],
          ["/app/ferramentas", "Ferramentas", BookOpen],
        ] as const);
  async function logout() {
    try {
      await session({ action: "logout" });
      onLogout();
    } catch (e) {
      setError(ErrorText(e));
    }
  }
  return (
    <div className="app-layout">
      <div className="mobile-bar">
        <Link href="/app" className="brand">
          <Leaf />
          acolira<span>•</span>
        </Link>
        <Button
          variant="ghost"
          size="icon"
          aria-label={open ? "Fechar menu" : "Abrir menu"}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
        </Button>
      </div>
      {open && (
        <button
          className="sidebar-overlay"
          aria-label="Fechar menu"
          onClick={() => setOpen(false)}
        />
      )}
      <aside className={"sidebar " + (open ? "is-open" : "")}>
        <Link href={admin ? "/admin" : "/app"} className="brand">
          <Leaf />
          acolira<span>•</span>
        </Link>
        <div className="workspace-label">
          {admin
            ? "ADMINISTRAÇÃO"
            : psych
              ? "ESPAÇO PROFISSIONAL"
              : "MEU ESPAÇO DE CUIDADO"}
        </div>
        <nav aria-label="Navegação principal">
          {nav.map(([href, label, Icon]) => (
            <Link
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              aria-current={path === href ? "page" : undefined}
              className={path === href ? "active" : ""}
            >
              <Icon size={19} />
              {label}
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy-note">
            <ShieldCheck size={18} />
            <span>
              {admin
                ? "Acesso operacional. Conteúdo clínico protegido."
                : "Seus dados merecem cuidado. Seu acesso é protegido."}
            </span>
          </div>
          <Link
            href="/app/conta"
            onClick={() => setOpen(false)}
            className="account-link"
          >
            <Settings size={18} />
            Conta e privacidade
          </Link>
          <button className="account-link" onClick={logout}>
            <LogOut size={18} />
            Sair da conta
          </button>
          {error && <small role="alert">{error}</small>}
          <div className="profile">
            <span className="avatar">
              {user.displayName.slice(0, 2).toUpperCase()}
            </span>
            <div>
              <strong>{user.displayName}</strong>
              <small>
                {admin ? "Administração" : psych ? "Profissional" : "Paciente"}
              </small>
            </div>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <div className="topbar">
          <span>Seu cuidado, com continuidade.</span>
          <span>
            <span className="status-dot" /> Ambiente pessoal e protegido
          </span>
        </div>
        <main id="conteudo" className="content">
          {children}
        </main>
        <footer className="app-footer">
          Acolira <span>Um cuidado que continua.</span>
        </footer>
      </div>
    </div>
  );
}
