"use client";

import { Hourglass } from "lucide-react";
import type { FeedbackRetentionSimulation } from "@/lib/types";
import { Card } from "@/shared/ui/Card";
import { Resource } from "@/shared/feedback/Resource";
import { useResource } from "@/shared/hooks/useResource";
import { RETENTION_SIMULATION_NOTICE, hasRetentionSummary, retentionMetrics } from "../retention";

// Only the aggregate summary is needed here (limit=1); the endpoint never returns text or author ids.
export function RetentionSimulation() {
  const data = useResource<FeedbackRetentionSimulation>("/admin/feedback/retention-simulation?limit=1");
  return (
    <Card className="admin-feedback-filters">
      <div className="admin-feedback-filter-heading">
        <div>
          <h2>Retenção (simulação)</h2>
          <p>{RETENTION_SIMULATION_NOTICE}</p>
        </div>
        <Hourglass aria-hidden="true" />
      </div>
      <Resource {...data} loadingVariant="list" errorTitle="Não foi possível carregar a simulação">
        {data.data && !hasRetentionSummary(data.data) && <p className="hint" role="alert">Não foi possível interpretar a simulação de retenção.</p>}
        {data.data && hasRetentionSummary(data.data) && (
          <div className="stats" aria-label="Resumo da simulação de retenção">
            {retentionMetrics(data.data.summary).map((metric) => (
              <div className="stat" key={metric.key}>
                <span className="stat-label">{metric.label}</span>
                <strong>{metric.value}</strong>
                <small>{metric.hint}</small>
              </div>
            ))}
          </div>
        )}
      </Resource>
    </Card>
  );
}
