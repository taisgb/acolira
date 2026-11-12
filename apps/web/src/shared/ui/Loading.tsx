"use client";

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
