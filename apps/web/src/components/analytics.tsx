"use client";
import { useState } from "react";
import type { Analytics, AnalyticsDaily, Emotion } from "@/lib/types";
import { download } from "@/lib/api";
import { Button } from "./ui/button";
import {
  Card,
  Empty,
  ErrorText,
  Message,
  Resource,
  useResource,
} from "./common";
import { CareGoals } from "./care-goals";
import { contextLabels } from "./context-categories";
const tabs = [
  "Visão geral",
  "Evolução",
  "Padrões",
  "Contextos e relações",
  "Preparar sessão",
] as const;
const n = (v: number | null | undefined, d = 1) =>
  v == null ? "—" : v.toLocaleString("pt-BR", { maximumFractionDigits: d });
const day = (s: string) => s.slice(0, 10).split("-").reverse().join("/");
const signed = (v: number | null | undefined) =>
  v == null ? "—" : `${v > 0 ? "+" : ""}${n(v, 2)}`;
function preset(days: number) {
  const end = new Date();
  end.setUTCHours(0, 0, 0, 0);
  return {
    from: new Date(end.getTime() - days * 86400000).toISOString().slice(0, 10),
    to: end.toISOString().slice(0, 10),
  };
}
export function EmotionTimeline({
  days,
  title,
}: {
  days: AnalyticsDaily[];
  title: string;
}) {
  const x = (i: number) => 48 + (i * 640) / Math.max(1, days.length - 1),
    y = (v: number) => 182 - (v - 1) * 38;
  return (
    <div className="analysis-chart">
      <h3>{title}</h3>
      <svg
        viewBox="0 0 720 232"
        role="img"
        aria-label={`${title}. Intensidade de 1 a 5. Dias sem registro interrompem a linha. Consulte os valores na tabela.`}
      >
        {[1, 2, 3, 4, 5].map((v) => (
          <g key={v}>
            <line
              x1="48"
              x2="688"
              y1={y(v)}
              y2={y(v)}
              stroke="currentColor"
              opacity="0.12"
            />
            <text x="24" y={y(v) + 4} fill="currentColor" fontSize="12">
              {v}
            </text>
          </g>
        ))}
        {days.map((d, i) => {
          const prev = days[i - 1];
          return d.meanIntensity == null ? null : (
            <g key={d.date}>
              {prev?.meanIntensity != null ? (
                <line
                  x1={x(i - 1)}
                  y1={y(prev.meanIntensity)}
                  x2={x(i)}
                  y2={y(d.meanIntensity)}
                  stroke="currentColor"
                  strokeWidth="2"
                />
              ) : null}
              <circle
                cx={x(i)}
                cy={y(d.meanIntensity)}
                r="3"
                fill="currentColor"
              >
                <title>
                  {day(d.date)}: {n(d.meanIntensity)} · {d.recordCount}{" "}
                  registros
                </title>
              </circle>
            </g>
          );
        })}
        <text x="48" y="218" fill="currentColor" fontSize="12">
          {days[0] ? day(days[0].date) : ""}
        </text>
        <text
          x="688"
          y="218"
          fill="currentColor"
          fontSize="12"
          textAnchor="end"
        >
          {days.at(-1) ? day(days.at(-1)!.date) : ""}
        </text>
      </svg>
      <p className="hint">
        Médias diárias ponderadas pelo número de registros · UTC · lacunas
        preservadas.
      </p>
      <details>
        <summary>Consultar valores do gráfico</summary>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Dia</th>
                <th>Registros</th>
                <th>Intensidade média</th>
                <th>Cobertura</th>
              </tr>
            </thead>
            <tbody>
              {days.map((d) => (
                <tr key={d.date}>
                  <td>{day(d.date)}</td>
                  <td>{d.recordCount}</td>
                  <td>{n(d.meanIntensity)}</td>
                  <td>
                    {d.coverage === "AVAILABLE"
                      ? "Completo"
                      : d.coverage === "IN_PROGRESS"
                        ? "Em andamento"
                        : d.coverage === "PARTIAL_HISTORY"
                          ? "Parcial"
                          : "Fora do histórico autorizado"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
export function PatientAnalytics({ id }: { id: string }) {
  const [range, setRange] = useState(() => preset(30)),
    [draft, setDraft] = useState(range),
    [advanced, setAdvanced] = useState(false),
    [error, setError] = useState(""),
    [exporting, setExporting] = useState(false),
    [emotionId, setEmotionId] = useState("");
  const ent = useResource<Record<string, boolean | number>>(
      "/subscriptions/me/entitlements",
    ),
    emotions = useResource<Emotion[]>("/emotions");
  const query = new URLSearchParams({
    ...range,
    ...(emotionId ? { emotionId } : {}),
  }).toString();
  async function pdf(mode = "FULL") {
    setExporting(true);
    setError("");
    try {
      await download(
        `/psychologist/patients/${id}/reports.pdf?${query}&mode=${mode}`,
        "acolira-acompanhamento.pdf",
      );
    } catch (e) {
      setError(ErrorText(e));
    } finally {
      setExporting(false);
    }
  }
  return (
    <div className="stack">
      <Card>
        <div className="row analysis-presets">
          {[7, 30, 90].map((d) => (
            <Button
              key={d}
              type="button"
              variant="outline"
              onClick={() => {
                const r = preset(d);
                setRange(r);
                setDraft(r);
              }}
            >
              {d} dias
            </Button>
          ))}
        </div>
        <form
          className="analytics-toolbar"
          onSubmit={(e) => {
            e.preventDefault();
            setRange(draft);
          }}
        >
          <div className="analytics-date-fields">
            <label>
              Data inicial
              <input
                type="date"
                value={draft.from}
                onChange={(e) => setDraft({ ...draft, from: e.target.value })}
                required
              />
            </label>
            <label>
              Data final (exclusiva)
              <input
                type="date"
                value={draft.to}
                onChange={(e) => setDraft({ ...draft, to: e.target.value })}
                required
              />
            </label>
            <label>
              Emoção
              <select
                value={emotionId}
                onChange={(e) => setEmotionId(e.target.value)}
              >
                <option value="">Todas as emoções</option>
                {emotions.data?.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="analytics-actions">
            <Button type="submit">Aplicar período</Button>
            {ent.data?.ADVANCED_ANALYTICS === true ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => setAdvanced(!advanced)}
              >
                {advanced ? "Indicadores básicos" : "Análises avançadas"}
              </Button>
            ) : null}
            {ent.data?.PDF_REPORTS === true ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => void pdf()}
                disabled={exporting}
              >
                {exporting ? "Gerando PDF…" : "Exportar PDF"}
              </Button>
            ) : null}
            {ent.data?.ADVANCED_REPORTS === true && ent.data?.PDF_REPORTS === true && ent.data?.ADVANCED_ANALYTICS === true ? (
              <Button
                type="button"
                variant="outline"
                disabled={exporting}
                onClick={() => void pdf("SESSION")}
              >
                PDF para sessão
              </Button>
            ) : null}
          </div>
        </form>
        <p className="hint">
          Até 90 dias · UTC · data final exclusiva. Os atalhos usam dias
          encerrados. Uma emoção selecionada filtra os dois períodos e o PDF.
        </p>
      </Card>
      {error ? <Message error>{error}</Message> : null}
      <AnalyticsResult
        key={id + query + advanced}
        id={id}
        path={`/psychologist/patients/${id}/analytics/${advanced ? "advanced" : "summary"}?${query}`}
        premium={ent.data?.ADVANCED_REPORTS === true}
      />
    </div>
  );
}
function AnalyticsResult({
  id,
  path,
  premium,
}: {
  id: string;
  path: string;
  premium: boolean;
}) {
  const resource = useResource<Analytics>(path),
    v = resource.data,
    [tab, setTab] = useState<(typeof tabs)[number]>("Visão geral"),
    [series, setSeries] = useState("");
  return (
    <Resource {...resource} loadingVariant="stats">
      {v ? (
        <div className="stack">
          {!v.window.historyComplete || !v.window.periodComplete ? (
            <Message>
              Histórico parcial ou período em andamento. A comparação exige dois
              períodos completos e autorizados.
            </Message>
          ) : null}
          <div className="analysis-nav" aria-label="Visões da análise">
            {tabs
              .filter(
                (t) => t === "Visão geral" || t === "Evolução" || v.patterns,
              )
              .map((t) => (
                <Button
                  key={t}
                  type="button"
                  variant={tab === t ? "default" : "outline"}
                  aria-pressed={tab === t}
                  onClick={() => setTab(t)}
                >
                  {t}
                </Button>
              ))}
          </div>
          {tab === "Visão geral" ? (
            <>
              <div className="stats">
                <Card className="stat">
                  <span>Registros</span>
                  <strong>{v.summary.recordCount}</strong>
                </Card>
                <Card className="stat">
                  <span>Dias com registros</span>
                  <strong>{v.summary.daysWithRecords}</strong>
                </Card>
                <Card className="stat">
                  <span>Intensidade média</span>
                  <strong>{n(v.summary.meanIntensity)}/5</strong>
                </Card>
                <Card className="stat">
                  <span>Cobertura dos dias completos</span>
                  <strong>{n(v.quality.coveragePercentage, 0)}%</strong>
                  <small>
                    {v.quality.daysWithRecords} de{" "}
                    {v.quality.completeAccessibleDays} dias
                  </small>
                </Card>
              </div>
              <Card>
                <h2>Qualidade dos dados</h2>
                <p>
                  {v.quality.recordCount} registros disponíveis ·{" "}
                  {v.quality.partialDays} dias com cobertura parcial ou em
                  andamento.
                </p>
                <p className="hint">
                  Padrões e insights exigem ao menos {v.quality.minimumRecords}{" "}
                  registros em {v.quality.minimumDays} dias completos. É uma
                  regra de exibição do produto, sem validade clínica atribuída.
                </p>
                {!v.quality.sufficientForPatterns ? (
                  <Message>
                    A amostra ainda é insuficiente para destacar padrões.
                  </Message>
                ) : null}
                <details>
                  <summary>
                    Dias completos sem registro (
                    {v.quality.daysWithoutRecords.length})
                  </summary>
                  <p>
                    {v.quality.daysWithoutRecords.map(day).join(", ") ||
                      "Nenhum."}
                  </p>
                </details>
              </Card>
              <Card>
                <h2>Emoções e intensidades</h2>
                {v.summary.frequencies.length ? (
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Emoção</th>
                          <th>Registros</th>
                          <th>Participação</th>
                          <th>Intensidade média</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...v.summary.frequencies]
                          .sort(
                            (a, b) =>
                              b.count - a.count ||
                              a.emotionId.localeCompare(b.emotionId),
                          )
                          .map((f) => (
                            <tr key={f.emotionId}>
                              <td>{f.name ?? "Sem classificação"}</td>
                              <td>{f.count}</td>
                              <td>{n(f.percentage)}%</td>
                              <td>{n(f.meanIntensity)}/5</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <Empty title="Sem registros">
                    Não há registros autorizados no período.
                  </Empty>
                )}
              </Card>
              {v.insights?.length ? (
                <Card>
                  <h2>Observações do período</h2>
                  {v.insights.map((i) => (
                    <div className="analysis-insight" key={i.id}>
                      <p>{i.text}</p>
                      <small>
                        Amostra: {i.sampleSize} registros · {i.days} dias ·
                        regra {i.rule}
                      </small>
                    </div>
                  ))}
                </Card>
              ) : null}
            </>
          ) : null}
          {tab === "Evolução" ? (
            <>
              <Card>
                <label>
                  Série
                  <select
                    value={series}
                    onChange={(e) => setSeries(e.target.value)}
                  >
                    <option value="">Todas as emoções</option>
                    {v.timeline?.map((f) => (
                      <option key={f.emotionId} value={f.emotionId}>
                        {f.name ?? "Sem classificação"}
                      </option>
                    ))}
                  </select>
                </label>
                <EmotionTimeline
                  days={
                    series
                      ? (v.timeline?.find((f) => f.emotionId === series)
                          ?.days ?? [])
                      : v.daily
                  }
                  title={
                    series
                      ? (v.timeline?.find((f) => f.emotionId === series)
                          ?.name ?? "Evolução da emoção")
                      : "Intensidade dos registros ao longo do tempo"
                  }
                />
              </Card>
              {v.comparison ? (
                <Card>
                  <h2>Comparação com o período anterior</h2>
                  <p>
                    {v.previous
                      ? `${day(v.previous.window.from)} a ${day(v.previous.window.to)} (fim exclusivo)`
                      : ""}
                  </p>
                  {v.comparison.status === "COMPARABLE" ? (
                    <>
                      <div className="stats">
                        <div>
                          <strong>
                            {signed(v.comparison.recordCountDelta)}
                          </strong>
                          <p>Diferença de registros</p>
                        </div>
                        <div>
                          <strong>
                            {signed(v.comparison.meanIntensityDelta)}
                          </strong>
                          <p>Diferença da intensidade média</p>
                        </div>
                      </div>
                      {v.comparison.emotionShareChanges.map((f) => (
                        <p key={f.emotionId}>
                          {v.summary.frequencies.find(
                            (e) => e.emotionId === f.emotionId,
                          )?.name ??
                            v.previous?.summary.frequencies.find(
                              (e) => e.emotionId === f.emotionId,
                            )?.name ??
                            "Emoção"}
                          : {signed(f.percentagePointDelta)} pontos percentuais
                        </p>
                      ))}
                    </>
                  ) : (
                    <Message>
                      Comparação indisponível:{" "}
                      {v.comparison.status === "PARTIAL_HISTORY"
                        ? "histórico parcialmente autorizado"
                        : v.comparison.status === "INCOMPLETE_PERIOD"
                          ? "período em andamento"
                          : "menos de dois registros em um dos períodos"}
                      .
                    </Message>
                  )}
                  <p>
                    Variabilidade:{" "}
                    {n(v.variability?.intensityStandardDeviation, 2)}{" "}
                    (desvio-padrão populacional).
                  </p>
                  <p className="hint">
                    Diferenças de intensidade não são classificadas como melhora
                    ou piora.
                  </p>
                </Card>
              ) : null}
            </>
          ) : null}
          {tab === "Padrões" && v.patterns ? (
            <Card>
              <h2>Quando os registros acontecem</h2>
              <p className="hint">
                Dias e horários em UTC. Cada célula mostra a quantidade de
                registros, sem inferência sobre a rotina.
              </p>
              {v.patterns.status !== "AVAILABLE" ? (
                <Empty title="Amostra insuficiente">
                  Registre em mais dias para visualizar o mapa.
                </Empty>
              ) : (
                <>
                  <div className="table-scroll">
                    <table className="analysis-heatmap">
                      <thead>
                        <tr>
                          <th>Dia / hora</th>
                          {Array.from({ length: 24 }, (_, h) => (
                            <th key={h}>{h}h</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {[1, 2, 3, 4, 5, 6, 0].map((w) => (
                          <tr key={w}>
                            <th scope="row">
                              {
                                [
                                  "Dom",
                                  "Seg",
                                  "Ter",
                                  "Qua",
                                  "Qui",
                                  "Sex",
                                  "Sáb",
                                ][w]
                              }
                            </th>
                            {v
                              .patterns!.heatmap.filter((c) => c.weekday === w)
                              .map((c) => (
                                <td
                                  key={c.hour}
                                  className={c.recordCount ? "has-records" : ""}
                                  title={`${c.recordCount} registros · intensidade ${n(c.meanIntensity)} · ${c.accessibleOccurrences} dias completos disponíveis`}
                                >
                                  {c.recordCount || "—"}
                                </td>
                              ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <h3>Emoções recorrentes em dias distintos</h3>
                  {v.patterns.recurrences.length ? (
                    v.patterns.recurrences.map((r) => (
                      <p key={r.emotionId}>
                        {r.name ?? "Emoção"}: {r.recordCount} registros em{" "}
                        {r.daysWithRecords} dias.
                      </p>
                    ))
                  ) : (
                    <p>Nenhuma emoção atingiu o mínimo para destaque.</p>
                  )}
                </>
              )}
            </Card>
          ) : null}
          {tab === "Contextos e relações" ? (
            <Card>
              <h2>Emoções nos contextos compartilhados</h2>
              {!premium ? (
                <Message>
                  Este recurso está disponível no plano Avançado.
                </Message>
              ) : !v.contexts?.length ? (
                <Empty title="Sem categorias compartilhadas">
                  O paciente pode escolher categorias no registro e autorizar
                  sua inclusão nas análises.
                </Empty>
              ) : (
                <>
                  <p>
                    {v.contextCoverage?.recordsWithSharedTags} de{" "}
                    {v.contextCoverage?.totalRecords} registros têm categorias
                    autorizadas. Um registro pode aparecer em várias categorias.
                  </p>
                  {v.contexts.map((c) => (
                    <div key={c.tag} className="analysis-insight">
                      <h3>{contextLabels[c.tag] ?? c.tag}</h3>
                      <p>
                        {c.recordCount} registros em {c.daysWithRecords} dias ·
                        intensidade média {n(c.meanIntensity)}/5
                      </p>
                      {c.status === "AVAILABLE" ? (
                        c.frequencies.map((f) => (
                          <p key={f.emotionId}>
                            {f.name ?? "Emoção"}: {f.count} registros ·{" "}
                            {n(f.percentage)}% · média {n(f.meanIntensity)}
                          </p>
                        ))
                      ) : (
                        <p className="hint">
                          Amostra insuficiente para detalhar relações.
                        </p>
                      )}
                    </div>
                  ))}
                </>
              )}
              <p className="hint">
                Associações exploratórias, sem causalidade. Comentários livres e
                notas privadas não são analisados.
              </p>
            </Card>
          ) : null}
          {tab === "Preparar sessão" ? (
            <>
              {!v.preparation ? (
                <Card>
                  <Message>
                    Preparação da sessão e metas personalizadas estão
                    disponíveis no plano Avançado.
                  </Message>
                </Card>
              ) : (
                <>
                  <Card>
                    <h2>Preparar a próxima conversa</h2>
                    <p>
                      {v.preparation.sampleSize} registros autorizados no
                      período.
                    </p>
                    {v.preparation.insights.map((t, i) => (
                      <p key={i}>{t}</p>
                    ))}
                    <h3>Perguntas para explorar em conjunto</h3>
                    {v.preparation.questions.map((t, i) => (
                      <p key={i}>{t}</p>
                    ))}
                    {v.preparation.activities?.length ? (
                      <>
                        <h3>Atividades acessíveis no período</h3>
                        {v.preparation.activities.map((a) => (
                          <p key={a.status}>
                            {a.status === "COMPLETED"
                              ? "Concluídas"
                              : a.status === "IN_PROGRESS"
                                ? "Em andamento"
                                : "Encerradas sem conclusão"}
                            : {a.count}
                          </p>
                        ))}
                      </>
                    ) : null}
                    <details>
                      <summary>Limites da síntese</summary>
                      {v.preparation.limitations.map((t, i) => (
                        <p className="hint" key={i}>
                          {t}
                        </p>
                      ))}
                    </details>
                  </Card>
                  <CareGoals patientId={id} />
                </>
              )}
            </>
          ) : null}
          <p className="hint">
            Análises descritivas de registros acessíveis. Sem diagnóstico,
            classificação de risco ou interpretação clínica automática. Dias sem
            registro não representam intensidade zero.
          </p>
        </div>
      ) : null}
    </Resource>
  );
}
