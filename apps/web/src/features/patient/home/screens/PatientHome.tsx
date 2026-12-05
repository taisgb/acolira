"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, ListChecks, NotebookPen } from "lucide-react";
import type { RecordItem, User } from "@/lib/types";
import { useResource } from "@/shared/hooks/useResource";
import { PatientProfessionalIdentity } from "@/features/professional-space/components/PatientProfessionalIdentity";
import { PatientHomeGoals } from "@/features/goals/screens/CareGoals";
import { usePatientIdentity } from "@/features/professional-space/hooks/usePatientIdentity";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card";
import { Header } from "@/shared/ui/Header";


function greetingFor(hour: number) {
  if (hour < 5) return "Boa noite";
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

export function PatientHomeScreen({ user, recentRecords }: { user: User; recentRecords: ReactNode }) {
  const professionalSpace = usePatientIdentity();
  // A saudação depende do horário do aparelho; começa neutra para não divergir da renderização do servidor.
  const [greeting, setGreeting] = useState("Olá");
  const latest = useResource<RecordItem[]>("/emotional-records?limit=1&offset=0");
  const lastAt = latest.data?.[0]?.occurredAt;
  const firstTime = latest.data?.length === 0;
  const registeredToday = !!lastAt && new Date(lastAt).toDateString() === new Date().toDateString();
  const lastTime = lastAt ? new Date(lastAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
  useEffect(() => setGreeting(greetingFor(new Date().getHours())), []);

  return (
    <div className="patient-home-page patient-premium-home">
      {professionalSpace.data && (
        <PatientProfessionalIdentity space={professionalSpace.data} logoUrl={`/api/backend${professionalSpace.logoPath}`} featured />
      )}

      <Header
        title={`${greeting}, ${user.displayName.split(" ")[0]}`}
        description="Como está sendo o seu dia? Reserve um instante para perceber."
      />

      <section className="patient-today-layout" aria-label="Ações de hoje">
        <Card className="patient-checkin-card">
          <h2>Como você se sente agora?</h2>
          <p className="hint">
            {registeredToday
              ? `Seu último registro de hoje foi às ${lastTime}. Quer registrar outro momento?`
              : firstTime
                ? "Leva menos de um minuto: escolha a emoção mais presente e, se quiser, detalhe depois. Seus registros ficam guardados no seu histórico."
                : "Escolha a emoção mais presente. Se quiser, detalhe depois."}
          </p>
          <Button asChild>
            <Link href="/app/registro">{registeredToday ? "Registrar outra emoção" : firstTime ? "Fazer meu primeiro registro" : "Registrar emoção"}</Link>
          </Button>
        </Card>

        <nav className="patient-home-quick-list" aria-label="Outros acessos de hoje">
          <Link href="/app/sessao" className="patient-home-quick-row">
            <span className="patient-quick-link-icon" aria-hidden="true"><NotebookPen size={19} /></span>
            <span className="patient-home-quick-copy">
              <strong>Algo que você não quer esquecer?</strong>
              <small>Guarde um assunto para conversar depois.</small>
            </span>
            <ArrowRight size={17} aria-hidden="true" />
          </Link>

          <Link href="/app/ferramentas" className="patient-home-quick-row">
            <span className="patient-quick-link-icon" aria-hidden="true"><ListChecks size={19} /></span>
            <span className="patient-home-quick-copy">
              <strong>Ferramentas</strong>
              <small>Práticas e atividades disponíveis para você.</small>
            </span>
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </nav>
      </section>

      <section className="patient-home-section patient-recent-section patient-recent-block" aria-labelledby="patient-recent-title">
        <div className="patient-section-heading">
          <div>
            <h2 id="patient-recent-title">Seus últimos registros</h2>
          </div>
          <Link href="/app/historico" className="text-link patient-section-link">
            Ver histórico <ArrowRight size={14} />
          </Link>
        </div>
        {recentRecords}
      </section>

      <PatientHomeGoals />
    </div>
  );
}
