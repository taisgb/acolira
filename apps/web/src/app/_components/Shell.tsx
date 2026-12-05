"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { History, House, NotebookPen, Sparkles, Target, UserRound } from "lucide-react";
import { Logo } from "@/shared/ui/Logo";
import type { User } from "@/lib/types";
import { Button } from "@/shared/ui/Button/Button";
import { session } from "@/lib/api";
import { accentStyleVars, professionalEffectiveAccent } from "@/features/professional-space/model/professional-space";
import { ErrorText } from "@/shared/lib/error-text";
import "@/styles/34-patient-goals-navigation.css";
import { useProfessionalOwnSpace } from "@/features/professional-space/hooks/useProfessionalOwnSpace";
import { usePatientIdentity } from "@/features/professional-space/hooks/usePatientIdentity";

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
  const identity = usePatientIdentity();
  const patientSpace = identity.data;
  const ownSpace = useProfessionalOwnSpace();
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false),
    [error, setError] = useState("");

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
        ["/app", "Visão geral"],
        ["/app/pacientes", "Pacientes"],
        ["/app/convites", "Convites"],
        ["/app/biblioteca", "Biblioteca"],
        ["/app/espaco", "Espaço profissional"],
        ["/app/assinatura", "Assinatura"],
      ] as const)
    : ([
        ["/app", "Início"],
        ["/app/historico", "Histórico"],
        ["/app/sessao", "Sessão"],
        ["/app/metas", "Metas"],
        ["/app/ferramentas", "Ferramentas"],
      ] as const);

  const adminNavSections = [
    {
      label: "Gestão",
      items: [
        ["/admin", "Visão geral"],
        ["/admin/users", "Pessoas"],
        ["/admin/relationships", "Vínculos"],
        ["/admin/invitations", "Convites"],
        ["/admin/feedback", "Feedback do beta"],
      ] as const,
    },
    {
      label: "Planos e receita",
      items: [
        ["/admin/subscriptions", "Assinaturas"],
        ["/admin/financeiro", "Financeiro"],
        ["/admin/plans", "Planos"],
      ] as const,
    },
    {
      label: "Operação",
      items: [
        ["/admin/operacao", "Processamento"],
        ["/admin/audit", "Auditoria"],
      ] as const,
    },
  ] as const;

  const patientMobileNav = [
    ["/app", "Início", House],
    ["/app/historico", "Histórico", History],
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

  const professionalAccent = psych ? professionalEffectiveAccent(ownSpace.data) : null;
  const personalized = patient ? Boolean(patientSpace) : Boolean(professionalAccent?.personalized);
  const layoutStyle = patientSpace
    ? (accentStyleVars(patientSpace.accentTheme, patientSpace.accentHex) as CSSProperties)
    : professionalAccent?.vars;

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
    <div className={`app-layout ${roleClass}${brandedPatient ? " patient-space-branded-shell" : ""}${brandedHome ? " patient-home-branded-shell" : ""}`} style={layoutStyle} data-accent={personalized ? "personalized" : "institutional"}>
      <div className="mobile-bar">
        <Link href={admin ? "/admin" : "/app"} className={patientSpace ? "brand patient-mobile-brand" : "brand"}>
          {patientSpace ? (
            <>
              <span className="mobile-space-mark">
                {patientSpace.logoAvailable ? (
                  <span
                    className="space-image"
                    style={{
                      backgroundImage: `url('/api/backend${identity.logoPath}')`,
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
            <Logo height={26} />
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
            {open ? "Fechar" : "Menu"}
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
                <span className="space-image" style={{ backgroundImage: `url('/api/backend${identity.logoPath}')` }} />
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
            <Logo height={30} tone={brandedPatient ? "green" : "paper"} />
          </Link>
        )}
        <div className="workspace-label">
          {admin
            ? "Administração"
            : psych
              ? "Espaço profissional"
              : "Meu espaço de cuidado"}
        </div>

        <nav aria-label="Navegação principal">
          {admin
            ? adminNavSections.map((section) => (
                <div className="sidebar-nav-section" key={section.label}>
                  <div className="sidebar-nav-section-label">{section.label}</div>
                  {section.items.map(([href, label]) => {
                    const active = isActive(href);
                    return (
                      <Link
                        key={href}
                        href={href}
                        onClick={() => setOpen(false)}
                        aria-current={active ? "page" : undefined}
                        className={active ? "active" : ""}
                      >
                        <span>{label}</span>
                      </Link>
                    );
                  })}
                </div>
              ))
            : nav.map(([href, label]) => {
                const active = isActive(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={active ? "active" : ""}
                  >
                    <span>{label}</span>
                  </Link>
                );
              })}
        </nav>

        <div className="sidebar-bottom">
          {brandedPatient && (
            <div className="patient-sidebar-powered-by"><span>Tecnologia</span><strong><Logo height={18} /></strong></div>
          )}
          <Link
            href="/app/conta"
            onClick={() => setOpen(false)}
            className={`account-link ${isActive("/app/conta") ? "active" : ""}`}
            aria-current={isActive("/app/conta") ? "page" : undefined}
          >
           
            Perfil e configurações
          </Link>
          <button className="account-link" onClick={logout}>
           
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
                <span className="bottom-nav-icon" aria-hidden="true"><Icon size={21} strokeWidth={active ? 2.3 : 1.8} /></span>
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
