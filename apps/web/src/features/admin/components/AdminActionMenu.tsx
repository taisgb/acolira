"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./AdminActionMenu.module.css";
import { type ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";
export function AdminActionMenu({ label = "Ações", children }: { label?: string; children: ReactNode }) {
  return (
    <details className={withStyles(viewStyles, "admin-action-menu")}>
      <summary aria-label={label}>
        <span>{label}</span>
        <MoreHorizontal size={17} aria-hidden="true" />
      </summary>
      <div className={withStyles(viewStyles, "admin-action-menu-popover")}>{children}</div>
    </details>
  );
}
