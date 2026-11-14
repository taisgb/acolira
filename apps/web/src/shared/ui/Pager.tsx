"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./Pager.module.css";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";

export function Pager({
  offset,
  count,
  onChange,
}: {
  offset: number;
  count: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className={withStyles(viewStyles, "pager")}>
      <span>Página {offset / 20 + 1}</span>
      <Button
        variant="outline"
        size="sm"
        disabled={offset === 0}
        onClick={() => onChange(offset - 20)}
      >
        <ArrowLeft />
        Anterior
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={count < 20}
        onClick={() => onChange(offset + 20)}
      >
        Próxima
        <ArrowRight />
      </Button>
    </div>
  );
}
