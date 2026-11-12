"use client";

import type { CareGoal } from "@/lib/types";
import { frequencyTarget, goalWeeks } from "@/features/goals/model/goal-weekly-trends";
import styles from "@/features/goals/components/goal-evolution.module.css";

/** Quatro semanas de registros descritivos. Proporções são somente dias registrados/meta combinada. */
export function GoalEvolution({ goal }: { goal: CareGoal }) {
  const target = frequencyTarget(goal);
  if (target == null || target < 1 || goal.status === "PROPOSED") return null;
  const weeks = goalWeeks(goal);
  const hasRecords = weeks.some(week => week.records > 0);
  return <section className={styles.panel} aria-label={`Evolução semanal de ${goal.title}`}>
    <div className={styles.head}>
      <div><h3>Evolução por semana</h3><p>Registros das últimas quatro semanas</p></div>
      <span className={styles.target}>Meta: {target} {target === 1 ? "dia" : "dias"}/semana</span>
    </div>
    <div className={styles.weeks}>
      {weeks.map((week, index) => {
        const ratio = Math.min(100, Math.round(100 * week.done / target));
        return <div className={styles.week} key={week.from} aria-label={`${week.label}: ${week.records ? `${week.done} dias registrados como realizados, ${week.partial} parciais, ${week.notDone} não realizados, ${week.noOpportunity} sem oportunidade` : "sem registros"}`}>
          <span className={styles.label}>{index === 3 ? "Semana atual" : week.label}</span>
          <div className={styles.track} role="img" aria-label={`${week.done} de ${target} dias registrados como realizados`}>
            <span className={styles.fill} style={{ width: `${ratio}%` }} />
          </div>
          <strong className={styles.count}>{week.records ? `${week.done} de ${target} dias` : "Sem registros"}</strong>
          {week.records > 0 && <span className={styles.meta}>{week.partial ? `${week.partial} parcial${week.partial === 1 ? "" : "is"} · ` : ""}{week.records} registro{week.records === 1 ? "" : "s"}</span>}
        </div>;
      })}
    </div>
    <p className={styles.footnote}>{hasRecords ? "São dias informados como realizados, não uma medida de melhora clínica." : "Ainda não há check-ins nessas semanas."} Dias sem registro permanecem neutros.</p>
  </section>;
}
