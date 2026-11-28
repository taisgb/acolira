"use client";

import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./History.module.css";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { Header } from "@/shared/ui/Header";
import { Records } from "@/features/patient/emotional-history/components/Records";

export function History() {
  return (
    <div className={withStyles(viewStyles, "patient-history-page")}>
      <Header
        eyebrow="MINHA JORNADA"
        title="Meu histórico"
        description="Reveja seus registros em ordem cronológica e perceba o que esteve mais presente."
        action={
          <Button asChild>
            <Link href="/app/registro">
              <Plus />
              Novo registro
            </Link>
          </Button>
        }
      />
      <section className={withStyles(viewStyles, "patient-history-list")} aria-label="Registros emocionais">
        <Records history />
      </section>
    </div>
  );
}
