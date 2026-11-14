"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./Card.module.css";
import type { ReactNode } from "react";

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <section className={withStyles(viewStyles, "card " + className)}>{children}</section>;
}
