"use client";
import type { ReactNode } from "react";
import { Leaf } from "lucide-react";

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
