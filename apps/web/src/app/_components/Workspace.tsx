"use client";
import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError } from "@/lib/api";
import type { PatientProfessionalSpace, PublicProfessionalSpace, User } from "@/lib/types";
import { professionalSlugFromHostname } from "@/features/professional-space/model/professional-space";
import { Auth } from "@/features/auth/screens/Auth";
import { Shell } from "@/app/_components/Shell";
import { ProfessionalPatientsPage } from "@/features/professional/patients/screens/ProfessionalPatientsPage";
import { PatientHome } from "@/features/patient/home/screens/PatientHomePage";
import { EmotionalRecordPage } from "@/features/patient/emotional-records/screens/EmotionalRecordPage";
import { History } from "@/features/patient/emotional-history/screens/History";
import { SessionItems } from "@/features/patient/session-notes/screens/SessionItems";
import { ProfessionalHomeDashboard as ProfessionalHome } from "@/features/professional/dashboard/screens/ProfessionalDashboard";
import { Invitations } from "@/features/professional/invitations/screens/Invitations";
import { PatientDetail } from "@/features/professional/patients/screens/PatientDetail";
import { Account } from "@/features/account/screens/Account";
import { Billing } from "@/features/professional/subscription/screens/Billing";
import { ProfessionalSpaceSettings } from "@/features/professional-space/screens/ProfessionalSpaceSettings";
import { AdminHome, AdminList, Operations, Finance } from "@/features/admin/screens/Admin";
import { AdminFeedback } from "@/features/admin/feedback/screens/AdminFeedback";
import { Library } from "@/features/professional/tools/screens/Library";
import { PatientTools } from "@/features/patient/tools/screens/PatientTools";
import { ToolSessionView } from "@/features/patient/tools/screens/ToolSessionView";
import { PatientGoalsPage } from "@/features/patient/goals/screens/PatientGoalsPage";
import { LinkAction } from "@/features/auth/screens/LinkAction";
import { Invitation } from "@/features/invitations/screens/Invitation";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card";
import { Empty } from "@/shared/ui/Empty";
import { ErrorState } from "@/shared/ui/ErrorState";
import { ErrorText } from "@/shared/lib/error-text";
import { Header } from "@/shared/ui/Header";
import { Loading } from "@/shared/ui/Loading";
export function Workspace() {
  const path = usePathname(),
    router = useRouter();
  const [user, setUser] = useState<User | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [hostSpace, setHostSpace] = useState<{ slug: string; access: "loading" | "allowed" | "denied"; publicSpace: PublicProfessionalSpace | null } | null>(null);
  const load = useCallback(async () => {
    try {
      setUser(await api<User>("/me"));
      setError("");
    } catch (e) {
      setUser(null);
      if (!(e instanceof ApiError && e.status === 401)) setError(ErrorText(e));
    } finally {
      setLoading(false);
    }
  }, []);
  const logout = useCallback(() => {
    setUser(null);
    router.replace("/entrar");
  }, [router]);
  useEffect(() => {
    let active = true;
    api<User>("/me")
      .then((value) => {
        if (active) {
          setUser(value);
          setLoading(false);
        }
      })
      .catch((e) => {
        if (active) {
          setUser(null);
          setLoading(false);
          if (!(e instanceof ApiError && e.status === 401))
            setError(ErrorText(e));
        }
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!user) return;
    window.addEventListener("acolira:signed-out", logout);
    return () => window.removeEventListener("acolira:signed-out", logout);
  }, [user, logout]);
  useEffect(() => {
    if (!user || user.role !== "PATIENT") { setHostSpace(null); return; }
    const slug = professionalSlugFromHostname(window.location.hostname, process.env.NEXT_PUBLIC_SPACE_DOMAIN || "acolira.com.br");
    if (!slug) { setHostSpace(null); return; }
    let active = true;
    setHostSpace({ slug, access: "loading", publicSpace: null });
    void Promise.all([
      api<PatientProfessionalSpace | null>(`/patient/professional-spaces/${slug}`),
      api<PublicProfessionalSpace | null>(`/public/professional-spaces/${slug}`).catch(() => null),
    ]).then(([patientSpace, publicSpace]) => {
      if (active) setHostSpace({ slug, access: patientSpace ? "allowed" : "denied", publicSpace });
    }).catch(() => { if (active) setHostSpace({ slug, access: "denied", publicSpace: null }); });
    return () => { active = false; };
  }, [user]);
  const action = [
    "verify-email",
    "accept-invitation",
    "confirm-email-change",
    "reset-password",
  ].find((x) => path === "/" + x);
  if (loading) return <main className="workspace-bootstrap-state"><Loading variant="content" /></main>;
  if (action === "accept-invitation") return <Invitation user={user} onComplete={load} />;
  if (action)
    return (
      <LinkAction
        kind={action}
        authenticated={Boolean(user)}
        onChanged={load}
      />
    );
  if (user?.role === "PATIENT" && hostSpace?.access === "loading") return <main className="workspace-bootstrap-state"><Loading variant="content" /></main>;
  if (user?.role === "PATIENT" && hostSpace?.access === "denied") {
    const name = hostSpace.publicSpace?.professionalName;
    return (
      <main id="conteudo" tabIndex={-1} className="content narrow">
        <Header
          eyebrow="ESPAÇO PROFISSIONAL"
          title={name ? `Sua conta ainda não está vinculada a ${name}` : "Sua conta ainda não está vinculada a este espaço"}
          description="Você entrou com uma conta que não possui vínculo ativo com este Espaço Profissional."
        />
        <Card>
          <p>{name ? `Se você recebeu um convite de ${name}, utilize o link enviado para o seu e-mail para criar ou confirmar o vínculo.` : "Se você recebeu um convite para este espaço, utilize o link enviado para o seu e-mail para criar ou confirmar o vínculo."}</p>
          <p className="hint">O endereço do Espaço Profissional identifica o ambiente, mas não concede acesso sem um vínculo válido.</p>
          <div className="row">
            <Button asChild><Link href="/accept-invitation">Usar convite</Link></Button>
            <Button asChild variant="outline"><a href={`${window.location.protocol}//${process.env.NEXT_PUBLIC_SPACE_DOMAIN || "acolira.com.br"}${window.location.port ? `:${window.location.port}` : ""}/app`}>Voltar ao meu espaço</a></Button>
          </div>
        </Card>
      </main>
    );
  }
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
            : path === "/recuperar"
              ? "recuperar"
              : path.startsWith("/admin")
                ? "admin"
                : "login"
        }
        onLogin={async () => {
          const me = await api<User>("/me");
          setUser(me);
          setError("");
        }}
      />
    );
  }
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
    content = <Account user={user} onChanged={load} onLogout={logout} />;
  else if (user.role === "ADMIN") {
    if (home || path === "/admin") content = <AdminHome />;
    else if (path === "/admin/operacao") content = <Operations />;
    else if (path === "/admin/financeiro") content = <Finance />;
    else if (path === "/admin/feedback") content = <AdminFeedback />;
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
    else if (path === "/app/sessao")
      content = (
        <>
          <Header
            eyebrow="PARA A PRÓXIMA CONVERSA"
            title="Próxima sessão"
            description="Um espaço para guardar o que você quer conversar."
          />
          <SessionItems />
        </>
      );
    else if (path === "/app/vinculos") content = <Account user={user} onChanged={load} onLogout={logout} initialPanel="relationships" />;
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
  return (
    <Shell user={user} onLogout={logout}>
      <div key={`${path}-${user.id}`}>
        {content || (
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
        )}
      </div>
    </Shell>
  );
}
