"use client";
import type { ReactNode } from "react";
import { LockKeyhole } from "lucide-react";
import { Loading, type LoadingVariant } from "../shared/ui/Loading";
import { ErrorState } from "../shared/ui/ErrorState";
import { Header } from "../shared/ui/Header";
import { Card } from "../shared/ui/Card";
import { Pager } from "../shared/ui/Pager";
import { Status } from "../shared/ui/Status";

export { Message } from "../shared/ui/Message";
export { Empty } from "../shared/ui/Empty";
export { Loading, ErrorState, Header, Card, Pager, Status };
export type { LoadingVariant };
export { ErrorText } from "../shared/lib/error-text";
export { useResource } from "../shared/hooks/useResource";
export { useConfirmDialog } from "../shared/hooks/useConfirmDialog";
export type { ConfirmDialogOptions } from "../shared/hooks/useConfirmDialog";
export { useInputDialog } from "../shared/hooks/useInputDialog";
export type { InputDialogOptions } from "../shared/hooks/useInputDialog";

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
