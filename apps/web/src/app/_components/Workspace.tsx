"use client";
import { useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { PatientIdentityContext, usePatientIdentitySource } from "@/features/professional-space/hooks/usePatientIdentity";
import { ProfessionalOwnSpaceProvider } from "@/features/professional-space/hooks/useProfessionalOwnSpace";
import { Auth } from "@/features/auth/screens/Auth";
import { Shell } from "@/app/_components/Shell";
import { LinkAction } from "@/features/auth/screens/LinkAction";
import { AccountRecovery } from "@/features/account-recovery/screens/AccountRecovery";
import { ACCOUNT_RECOVERY_PATH } from "@/features/account-recovery/model/account-recovery";
import { Invitation } from "@/features/invitations/screens/Invitation";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Header } from "@/shared/ui/Header";
import { Loading } from "@/shared/ui/Loading";
import { WorkspaceRoutes } from "./WorkspaceRoutes";
import { useWorkspaceSession } from "@/features/auth/hooks/useWorkspaceSession";
import { useAccountTimeZone } from "@/features/account/hooks/useAccountTimeZone";

export function Workspace() {
  const path = usePathname(),
    router = useRouter();
  const signedOut = useCallback(() => router.replace("/entrar"), [router]);
  const { user, setUser, loading, error, reload: load, logout, acceptLogin } = useWorkspaceSession(signedOut);
  const identity = usePatientIdentitySource(user, path);
  useAccountTimeZone(user, setUser);
  const action = [
    "verify-email",
    "accept-invitation",
    "confirm-email-change",
    "reset-password",
  ].find((x) => path === "/" + x || (x === "reset-password" && path === "/admin/reset-password"));
  if (loading) return <main className="workspace-bootstrap-state"><Loading variant="content" /></main>;
  if (path === ACCOUNT_RECOVERY_PATH) return <AccountRecovery />;
  if (action === "accept-invitation") return <Invitation user={user} onComplete={load} />;
  if (action)
    return (
      <LinkAction
        kind={action}
        adminRecovery={path === "/admin/reset-password"}
        authenticated={Boolean(user)}
        onChanged={load}
      />
    );
  if (user?.role === "PATIENT" && identity.status === "loading") return <main className="workspace-bootstrap-state"><Loading variant="content" /></main>;
  if (user?.role === "PATIENT" && identity.slug && !identity.data && identity.status === "empty") {
    return (
      <main id="conteudo" tabIndex={-1} className="content narrow">
        <Header
          eyebrow="ESPAÇO PROFISSIONAL"
          title="Sua conta ainda não está vinculada a este espaço"
          description="Você entrou com uma conta que não possui vínculo ativo com este Espaço Profissional."
        />
        <Card>
          <p>Se você recebeu um convite para este espaço, utilize o link enviado para o seu e-mail para criar ou confirmar o vínculo.</p>
          <p className="hint">O endereço do Espaço Profissional identifica o ambiente, mas não concede acesso sem um vínculo válido.</p>
          <div className="row">
            <Button asChild><Link href="/accept-invitation">Usar convite</Link></Button>
            <Button asChild variant="outline"><a href={`${window.location.protocol}//${process.env.NEXT_PUBLIC_SPACE_DOMAIN || "acolira.com.br"}${window.location.port ? `:${window.location.port}` : ""}/app`}>Voltar ao meu espaço</a></Button>
          </div>
        </Card>
      </main>
    );
  }
  if (user?.role === "PATIENT" && identity.status === "error" && !identity.data) return <main className="content narrow"><ErrorState title="Não foi possível abrir seu espaço" description="Tente novamente para confirmar a identidade do seu acompanhamento." onRetry={() => window.dispatchEvent(new Event("acolira:relationship-changed"))} /></main>;
  if (!user) {
    if (error && path.startsWith("/app"))
      return (
        <main className="content narrow">
          <ErrorState
            title="Não foi possível abrir seu espaço"
            description={error}
            onRetry={() => { void load(); }}
          />
        </main>
      );
    return (
      <Auth
        key={path}
        mode={
          path === "/cadastro"
            ? "cadastro"
            : path === "/admin/recuperar"
              ? "admin-recuperar"
              : path === "/recuperar"
              ? "recuperar"
              : path.startsWith("/admin")
                ? "admin"
                : "login"
        }
        onLogin={acceptLogin}
      />
    );
  }
  return (
    <PatientIdentityContext.Provider value={identity}>
    <ProfessionalOwnSpaceProvider key={user.id} enabled={user.role === "PSYCHOLOGIST"}>
    <Shell user={user} onLogout={logout}>
      <div key={`${path}-${user.id}`}>
        <WorkspaceRoutes path={path} user={user} onChanged={load} onLogout={logout} />
      </div>
    </Shell>
    </ProfessionalOwnSpaceProvider>
    </PatientIdentityContext.Provider>
  );
}
