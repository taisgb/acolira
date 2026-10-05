"use client";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Leaf,
  LoaderCircle,
  RotateCcw,
} from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "./ui/button";
export function useResource<T>(path: string | null) {
  const [state, setState] = useState<{
    path: string | null;
    data: T | null;
    error: string;
    loading: boolean;
  }>({ path, data: null, error: "", loading: true });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    if (!path) return;
    api<T>(path)
      .then((data) => {
        if (active) setState({ path, data, error: "", loading: false });
      })
      .catch((e) => {
        if (active)
          setState({
            path,
            data: null,
            error:
              e instanceof Error ? e.message : "Não foi possível carregar.",
            loading: false,
          });
      });
    return () => {
      active = false;
    };
  }, [path, revision]);
  const reload = useCallback(() => {
    setState({ path, data: null, error: "", loading: true });
    setRevision((x) => x + 1);
  }, [path]);
  // Never render a previous resource while a different identity/resource loads.
  const visible = path === null
    ? { data: null, error: "", loading: false }
    : state.path === path ? state : { data: null, error: "", loading: true };
  return { ...visible, reload, replace: (data: T) => setState({ path, data, error: "", loading: false }) };
}
export function Message({
  children,
  error = false,
}: {
  children: ReactNode;
  error?: boolean;
}) {
  return (
    <div
      className={error ? "notice error" : "notice"}
      role={error ? "alert" : "status"}
    >
      {children}
    </div>
  );
}
export function Loading() {
  return (
    <div className="loading" role="status">
      <LoaderCircle className="animate-spin" size={20} /> Carregando seu espaço…
    </div>
  );
}
export function Empty({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Leaf size={27} />
      </span>
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}
export function Resource({
  loading,
  error,
  reload,
  children,
}: {
  loading: boolean;
  error: string;
  reload: () => void;
  children: ReactNode;
}) {
  if (loading) return <Loading />;
  if (error)
    return (
      <div className="stack">
        <Message error>{error}</Message>
        <Button variant="outline" onClick={reload}>
          <RotateCcw />
          Tentar novamente
        </Button>
      </div>
    );
  return children;
}
export function Header({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action}
    </header>
  );
}
export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <section className={"card " + className}>{children}</section>;
}
export function Pager({
  offset,
  count,
  onChange,
}: {
  offset: number;
  count: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="pager">
      <span>Página {offset / 20 + 1}</span>
      <Button
        variant="outline"
        size="sm"
        disabled={offset === 0}
        onClick={() => onChange(offset - 20)}
      >
        <ArrowLeft />
        Anterior
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={count < 20}
        onClick={() => onChange(offset + 20)}
      >
        Próxima
        <ArrowRight />
      </Button>
    </div>
  );
}
export function Status({ value }: { value: string }) {
  const labels: Record<string, string> = {
    ACTIVE: "Ativo",
    PENDING: "Pendente",
    ACCEPTED: "Aceito",
    EXPIRED: "Expirado",
    CANCELED: "Cancelado",
    ENDED: "Encerrado",
    REVOKED: "Revogado",
    TRIALING: "Período de teste",
    GUEST: "Convidado",
    BETA: "Beta",
    PAST_DUE: "Pagamento pendente",
    BLOCKED: "Bloqueado",
    OK: "Em funcionamento",
    IDLE: "Aguardando tarefas",
    DISABLED: "Desativado",
    STOPPED: "Parado",
    OFFLINE: "Sem sinal",
    STALLED: "Sem progresso",
    DEGRADED: "Atenção",
    RUNNING: "Em execução",
    STARTING: "Iniciando",
    IN_PROGRESS: "Em andamento",
    COMPLETED: "Concluída",
    ABANDONED: "Encerrada",
    CANCELLED: "Cancelada",
    ARCHIVED: "Arquivado",
    SUSPENDED: "Suspenso",
    PATIENT: "Paciente",
    PSYCHOLOGIST: "Profissional",
    ADMIN: "Administração",
  };
  return (
    <span
      className={
        "badge " +
        (["ACTIVE", "OK", "ACCEPTED", "TRIALING", "BETA"].includes(value)
          ? "positive"
          : "")
      }
    >
      {labels[value] || value}
    </span>
  );
}
export function ErrorText(e: unknown) {
  return e instanceof Error
    ? e.message
    : "Não foi possível concluir esta ação.";
}
