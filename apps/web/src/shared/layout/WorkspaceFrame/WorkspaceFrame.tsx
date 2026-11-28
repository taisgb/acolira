import type { ReactNode } from "react";
import { withStyles } from "@/shared/lib/css-modules";
import styles from "./WorkspaceFrame.module.css";

/** Shared structure. Profiles supply navigation and headers through composition. */
export function WorkspaceFrame({ header, children }: { header: ReactNode; children: ReactNode }) {
  return <div className={withStyles(styles, "workspace")}>
    {header}
    <main id="conteudo" className="content" tabIndex={-1}>{children}</main>
    <footer className={withStyles(styles, "app-footer")}>Acolira <span>Um cuidado que continua.</span></footer>
  </div>;
}
