"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  Leaf,
  LayoutDashboard,
  Home,
  BookOpen,
  Sparkles,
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
  Palette,
  UserRound,
  MessageSquareText,
} from "lucide-react";
import type { PatientProfessionalSpace, User } from "@/lib/types";
import { Button } from "./ui/button";
import { api, session } from "@/lib/api";
import { accentForTheme, patientProfessionalSpaceContext } from "@/lib/professional-space";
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
  const patientSpaceContext = patientProfessionalSpaceContext(
    typeof window === "undefined" ? null : window.location.hostname,
    process.env.NEXT_PUBLIC_SPACE_DOMAIN || "acolira.com.br",
  );
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false),
    [error, setError] = useState(""),
    [patientSpace, setPatientSpace] = useState<PatientProfessionalSpace | null>(null);

  useEffect(() => {
    let active = true;
    if (user.role !== "PATIENT") {
      setPatientSpace(null);
      return;
    }
    void api<PatientProfessionalSpace | null>(patientSpaceContext.dataPath)
      .then((value) => {
        if (active) setPatientSpace(value);
      })
      .catch(() => {
        if (active) setPatientSpace(null);
      });
    return () => {
      active = false;
    };
  }, [user.id, user.role, patientSpaceContext.dataPath]);

  useEffect(() => {
    setOpen(false);
  }, [path]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const sidebar = document.getElementById("app-sidebar");
    const focusableItems = () => Array.from(
      sidebar?.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])') || [],
    ).filter((item) => item.offsetParent !== null);
    requestAnimationFrame(() => focusableItems()[0]?.focus());

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        requestAnimationFrame(() => menuButtonRef.current?.focus());
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusableItems();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  const admin = user.role === "ADMIN";
  const psych = user.role === "PSYCHOLOGIST";
  const patient = user.role === "PATIENT";
  const brandedPatient = patient && Boolean(patientSpace);
  const brandedHome = brandedPatient && path === "/app";
  const professionalInitials = (patientSpace?.professionalName ?? "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toLocaleUpperCase("pt-BR") || "•";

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
        ["/app/ferramentas", "Ferramentas", Sparkles],
      ] as const);

  const adminNavSections = [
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

  const patientMobileNav = [
    ["/app", "Hoje", Home],
    ["/app/historico", "Histórico", Activity],
    ["/app/sessao", "Sessão", NotebookPen],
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

  const layoutStyle = patientSpace
    ? ({ "--primary": accentForTheme(patientSpace.accentTheme) } as CSSProperties)
    : undefined;

  async function logout() {
    try {
      await session({ action: "logout" });
      onLogout();
    } catch (e) {
      setError(ErrorText(e));
    }
  }

  const roleClass = admin ? "role-admin" : psych ? "role-professional" : "role-patient";

  return (
    <div className={`app-layout ${roleClass}${brandedPatient ? " patient-space-branded-shell" : ""}${brandedHome ? " patient-home-branded-shell" : ""}`} style={layoutStyle}>
      <div className="mobile-bar">
        <Link href={admin ? "/admin" : "/app"} className={patientSpace ? "brand patient-mobile-brand" : "brand"}>
          {patientSpace ? (
            <>
              <span className="mobile-space-mark">
                {patientSpace.logoAvailable ? (
                  <span
                    className="space-image"
                    style={{
                      backgroundImage: `url('/api/backend${patientSpaceContext.logoPath}')`,
                    }}
                    aria-hidden
                  />
                ) : (
                  professionalInitials
                )}
              </span>
              <span className="mobile-space-copy">
                <strong>{patientSpace.spaceName}</strong>
                <small>acolira · com {patientSpace.professionalName}</small>
              </span>
            </>
          ) : (
            <>
              <Leaf />
              acolira<span>•</span>
            </>
          )}
        </Link>
        {!patient && (
          <Button
            ref={menuButtonRef}
            variant="ghost"
            size="icon"
            aria-label={open ? "Fechar menu" : "Abrir menu"}
            aria-expanded={open}
            aria-controls="app-sidebar"
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </Button>
        )}
      </div>

      {open && !patient && (
        <button
          className="sidebar-overlay"
          aria-label="Fechar menu"
          onClick={() => {
            setOpen(false);
            requestAnimationFrame(() => menuButtonRef.current?.focus());
          }}
        />
      )}

      <aside id="app-sidebar" className={`sidebar ${open ? "is-open" : ""}`}>
        {brandedPatient && patientSpace ? (
          <Link href="/app" className="patient-home-sidebar-brand" aria-label={`Início do espaço ${patientSpace.spaceName}, com ${patientSpace.professionalName}`}>
            <span className="patient-home-sidebar-logo" aria-hidden="true">
              {patientSpace.logoAvailable ? (
                <span className="space-image" style={{ backgroundImage: `url('/api/backend${patientSpaceContext.logoPath}')` }} />
              ) : (
                professionalInitials
              )}
            </span>
            <span className="patient-home-sidebar-title">{patientSpace.spaceName}</span>
            {patientSpace.professionalName !== patientSpace.spaceName && (
              <span className="patient-home-sidebar-subtitle">com {patientSpace.professionalName}</span>
            )}
          </Link>
        ) : (
          <Link href={admin ? "/admin" : "/app"} className="brand">
            <Leaf />
            acolira<span>•</span>
          </Link>
        )}
        <div className="workspace-label">
          {admin
            ? "ADMINISTRAÇÃO"
            : psych
              ? "ESPAÇO PROFISSIONAL"
              : "MEU ESPAÇO DE CUIDADO"}
        </div>

        <nav aria-label="Navegação principal">
          {admin
            ? adminNavSections.map((section) => (
                <div className="sidebar-nav-section" key={section.label}>
                  <div className="sidebar-nav-section-label">{section.label}</div>
                  {section.items.map(([href, label, Icon]) => {
                    const active = isActive(href);
                    return (
                      <Link
                        key={href}
                        href={href}
                        onClick={() => setOpen(false)}
                        aria-current={active ? "page" : undefined}
                        className={active ? "active" : ""}
                      >
                        <Icon size={19} aria-hidden="true" />
                        <span>{label}</span>
                      </Link>
                    );
                  })}
                </div>
              ))
            : nav.map(([href, label, Icon]) => {
                const active = isActive(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={active ? "active" : ""}
                  >
                    <Icon size={19} aria-hidden="true" />
                    <span>{label}</span>
                  </Link>
                );
              })}
        </nav>

        <div className="sidebar-bottom">
          <div className="privacy-note">
            <ShieldCheck size={18} aria-hidden="true" />
            <span>
              {admin
                ? "Acesso operacional. Conteúdo clínico protegido."
                : "Seus dados merecem cuidado. Seu acesso é protegido."}
            </span>
          </div>
          {brandedPatient && (
            <div className="patient-sidebar-powered-by"><span>Tecnologia</span><strong><Leaf size={16} aria-hidden="true" /> acolira</strong></div>
          )}
          <Link
            href="/app/conta"
            onClick={() => setOpen(false)}
            className={`account-link ${isActive("/app/conta") ? "active" : ""}`}
            aria-current={isActive("/app/conta") ? "page" : undefined}
          >
            <Settings size={18} aria-hidden="true" />
            Perfil e configurações
          </Link>
          <button className="account-link" onClick={logout}>
            <LogOut size={18} aria-hidden="true" />
            Sair da conta
          </button>
          {error && <small role="alert">{error}</small>}
          <div className="profile">
            <span className="avatar">{user.displayName.slice(0, 2).toUpperCase()}</span>
            <div>
              <strong>{user.displayName}</strong>
              <small>{admin ? "Administração" : psych ? "Profissional" : "Paciente"}</small>
            </div>
          </div>
        </div>
      </aside>

      <div className="workspace">
        <div className="topbar">
          <span>
            {patientSpace
              ? `${patientSpace.spaceName} · acompanhamento com ${patientSpace.professionalName}`
              : "Seu cuidado, com continuidade."}
          </span>
          <span>
            <span className="status-dot" /> Ambiente pessoal e protegido
          </span>
        </div>
        <main id="conteudo" className="content" tabIndex={-1}>
          {children}
        </main>
        <footer className="app-footer">
          Acolira <span>Um cuidado que continua.</span>
        </footer>
      </div>


      {patient && (
        <nav className="patient-bottom-nav" aria-label="Navegação do paciente">
          {patientMobileNav.map(([href, label, Icon]) => {
            const active = isPatientMobileActive(href);
            return (
              <Link
                key={href}
                href={href}
                className={active ? "active" : ""}
                aria-current={active ? "page" : undefined}
              >
                <Icon size={20} aria-hidden="true" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
