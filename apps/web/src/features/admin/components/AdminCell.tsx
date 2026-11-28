"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./AdminCell.module.css";
import { dateTime, money } from "@/shared/lib/utils";
import { Status } from "@/shared/ui/Status";
import { planLabels } from "@/features/admin/model/presentation";
import { planKindLabels } from "@/features/admin/model/presentation";
export function AdminCell({ field, value }: { field: string; value: unknown }) {
  if (value == null) return <>—</>;
  if (["status", "role"].includes(field)) return <Status value={String(value)} />;
  if (field === "plan_code") return <>{planLabels[String(value)] || String(value)}</>;
  if (field === "kind") return <>{planKindLabels[String(value)] || String(value)}</>;
  if (field === "amount") return <>{money(Number(value))}</>;
  if (/_at$|_end$/.test(field)) return <>{dateTime(String(value))}</>;
  if (/_id$/.test(field) || field === "actor_user_id") {
    return <code className={withStyles(viewStyles, "admin-id-value")}>{String(value)}</code>;
  }
  return <>{String(value)}</>;
}
