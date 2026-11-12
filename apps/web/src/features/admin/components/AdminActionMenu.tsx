"use client";
import { type ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";
export function AdminActionMenu({ label = "Ações", children }: { label?: string; children: ReactNode }) {
  return (
    <details className="admin-action-menu">
      <summary aria-label={label}>
        <span>{label}</span>
        <MoreHorizontal size={17} aria-hidden="true" />
      </summary>
      <div className="admin-action-menu-popover">{children}</div>
    </details>
  );
}
