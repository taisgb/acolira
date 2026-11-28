"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./Loading.module.css";


export type LoadingVariant = "content" | "list" | "stats" | "form";
export function Loading({ variant = "content" }: { variant?: LoadingVariant }) {
  return (
    <div
      className={withStyles(viewStyles, `skeleton-block skeleton-${variant}`)}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Carregando conteúdo"
    >
      <span className={withStyles(viewStyles, "sr-only")}>Carregando conteúdo…</span>
      {variant === "stats" ? (
        <div className={withStyles(viewStyles, "skeleton-stats")} aria-hidden="true">
          {Array.from({ length: 4 }).map((_, index) => (
            <span className={withStyles(viewStyles, "skeleton-card")} key={index}>
              <i />
              <b />
              <small />
            </span>
          ))}
        </div>
      ) : variant === "list" ? (
        <div className={withStyles(viewStyles, "skeleton-list")} aria-hidden="true">
          {Array.from({ length: 4 }).map((_, index) => (
            <span className={withStyles(viewStyles, "skeleton-list-row")} key={index}>
              <i />
              <span><b /><small /></span>
              <em />
            </span>
          ))}
        </div>
      ) : variant === "form" ? (
        <div className={withStyles(viewStyles, "skeleton-form")} aria-hidden="true">
          {Array.from({ length: 3 }).map((_, index) => (
            <span className={withStyles(viewStyles, "skeleton-form-row")} key={index}>
              <b />
              <i />
            </span>
          ))}
          <span className={withStyles(viewStyles, "skeleton-form-action")} />
        </div>
      ) : (
        <div className={withStyles(viewStyles, "skeleton-content")} aria-hidden="true">
          <span className={withStyles(viewStyles, "skeleton-content-title")} />
          <span className={withStyles(viewStyles, "skeleton-content-line")} />
          <span className={withStyles(viewStyles, "skeleton-content-line is-short")} />
          <span className={withStyles(viewStyles, "skeleton-content-surface")} />
        </div>
      )}
    </div>
  );
}
