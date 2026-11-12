"use client";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { dateTime } from "@/shared/lib/utils";
import type { PatientToolHistorySession } from "@/features/therapeutic-tools/model/patient-tool-history";

export function SessionHistory({ sessions, label }: { sessions: PatientToolHistorySession[]; label: string }) {
  if (!sessions.length) return null;
  return (
    <details className="patient-tools-session-history">
      <summary>{label} ({sessions.length})</summary>
      <ul className="patient-tools-session-history-list">
        {sessions.map((session) => (
          <li key={session.id}>
            <Link href={`/app/ferramentas/sessoes/${session.id}`}>
              <span>{dateTime(session.completedAt ?? session.startedAt)}{session.assignmentId ? " · Indicada" : " · Autoguiada"}</span>
              <span>{session.hasSavedContent ? "Consultar respostas" : "Ver execução"} <ArrowRight size={14} aria-hidden="true" /></span>
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
