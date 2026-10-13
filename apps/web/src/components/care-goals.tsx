"use client";
import { useState } from "react";
import type { CareGoal } from "@/lib/types";
import { api } from "@/lib/api";
import { Button } from "./ui/button";
import { Card, ErrorText, Message, Resource, useResource } from "./common";
const statuses = {
  PROPOSED: "Aguardando aceite",
  ACTIVE: "Em acompanhamento",
  DECLINED: "Recusada",
  WITHDRAWN: "Compartilhamento retirado",
  COMPLETED: "Concluída",
};
export function CareGoals({ patientId }: { patientId?: string }) {
  const data = useResource<CareGoal[]>(
      patientId ? `/psychologist/patients/${patientId}/goals` : "/care-goals",
    ),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function mutate(path: string, method: "POST" | "PATCH", body: unknown) {
    setError("");
    setBusy(true);
    try {
      await api(path, method, body);
      data.reload();
    } catch (e) {
      setError(ErrorText(e));
    } finally {
      setBusy(false);
    }
  }
  if (!patientId && !data.loading && !data.error && !data.data?.length)
    return null;
  return (
    <Card>
      <h2>Metas de acompanhamento</h2>
      <p className="hint">
        {patientId
          ? "Objetivos definidos em conjunto, com medidas próprias. O paciente precisa aceitar antes de compartilhar valores e pode retirar o compartilhamento a qualquer momento."
          : "Objetivos combinados com a profissional, com medidas próprias. Os valores registrados são compartilhados após seu aceite. Você pode retirar o compartilhamento a qualquer momento."}
      </p>
      {error ? <Message error>{error}</Message> : null}
      {patientId ? (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void mutate(`/psychologist/patients/${patientId}/goals`, "POST", {
              title: String(f.get("title")),
              measurement: String(f.get("measurement")),
              unit: String(f.get("unit")),
              baseline:
                f.get("baseline") === "" ? null : Number(f.get("baseline")),
              target: f.get("target") === "" ? null : Number(f.get("target")),
            });
          }}
        >
          <label>
            Objetivo
            <input name="title" maxLength={80} required minLength={2} />
          </label>
          <label>
            O que será observado?
            <input name="measurement" maxLength={160} required minLength={2} />
          </label>
          <div className="analytics-date-fields">
            <label>
              Unidade
              <input
                name="unit"
                maxLength={40}
                required
                placeholder="Ex.: minutos por dia"
              />
            </label>
            <label>
              Referência inicial (opcional)
              <input
                name="baseline"
                type="number"
                step="any"
                min={-1000000}
                max={1000000}
              />
            </label>
            <label>
              Meta combinada (opcional)
              <input
                name="target"
                type="number"
                step="any"
                min={-1000000}
                max={1000000}
              />
            </label>
          </div>
          <Button type="submit" disabled={busy}>
            Propor meta ao paciente
          </Button>
        </form>
      ) : null}
      <Resource {...data}>
        {data.data?.length ? (
          data.data.map((g) => (
            <section className="analysis-insight" key={g.id}>
              <h3>{g.title}</h3>
              <p>
                {g.measurement} · {g.unit}
              </p>
              <p className="hint">
                {statuses[g.status]} · Referência: {g.baseline ?? "—"} · Meta:{" "}
                {g.target ?? "—"}
              </p>
              {g.observations.length ? (
                <details open>
                  <summary>
                    Últimos {g.observations.length} valores registrados
                  </summary>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Data</th>
                          <th>Valor ({g.unit})</th>
                        </tr>
                      </thead>
                      <tbody>
                        {g.observations.map((o) => (
                          <tr key={o.id}>
                            <td>
                              {new Date(o.createdAt).toLocaleString("pt-BR")}
                            </td>
                            <td>{o.value}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              ) : null}
              {!patientId && g.status === "PROPOSED" ? (
                <div className="row">
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void mutate(`/care-goals/${g.id}`, "PATCH", {
                        status: "ACTIVE",
                        expectedVersion: g.version,
                      })
                    }
                  >
                    Aceitar e compartilhar valores
                  </Button>
                  <Button
                    disabled={busy}
                    variant="outline"
                    onClick={() =>
                      void mutate(`/care-goals/${g.id}`, "PATCH", {
                        status: "DECLINED",
                        expectedVersion: g.version,
                      })
                    }
                  >
                    Recusar
                  </Button>
                </div>
              ) : null}
              {!patientId &&
              (g.status === "ACTIVE" || g.status === "COMPLETED") ? (
                <>
                  {g.status === "ACTIVE" ? (
                    <form
                      className="row"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        void mutate(
                          `/care-goals/${g.id}/observations`,
                          "POST",
                          { value: Number(f.get("value")) },
                        );
                      }}
                    >
                      <label>
                        Valor observado
                        <input
                          name="value"
                          type="number"
                          step="any"
                          min={-1000000}
                          max={1000000}
                          required
                        />
                      </label>
                      <Button type="submit" disabled={busy}>
                        Registrar
                      </Button>
                    </form>
                  ) : null}
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void mutate(`/care-goals/${g.id}`, "PATCH", {
                        status: "WITHDRAWN",
                        expectedVersion: g.version,
                      })
                    }
                  >
                    Retirar compartilhamento
                  </Button>
                </>
              ) : null}
              {patientId && g.status === "ACTIVE" ? (
                <Button
                  disabled={busy}
                  variant="outline"
                  onClick={() =>
                    void mutate(`/care-goals/${g.id}`, "PATCH", {
                      status: "COMPLETED",
                      expectedVersion: g.version,
                    })
                  }
                >
                  Concluir meta
                </Button>
              ) : null}
            </section>
          ))
        ) : (
          <p>Nenhuma meta disponível.</p>
        )}
      </Resource>
    </Card>
  );
}
