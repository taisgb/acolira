"use client";

import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./PatientHome.module.css";
import type { ReactNode } from "react";
import Link from "next/link";
import { Activity, ArrowRight, Leaf, NotebookPen } from "lucide-react";
import type { User } from "@/lib/types";
import { PatientProfessionalIdentity } from "@/features/professional-space/components/PatientProfessionalIdentity";
import { PatientHomeGoals } from "@/features/goals/screens/CareGoals";
import { usePatientIdentity } from "@/features/professional-space/hooks/usePatientIdentity";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card";
import { Header } from "@/shared/ui/Header";


export function PatientHomeScreen({ user, recentRecords }: { user: User; recentRecords: ReactNode }) {
  const professionalSpace = usePatientIdentity();

  return (
    <div className={withStyles(viewStyles, "patient-home-page patient-premium-home")}>
      {professionalSpace.data && (
        <PatientProfessionalIdentity space={professionalSpace.data} logoUrl={`/api/backend${professionalSpace.logoPath}`} featured />
      )}

      <Header
        eyebrow="HOJE"
        title={`Olá, ${user.displayName.split(" ")[0]}.`}
        description="Como está sendo o seu dia? Reserve um instante para perceber."
      />

      <section className={withStyles(viewStyles, "patient-today-layout")} aria-label="Ações de hoje">
        <Card className={withStyles(viewStyles, "patient-checkin-card")}>
          <div className={withStyles(viewStyles, "patient-primary-icon")} aria-hidden="true"><Activity size={21} /></div>
          <div className={withStyles(viewStyles, "eyebrow")}>REGISTRO EMOCIONAL</div>
          <h2>Como você se sente agora?</h2>
          <p className={withStyles(viewStyles, "hint")}>Registre a emoção mais presente e, se quiser, detalhe como ela aparece para você.</p>
          <Button asChild>
            <Link href="/app/registro">Registrar emoção <ArrowRight /></Link>
          </Button>
        </Card>

        <nav className={withStyles(viewStyles, "patient-home-quick-list")} aria-label="Outros acessos de hoje">
          <Link href="/app/sessao" className={withStyles(viewStyles, "patient-home-quick-row")}>
            <span className={withStyles(viewStyles, "patient-quick-link-icon")} aria-hidden="true"><NotebookPen size={19} /></span>
            <span className={withStyles(viewStyles, "patient-home-quick-copy")}>
              <span className={withStyles(viewStyles, "eyebrow")}>PRÓXIMA SESSÃO</span>
              <strong>Algo que você não quer esquecer?</strong>
              <small>Guarde um assunto para conversar depois.</small>
            </span>
            <ArrowRight size={17} aria-hidden="true" />
          </Link>

          <Link href="/app/ferramentas" className={withStyles(viewStyles, "patient-home-quick-row")}>
            <span className={withStyles(viewStyles, "patient-quick-link-icon")} aria-hidden="true"><Leaf size={19} /></span>
            <span className={withStyles(viewStyles, "patient-home-quick-copy")}>
              <span className={withStyles(viewStyles, "eyebrow")}>CUIDADO ENTRE SESSÕES</span>
              <strong>Ferramentas</strong>
              <small>Práticas e atividades disponíveis para você.</small>
            </span>
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </nav>
      </section>

      <section className={withStyles(viewStyles, "patient-home-section patient-recent-section patient-recent-block")} aria-labelledby="patient-recent-title">
        <div className={withStyles(viewStyles, "patient-section-heading")}>
          <div>
            <div className={withStyles(viewStyles, "eyebrow")}>HISTÓRICO</div>
            <h2 id="patient-recent-title">Seus últimos registros</h2>
          </div>
          <Link href="/app/historico" className={withStyles(viewStyles, "text-link patient-section-link")}>
            Ver histórico <ArrowRight size={14} />
          </Link>
        </div>
        {recentRecords}
      </section>

      <PatientHomeGoals />
    </div>
  );
}
