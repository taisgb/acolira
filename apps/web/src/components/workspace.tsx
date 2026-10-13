"use client";
import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { Plus } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { PatientProfessionalSpace, PublicProfessionalSpace, User } from "@/lib/types";
import { professionalSlugFromHostname } from "@/lib/professional-space";
import { Auth } from "./auth";
import { Shell } from "./shell";
import { PatientHome, EmotionalRecordPage, History, SessionItems } from "./patient";
import {
  ProfessionalHome,
  Patients,
  Invitations,
  PatientDetail,
} from "./professional";
import { Account } from "./account";
import { Billing } from "./billing";
import { ProfessionalSpaceSettings } from "./professional-space";
import { AdminHome, AdminList, Operations, Finance } from "./admin";
import { AdminFeedback } from "./admin-feedback";
import { Library } from "./library";
import { PatientTools, ToolSessionView } from "./tools";
import { LinkAction } from "./link-action";
import { Invitation } from "./invitation";
import { Button } from "./ui/button";
import { Card, Empty, ErrorState, ErrorText, Header, Loading } from "./common";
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
    else if (path === "/app/ferramentas") content = <PatientTools />;
    else if (/^\/app\/ferramentas\/sessoes\/[a-f0-9-]{36}$/.test(path))
      content = <ToolSessionView id={path.split("/")[4]} />;
  } else if (user.role === "PSYCHOLOGIST") {
    if (home) content = <ProfessionalHome user={user} />;
    else if (path === "/app/pacientes")
      content = (
        <>
          <Header
            eyebrow="ACOMPANHAMENTO"
            title="Seus pacientes"
            description="Cada pessoa, uma história. Acompanhe os vínculos ativos."
            action={
              <Button asChild>
                <Link href="/app/convites">
                  <Plus />
                  Convidar paciente
                </Link>
              </Button>
            }
          />
          <section className="professional-patient-list-surface" aria-label="Lista de pacientes">
            <Patients />
          </section>
        </>
      );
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
