"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { Header } from "@/shared/ui/Header";
import { Records } from "@/features/patient/emotional-history/components/Records";

export function History() {
  return (
    <div className="patient-history-page">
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
      <section className="patient-history-list" aria-label="Registros emocionais">
        <Records history />
      </section>
    </div>
  );
}
