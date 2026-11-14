import type { FormHTMLAttributes, HTMLAttributes } from "react";
import { withStyles } from "@/shared/lib/css-modules";
import styles from "./PlanForm.module.css";

export function PlanForm({ className = "", ...props }: FormHTMLAttributes<HTMLFormElement>) {
  return <form {...props} className={withStyles(styles, "plan-form " + className)} />;
}

export function PlanField({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={withStyles(styles, "plan-field " + className)} />;
}

export function PlanFormDates({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={withStyles(styles, "plan-form-dates " + className)} />;
}

export function PlanFormActions({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={withStyles(styles, "plan-form-actions " + className)} />;
}
