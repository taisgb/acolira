import type { HTMLAttributes } from "react";
import styles from "./EntryLayout.module.css";

/** Shared access-flow structure; all authentication and token handling stays in features. */
export function EntryLayout({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={`${styles.layout} ${className}`.trim()} />;
}
