"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./Resource.module.css";
import type { ReactNode } from "react";
import { LockKeyhole } from "lucide-react";
import { Loading, type LoadingVariant } from "@/shared/ui/Loading";
import { ErrorState } from "@/shared/ui/ErrorState";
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
      <div className={withStyles(viewStyles, "error-state plan-unavailable")} role="status">
        <span className={withStyles(viewStyles, "error-state-icon")} aria-hidden="true"><LockKeyhole size={23} /></span>
        <div className={withStyles(viewStyles, "error-state-copy")}>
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
