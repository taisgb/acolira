"use client";
import { withStyles } from "@/shared/lib/css-modules";
import styles from "./ErrorState.module.css";
import { CircleAlert, RotateCcw } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";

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
    <div className={withStyles(styles, "error-state")} role="alert">
      <span className={withStyles(styles, "error-state-icon")} aria-hidden="true"><CircleAlert size={23} /></span>
      <div className={withStyles(styles, "error-state-copy")}>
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
