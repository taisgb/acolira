import type { HTMLAttributes } from "react";
import { EntryLayout } from "./EntryLayout";
import { withStyles } from "@/shared/lib/css-modules";
import styles from "./RecoveryFlow.module.css";

export function RecoveryFlow({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <EntryLayout {...props} className={withStyles(styles, "auth-layout auth-layout--general-login auth-layout--password-reset auth-layout--login " + className)} />;
}

export function RecoverySuccess({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={withStyles(styles, "auth-password-flow-success " + className)} />;
}

export function RecoveryUnavailable({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={withStyles(styles, "auth-password-flow-unavailable " + className)} />;
}
