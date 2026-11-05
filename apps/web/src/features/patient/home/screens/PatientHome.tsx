"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Activity, ArrowRight, Leaf, NotebookPen } from "lucide-react";
import type { User, PatientProfessionalSpace } from "@/lib/types";
import { PatientProfessionalIdentity } from "@/features/professional-space/components/PatientProfessionalIdentity";
import { PatientHomeGoals } from "@/features/goals/screens/CareGoals";
import { patientProfessionalSpaceContext } from "@/features/professional-space/model/professional-space";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card";
import { Header } from "@/shared/ui/Header";
import { useResource } from "@/shared/hooks/useResource";

export function PatientHomeScreen({ user, recentRecords }: { user: User; recentRecords: ReactNode }) {
  const professionalSpaceContext = patientProfessionalSpaceContext(
    typeof window === "undefined" ? null : window.location.hostname,
    process.env.NEXT_PUBLIC_SPACE_DOMAIN || "acolira.com.br",
  );
  const professionalSpace = useResource<PatientProfessionalSpace | null>(professionalSpaceContext.dataPath);

  return (
    <div className="patient-home-page patient-premium-home">
      {professionalSpace.data && (
        <PatientProfessionalIdentity space={professionalSpace.data} logoUrl={`/api/backend${professionalSpaceContext.logoPath}`} featured />
      )}

      <Header
        eyebrow="HOJE"
        title={`Olá, ${user.displayName.split(" ")[0]}.`}
        description="Como está sendo o seu dia? Reserve um instante para perceber."
      />

      <section className="patient-today-layout" aria-label="Ações de hoje">
        <Card className="patient-checkin-card">
          <div className="patient-primary-icon" aria-hidden="true"><Activity size={21} /></div>
          <div className="eyebrow">REGISTRO EMOCIONAL</div>
          <h2>Como você se sente agora?</h2>
          <p className="hint">Registre a emoção mais presente e, se quiser, detalhe como ela aparece para você.</p>
          <Button asChild>
            <Link href="/app/registro">Registrar emoção <ArrowRight /></Link>
          </Button>
        </Card>

        <nav className="patient-home-quick-list" aria-label="Outros acessos de hoje">
          <Link href="/app/sessao" className="patient-home-quick-row">
            <span className="patient-quick-link-icon" aria-hidden="true"><NotebookPen size={19} /></span>
            <span className="patient-home-quick-copy">
              <span className="eyebrow">PRÓXIMA SESSÃO</span>
              <strong>Algo que você não quer esquecer?</strong>
              <small>Guarde um assunto para conversar depois.</small>
            </span>
            <ArrowRight size={17} aria-hidden="true" />
          </Link>

          <Link href="/app/ferramentas" className="patient-home-quick-row">
            <span className="patient-quick-link-icon" aria-hidden="true"><Leaf size={19} /></span>
            <span className="patient-home-quick-copy">
              <span className="eyebrow">CUIDADO ENTRE SESSÕES</span>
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
            <div className="eyebrow">HISTÓRICO</div>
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
