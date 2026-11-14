"use client";
import { withStyles } from "@/shared/lib/css-modules";
import Link from "next/link";
import { workspaceNavigation } from "./workspace-navigation";
import { WorkspaceFrame } from "@/shared/layout/WorkspaceFrame/WorkspaceFrame";
import { useNavigationDrawer } from "@/shared/hooks/useNavigationDrawer";
import { usePathname } from "next/navigation";
import { useState, type CSSProperties, type ReactNode } from "react";
import { Leaf, Settings, LogOut, Menu, X, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import type { User } from "@/lib/types";
import { Button } from "@/shared/ui/Button/Button";
import { session } from "@/lib/api";
import { accentStyleVars, professionalEffectiveAccent } from "@/features/professional-space/model/professional-space";
import { ErrorText } from "@/shared/lib/error-text";
import { useProfessionalOwnSpace } from "@/features/professional-space/hooks/useProfessionalOwnSpace";
import { usePatientIdentity } from "@/features/professional-space/hooks/usePatientIdentity";
import { useMediaQuery, useSidebarCollapsed } from "@/shared/hooks/useSidebarCollapsed";
import styles from "./Shell.module.css";
import appearanceStyles from "./Shell.appearance.module.css";
import { useAppearance } from "@/shared/hooks/useAppearance";
import { AppearanceToggle } from "@/shared/ui/AppearanceToggle/AppearanceToggle";
import {
  SidebarNavItem,
  type AnimatedSidebarIcon,
} from "@/shared/ui/SidebarNavItem/SidebarNavItem";
import { LayoutDashboardIcon } from "@animateicons/react/lucide/layout-dashboard-icon";
import { HouseIcon } from "@animateicons/react/lucide/house-icon";
import { UsersIcon } from "@animateicons/react/lucide/users-icon";
import { MailIcon } from "@animateicons/react/lucide/mail-icon";
import { BookOpenIcon } from "@animateicons/react/lucide/book-open-icon";
import { PaletteIcon } from "@animateicons/react/lucide/palette-icon";
import { CreditCardIcon } from "@animateicons/react/lucide/credit-card-icon";
import { ActivityIcon } from "@animateicons/react/lucide/activity-icon";
import { NotebookPenIcon } from "@animateicons/react/lucide/notebook-pen-icon";
import { TargetIcon } from "@animateicons/react/lucide/target-icon";
import { SparklesIcon } from "@animateicons/react/lucide/sparkles-icon";
import { AppTopbar } from "@/shared/layout/AppTopbar/AppTopbar";

const animatedIcons: Record<string, AnimatedSidebarIcon> = {
  "/app/pacientes": UsersIcon,
  "/app/convites": MailIcon,
  "/app/biblioteca": BookOpenIcon,
  "/app/espaco": PaletteIcon,
  "/app/assinatura": CreditCardIcon,
  "/app/historico": ActivityIcon,
  "/app/sessao": NotebookPenIcon,
  "/app/metas": TargetIcon,
  "/app/ferramentas": SparklesIcon,
};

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
  const [collapsedPref, setCollapsedPref] = useSidebarCollapsed(user.id);
  const [appearance, setAppearance] = useAppearance(user.id, user.role !== "ADMIN");
  const isDesktop = useMediaQuery("(min-width: 821px)");
  const isTablet = useMediaQuery("(max-width: 1100px)");
  const { open, setOpen, menuButtonRef } = useNavigationDrawer(path, isDesktop);
  const [error, setError] = useState("");


  const admin = user.role === "ADMIN";
  const psych = user.role === "PSYCHOLOGIST";
  const patient = user.role === "PATIENT";
  const curvedSidebar = patient || psych;
  const compact = curvedSidebar && isDesktop && (isTablet || collapsedPref);
  const tip = (label: string) => compact ? label : undefined;
  const brandedPatient = patient && Boolean(patientSpace);
  const brandedHome = brandedPatient && path === "/app";
  const professionalInitials = (patientSpace?.professionalName ?? "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toLocaleUpperCase("pt-BR") || "•";

  const { nav, adminNavSections, patientMobileNav, isActive, isPatientMobileActive } = workspaceNavigation(psych, path);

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
    <div className={withStyles(styles, `app-layout ${styles.layout} ${appearanceStyles.appearanceRoot} ${roleClass}${brandedPatient ? " patient-space-branded-shell" : ""}${brandedHome ? " patient-home-branded-shell" : ""}`)} style={layoutStyle} data-sidebar={curvedSidebar ? (collapsedPref ? "collapsed" : "expanded") : undefined} data-accent={personalized ? "personalized" : "institutional"} data-appearance={curvedSidebar ? appearance : undefined}>
      <div className={withStyles(styles, "mobile-bar")}>
        <Link href={admin ? "/admin" : "/app"} className={withStyles(styles, patientSpace ? "brand patient-mobile-brand" : "brand")}>
          {patientSpace ? (
            <>
              <span className={withStyles(styles, "mobile-space-mark")}>
                {patientSpace.logoAvailable ? (
                  <span
                    className={withStyles(styles, "space-image")}
                    style={{
                      backgroundImage: `url('/api/backend${identity.logoPath}')`,
                    }}
                    aria-hidden
                  />
                ) : (
                  professionalInitials
                )}
              </span>
              <span className={withStyles(styles, "mobile-space-copy")}>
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
        {curvedSidebar && (
          <AppearanceToggle appearance={appearance} onChange={setAppearance} className={withStyles(styles, appearanceStyles.mobileToggle)} />
        )}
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
          className={withStyles(styles, "sidebar-overlay")}
          aria-label="Fechar menu"
          onClick={() => {
            setOpen(false);
            requestAnimationFrame(() => menuButtonRef.current?.focus());
          }}
        />
      )}

      <aside id="app-sidebar" className={withStyles(styles, `sidebar ${styles.sidebar} ${open ? "is-open" : ""}`)}>
        {brandedPatient && patientSpace ? (
          <Link href="/app" className={withStyles(styles, `patient-home-sidebar-brand ${styles.patientBrand}`)} aria-label={`Início do espaço ${patientSpace.spaceName}, com ${patientSpace.professionalName}`}>
            <span className={withStyles(styles, `patient-home-sidebar-logo ${styles.patientLogo}`)} aria-hidden="true">
              {patientSpace.logoAvailable ? (
                <span className={withStyles(styles, "space-image")} style={{ backgroundImage: `url('/api/backend${identity.logoPath}')` }} />
              ) : (
                professionalInitials
              )}
            </span>
            <span className={withStyles(styles, `patient-home-sidebar-title ${styles.patientTitle}`)}>{patientSpace.spaceName}</span>
            {patientSpace.professionalName !== patientSpace.spaceName && (
              <span className={withStyles(styles, `patient-home-sidebar-subtitle ${styles.patientSubtitle}`)}>com {patientSpace.professionalName}</span>
            )}
          </Link>
        ) : (
          <Link href={admin ? "/admin" : "/app"} className={withStyles(styles, `brand ${styles.brand}`)}>
            <Leaf />
            acolira<span>•</span>
          </Link>
        )}
        <div className={withStyles(styles, `workspace-label ${styles.workspaceLabel}`)}>
          {admin
            ? "ADMINISTRAÇÃO"
            : psych
              ? "ESPAÇO PROFISSIONAL"
              : "MEU ESPAÇO DE CUIDADO"}
        </div>

        <nav aria-label="Navegação principal">
          {admin
            ? adminNavSections.map((section) => (
                <div className={withStyles(styles, "sidebar-nav-section")} key={section.label}>
                  <div className={withStyles(styles, "sidebar-nav-section-label")}>{section.label}</div>
                  {section.items.map(([href, label, Icon]) => {
                    const active = isActive(href);
                    return (
                      <Link
                        key={href}
                        href={href}
                        onClick={() => setOpen(false)}
                        aria-current={active ? "page" : undefined}
                        className={withStyles(styles, active ? "active" : "")}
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
                  <SidebarNavItem
                    key={href}
                    href={href}
                    label={label}
                    icon={Icon}
                    animatedIcon={
                      href === "/app"
                        ? psych ? LayoutDashboardIcon : HouseIcon
                        : animatedIcons[href]
                    }
                    active={active}
                    compact={compact}
                    onNavigate={() => setOpen(false)}
                  />
                );
              })}
        </nav>

        <div className={withStyles(styles, "sidebar-bottom")}>
          {curvedSidebar && (
            <button
              type="button"
              className={withStyles(styles, `account-link ${styles.accountAction} ${styles.collapseToggle}`)}
              aria-controls="app-sidebar"
              aria-expanded={!collapsedPref}
              aria-label={collapsedPref ? "Expandir menu" : "Recolher menu"}
              title={tip(collapsedPref ? "Expandir menu" : "Recolher menu")}
              onClick={() => setCollapsedPref(!collapsedPref)}
            >
              {collapsedPref ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}
              <span>{collapsedPref ? "Expandir menu" : "Recolher menu"}</span>
            </button>
          )}
          <Link
            href="/app/conta"
            onClick={() => setOpen(false)}
            className={withStyles(styles, `account-link ${styles.accountAction} ${isActive("/app/conta") ? "active" : ""}`)}
            aria-current={isActive("/app/conta") ? "page" : undefined}
            title={tip("Perfil e configurações")}
          >
            <Settings size={18} aria-hidden="true" />
            <span>Perfil e configurações</span>
          </Link>
          <button className={withStyles(styles, `account-link ${styles.accountAction}`)} onClick={logout} title={tip("Sair da conta")}>
            <LogOut size={18} aria-hidden="true" />
            <span>Sair da conta</span>
          </button>
          {error && <small role="alert">{error}</small>}

        </div>
      </aside>

      <WorkspaceFrame header={<>
        {curvedSidebar ? (
          <AppTopbar
            userId={user.id}
            displayName={user.displayName}
            showTechnologyBranding={brandedPatient}
            appearance={appearance}
            onAppearanceChange={setAppearance}
            onLogout={() => {
              void logout();
            }}
            logoutError={error}
          />
        ) : (
          <div className={withStyles(styles, "topbar")}>
            {/* Preservar o cabeçalho atual do Admin */}
          </div>
        )}
      </>}>
        {children}
      </WorkspaceFrame>

      {patient && (
        <nav className={withStyles(styles, "patient-bottom-nav")} aria-label="Navegação do paciente">
          {patientMobileNav.map(([href, label, Icon]) => {
            const active = isPatientMobileActive(href);
            return (
              <Link
                key={href}
                href={href}
                className={withStyles(styles, active ? "active" : "")}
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
