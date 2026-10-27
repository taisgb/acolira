"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CircleAlert,
  Leaf,
  LockKeyhole,
  RotateCcw,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { Button } from "./ui/button";
export function ErrorText(e: unknown) {
  if (e instanceof ApiError) return e.message;
  return "Não foi possível concluir esta ação. Tente novamente.";
}
export function useResource<T>(path: string | null) {
  const [state, setState] = useState<{
    path: string | null;
    data: T | null;
    error: string;
    errorCode?: string;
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
            error: ErrorText(e),
            errorCode: e instanceof ApiError ? e.code : undefined,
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
      aria-live={error ? "assertive" : "polite"}
    >
      {children}
    </div>
  );
}
export type LoadingVariant = "content" | "list" | "stats" | "form";
export function Loading({ variant = "content" }: { variant?: LoadingVariant }) {
  return (
    <div
      className={`skeleton-block skeleton-${variant}`}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Carregando conteúdo"
    >
      <span className="sr-only">Carregando conteúdo…</span>
      {variant === "stats" ? (
        <div className="skeleton-stats" aria-hidden="true">
          {Array.from({ length: 4 }).map((_, index) => (
            <span className="skeleton-card" key={index}>
              <i />
              <b />
              <small />
            </span>
          ))}
        </div>
      ) : variant === "list" ? (
        <div className="skeleton-list" aria-hidden="true">
          {Array.from({ length: 4 }).map((_, index) => (
            <span className="skeleton-list-row" key={index}>
              <i />
              <span><b /><small /></span>
              <em />
            </span>
          ))}
        </div>
      ) : variant === "form" ? (
        <div className="skeleton-form" aria-hidden="true">
          {Array.from({ length: 3 }).map((_, index) => (
            <span className="skeleton-form-row" key={index}>
              <b />
              <i />
            </span>
          ))}
          <span className="skeleton-form-action" />
        </div>
      ) : (
        <div className="skeleton-content" aria-hidden="true">
          <span className="skeleton-content-title" />
          <span className="skeleton-content-line" />
          <span className="skeleton-content-line is-short" />
          <span className="skeleton-content-surface" />
        </div>
      )}
    </div>
  );
}
export function Empty({
  title,
  children,
  action,
  compact = false,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={`empty ${compact ? "is-compact" : ""}`}>
      <span className="empty-icon" aria-hidden="true">
        <Leaf size={compact ? 21 : 25} />
      </span>
      <div className="empty-copy">
        <h3>{title}</h3>
        <p>{children}</p>
      </div>
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}
export function ErrorState({
  title = "Não foi possível carregar os dados",
  description = "Houve um problema ao carregar este conteúdo. Tente novamente.",
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="error-state" role="alert">
      <span className="error-state-icon" aria-hidden="true"><CircleAlert size={23} /></span>
      <div className="error-state-copy">
        <h3>{title}</h3>
        <p>{description}</p>
      </div>
      {onRetry && (
        <Button variant="outline" onClick={onRetry}>
          <RotateCcw />
          Tentar novamente
        </Button>
      )}
    </div>
  );
}
export function Resource({
  loading,
  error,
  reload,
  children,
  loadingVariant = "content",
  errorTitle,
  errorCode,
}: {
  loading: boolean;
  error: string;
  reload: () => void;
  children: ReactNode;
  loadingVariant?: LoadingVariant;
  errorTitle?: string;
  errorCode?: string;
}) {
  if (loading) return <Loading variant={loadingVariant} />;
  if (error && errorCode && ["FEATURE_NOT_AVAILABLE", "RESOURCE_NOT_FOUND", "ACCESS_DENIED"].includes(errorCode))
    return (
      <div className="error-state plan-unavailable" role="status">
        <span className="error-state-icon" aria-hidden="true"><LockKeyhole size={23} /></span>
        <div className="error-state-copy">
          <h3>{errorCode === "FEATURE_NOT_AVAILABLE" ? "Este recurso não está disponível no plano atual." : "Este conteúdo não está disponível para sua conta."}</h3>
          {errorCode === "FEATURE_NOT_AVAILABLE" && <p>Consulte os recursos incluídos no seu plano e as opções disponíveis em Assinatura.</p>}
        </div>
      </div>
    );
  if (error)
    return (
      <ErrorState
        title={errorTitle}
        description={error}
        onRetry={reload}
      />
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
  description?: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div className="page-header-copy">
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action && <div className="page-header-actions">{action}</div>}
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
    NEW: "Novo",
    REVIEWING: "Em análise",
    PLANNED: "Planejado",
    RESOLVED: "Resolvido",
    REJECTED: "Não será implementado",
  };
  return (
    <span
      className={
        "badge " +
        (["ACTIVE", "OK", "ACCEPTED", "TRIALING", "BETA", "RESOLVED"].includes(value)
          ? "positive"
          : "")
      }
    >
      {labels[value] || value}
    </span>
  );
}
export type ConfirmDialogOptions = {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
};
export function useConfirmDialog() {
  const [options, setOptions] = useState<ConfirmDialogOptions | null>(null);
  const resolver = useRef<((value: boolean) => void) | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLElement | null>(null);
  const confirm = useCallback((next: ConfirmDialogOptions) => {
    return new Promise<boolean>((resolve) => {
      resolver.current?.(false);
      resolver.current = resolve;
      previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setOptions(next);
    });
  }, []);
  const close = useCallback((value: boolean) => {
    resolver.current?.(value);
    resolver.current = null;
    setOptions(null);
    requestAnimationFrame(() => previousFocus.current?.focus());
  }, []);
  useEffect(() => {
    if (!options) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [options]);
  useEffect(() => () => {
    resolver.current?.(false);
    resolver.current = null;
  }, []);
  useEffect(() => {
    if (!options) return;
    dialogRef.current?.querySelector<HTMLButtonElement>(".confirm-dialog-actions button")?.focus();
  }, [options]);
  const dialog = options ? (
    <div className="dialog-backdrop" role="presentation" onKeyDown={(event) => {
      if (event.key === "Escape") { event.preventDefault(); close(false); return; }
      if (event.key !== "Tab") return;
      const focusable = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') ?? []).filter((item) => !item.hasAttribute("disabled"));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }}>
      <button
        type="button"
        aria-hidden="true"
        tabIndex={-1}
        aria-label="Fechar diálogo"
        onClick={() => close(false)}
        style={{ position: "absolute", inset: 0, zIndex: 0, border: 0, padding: 0, background: "transparent", cursor: "default" }}
      />
      <section
        ref={dialogRef}
        style={{ position: "relative", zIndex: 1 }}
        className="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-description"
      >
        <div className={`confirm-dialog-heading ${options.destructive ? "is-destructive" : ""}`}>
          <span className="confirm-dialog-icon" aria-hidden="true">
            {options.destructive ? <AlertTriangle size={20} /> : <CircleAlert size={20} />}
          </span>
          <div>
            <h2 id="confirm-dialog-title">{options.title}</h2>
            <p id="confirm-dialog-description">{options.description}</p>
          </div>
        </div>
        <div className="confirm-dialog-actions">
          <Button type="button" variant="outline" onClick={() => close(false)}>
            {options.cancelLabel || "Cancelar"}
          </Button>
          <Button
            type="button"
            className={options.destructive ? "button-destructive" : ""}
            onClick={() => close(true)}
          >
            {options.confirmLabel || "Confirmar"}
          </Button>
        </div>
      </section>
    </div>
  ) : null;
  return { confirm, dialog };
}
export type InputDialogOptions = {
  title: string;
  description?: string;
  label: string;
  confirmLabel?: string;
  type?: "text" | "date";
  defaultValue?: string;
};
export function useInputDialog() {
  const [state, setState] = useState<{ options: InputDialogOptions; value: string } | null>(null);
  const resolver = useRef<((value: string | null) => void) | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const prompt = useCallback((options: InputDialogOptions) => {
    return new Promise<string | null>((resolve) => {
      resolver.current?.(null);
      resolver.current = resolve;
      previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setState({ options, value: options.defaultValue || "" });
    });
  }, []);
  const close = useCallback((value: string | null) => {
    resolver.current?.(value);
    resolver.current = null;
    setState(null);
    requestAnimationFrame(() => previousFocus.current?.focus());
  }, []);
  useEffect(() => {
    if (!state) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [state]);
  useEffect(() => () => {
    resolver.current?.(null);
    resolver.current = null;
  }, []);
  const activeInputOptions = state?.options;
  useEffect(() => {
    if (activeInputOptions) inputRef.current?.focus();
  }, [activeInputOptions]);
  const dialog = state ? (
    <div className="dialog-backdrop" role="presentation" onKeyDown={(event) => {
      if (event.key === "Escape") { event.preventDefault(); close(null); return; }
      if (event.key !== "Tab") return;
      const focusable = Array.from(formRef.current?.querySelectorAll<HTMLElement>('button, input, select, textarea, [tabindex]:not([tabindex="-1"])') ?? []).filter((item) => !item.hasAttribute("disabled"));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }}>
      <button
        type="button"
        aria-hidden="true"
        tabIndex={-1}
        aria-label="Fechar diálogo"
        onClick={() => close(null)}
        style={{ position: "absolute", inset: 0, zIndex: 0, border: 0, padding: 0, background: "transparent", cursor: "default" }}
      />
      <form
        ref={formRef}
        style={{ position: "relative", zIndex: 1 }}
        className="confirm-dialog input-dialog"
        role="dialog"
        tabIndex={-1}
        aria-modal="true"
        aria-labelledby="input-dialog-title"
        aria-describedby={state.options.description ? "input-dialog-description" : undefined}
        onSubmit={(event) => {
          event.preventDefault();
          if (state.value.trim()) close(state.value.trim());
        }}
      >
        <h2 id="input-dialog-title">{state.options.title}</h2>
        {state.options.description && <p id="input-dialog-description">{state.options.description}</p>}
        <label>
          {state.options.label}
          <input
            ref={inputRef}
            type={state.options.type || "text"}
            value={state.value}
            required
            onChange={(event) => setState((current) => current ? { ...current, value: event.target.value } : current)}
          />
        </label>
        <div className="confirm-dialog-actions">
          <Button type="button" variant="outline" onClick={() => close(null)}>Cancelar</Button>
          <Button type="submit">{state.options.confirmLabel || "Confirmar"}</Button>
        </div>
      </form>
    </div>
  ) : null;
  return { prompt, dialog };
}
