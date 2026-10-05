"use client";
import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { Plus } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { User } from "@/lib/types";
import { Auth } from "./auth";
import { Shell } from "./shell";
import { PatientHome, EmotionalRecordPage, History, SessionItems, Relationships } from "./patient";
import {
  ProfessionalHome,
  Patients,
  Invitations,
  PatientDetail,
} from "./professional";
import { Account } from "./account";
import { Billing } from "./billing";
import { AdminHome, AdminList, Operations, Finance } from "./admin";
import { Library } from "./library";
import { PatientTools, ToolSessionView } from "./tools";
import { LinkAction } from "./link-action";
import { Invitation } from "./invitation";
import { Button } from "./ui/button";
import { Card, Empty, ErrorText, Header, Loading, Message } from "./common";
export function Workspace() {
  const path = usePathname(),
    router = useRouter();
  const [user, setUser] = useState<User | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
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
  const action = [
    "verify-email",
    "accept-invitation",
    "confirm-email-change",
    "reset-password",
  ].find((x) => path === "/" + x);
  if (loading) return <Loading />;
  if (action === "accept-invitation") return <Invitation user={user} onComplete={load} />;
  if (action)
    return (
      <LinkAction
        kind={action}
        authenticated={Boolean(user)}
        onChanged={load}
      />
    );
  if (!user) {
    if (error && path.startsWith("/app"))
      return (
        <main className="content narrow">
          <Message error>{error}</Message>
          <Button
            onClick={() => {
              void load();
            }}
            style={{ marginTop: 15 }}
          >
            Tentar novamente
          </Button>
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
    else if (path === "/app/vinculos") content = <Relationships />;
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
          <Card>
            <Patients />
          </Card>
        </>
      );
    else if (/^\/app\/pacientes\/[a-f0-9-]{36}$/.test(path))
      content = <PatientDetail id={path.split("/")[3]} />;
    else if (path === "/app/convites") content = <Invitations />;
    else if (path === "/app/assinatura") content = <Billing userId={user.id} />;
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
