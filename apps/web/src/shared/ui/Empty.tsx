"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./Empty.module.css";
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
    <div className={withStyles(viewStyles, `empty ${compact ? "is-compact" : ""}`)}>
      <span className={withStyles(viewStyles, "empty-icon")} aria-hidden="true">
        <Leaf size={compact ? 21 : 25} />
      </span>
      <div className={withStyles(viewStyles, "empty-copy")}>
        <h3>{title}</h3>
        <p>{children}</p>
      </div>
      {action && <div className={withStyles(viewStyles, "empty-action")}>{action}</div>}
    </div>
  );
}
