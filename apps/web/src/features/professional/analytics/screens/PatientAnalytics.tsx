"use client";

import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./PatientAnalytics.module.css";
import { useState, type FormEvent, type ReactNode } from "react";
import {
  Activity, ArrowUpRight, BarChart3, CalendarDays, ChartNoAxesCombined,
  ClipboardList, Download, FileText, Info, LockKeyhole, NotebookTabs,
} from "lucide-react";
import Link from "next/link";
import { download } from "@/lib/api";
import { addDays, todayLocal } from "@/lib/calendar-date";
import type { Analytics, AnalyticsFrequency } from "@/lib/types";
import { contextLabels } from "@/features/emotions/components/ContextCategories";
import { emotionColorsByName } from "@/features/emotions/model/emotion-colors";
import { Button } from "@/shared/ui/Button/Button";
import { CareGoals } from "@/features/goals/screens/CareGoals";
import { Empty } from "@/shared/ui/Empty";
import { ErrorText } from "@/shared/lib/error-text";
import { Message } from "@/shared/ui/Message";
import { Resource } from "@/shared/feedback/Resource";
import { useResource } from "@/shared/hooks/useResource";

// Must match the server-side MAX_ANALYTICS_DAYS constraint.
const MAX_ANALYTICS_DAYS = 366;
const colors = ["#759788", "#8eaac6", "#d49b98", "#e3bd79", "#a7c1a1", "#aa9cba"];
const formatNumber = (value: number | null | undefined, digits = 1) =>
  value == null ? "—" : value.toLocaleString("pt-BR", { maximumFractionDigits: digits });
const formatDate = (value: string) => value.slice(0, 10).split("-").reverse().slice(0, 2).join("/");

function recentDays(count: number) {
  const today = todayLocal();
  return { from: addDays(today, -count), to: today };
}

/** Descreve o calendário das datas/horas: fuso local do paciente (API atual) ou UTC (API anterior). */
const calendarNote = (timezone: string | undefined) => timezone === "UTC" ? "UTC" : "fuso local do paciente";

function ChartNote({ children }: { children: ReactNode }) {
  return <p className={withStyles(viewStyles, "report-chart-note")}><Info size={14} aria-hidden="true" />{children}</p>;
}

function ReportCard({ title, icon: Icon, children, className = "" }: {
  title: string;
  icon: typeof Activity;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={withStyles(viewStyles, `report-card ${className}`)} aria-label={title}>
      <h3 className={withStyles(viewStyles, "report-card-title")}><Icon size={17} aria-hidden="true" />{title}</h3>
      {children}
    </section>
  );
}

function SummaryCard({ title, value, icon: Icon }: {
  title: string;
  value: string | number;
  icon: typeof Activity;
}) {
  return <div className={withStyles(viewStyles, "report-stat")}>
    <span className={withStyles(viewStyles, "report-stat-icon")}><Icon size={21} aria-hidden="true" /></span>
    <div className={withStyles(viewStyles, "report-stat-text")}><span>{title}</span><strong>{value}</strong></div>
  </div>;
}

function EmotionBreakdown({ frequencies, recordCount }: { frequencies: AnalyticsFrequency[]; recordCount: number }) {
  const sorted = [...frequencies].sort((a, b) => b.count - a.count);
  const top = sorted.slice(0, 5).map((e) => ({ name: e.name ?? "Sem classificação", count: e.count }));
  const remaining = sorted.slice(5).reduce((sum, e) => sum + e.count, 0);
  if (remaining) top.push({ name: "Outras emoções", count: remaining });
  const total = recordCount || 1;
  let cumulative = 0;
  const stops = top.map(({ count }, index) => {
    const start = cumulative;
    cumulative += count * 100 / total;
    return `${emotionColorsByName(top[index]?.name).foreground} ${start}% ${cumulative}%`;
  });
  const donut = { background: `conic-gradient(${stops.join(", ") || "var(--surface-subtle) 0% 100%"})` };
  return <ReportCard title="Distribuição das emoções" icon={ChartNoAxesCombined} className={withStyles(viewStyles, "report-distribution")}>
    {recordCount ? <div className={withStyles(viewStyles, "report-distribution-layout")}>
      <div className={withStyles(viewStyles, "report-donut")} style={donut} role="img" aria-label={`Distribuição de ${recordCount} registros por emoção`}>
        <div className={withStyles(viewStyles, "report-donut-center")}><strong>{recordCount}</strong><small>registros</small></div>
      </div>
      <div className={withStyles(viewStyles, "report-distribution-rows")}>
        {top.map((entry) => <div key={entry.name} className={withStyles(viewStyles, "report-distribution-row")}>
          <div className={withStyles(viewStyles, "report-distribution-label")}><span className={withStyles(viewStyles, "report-color-dot")} style={{ backgroundColor: emotionColorsByName(entry.name).foreground }} />{entry.name}</div>
          <div className={withStyles(viewStyles, "report-progress")} role="meter" aria-label={`${entry.name}: registros`} aria-valuenow={entry.count} aria-valuemin={0} aria-valuemax={recordCount}>
            <span style={{ width: `${entry.count / total * 100}%`, backgroundColor: emotionColorsByName(entry.name).foreground }} />
          </div>
          <span className={withStyles(viewStyles, "report-distribution-count")}>{entry.count} <small>({formatNumber(entry.count / total * 100, 1)}%)</small></span>
        </div>)}
      </div>
    </div> : <Empty title="Sem registros no período">Selecione outro intervalo para consultar os dados.</Empty>}
    <ChartNote>Os percentuais representam a participação nos registros, não a proporção do tempo vivido.</ChartNote>
  </ReportCard>;
}

function IntensityByEmotion({ frequencies }: { frequencies: AnalyticsFrequency[] }) {
  const sorted = [...frequencies].sort((a, b) => b.count - a.count);
  return <ReportCard title="Intensidade por emoção" icon={BarChart3} className={withStyles(viewStyles, "report-intensity")}>
    {sorted.length ? <div className={withStyles(viewStyles, "report-table-wrap")}><table className={withStyles(viewStyles, "report-table")}>
      <thead><tr><th scope="col">Emoção</th><th scope="col">Mediana</th><th scope="col">Faixa</th><th scope="col">Registros</th></tr></thead>
      <tbody>{sorted.map((emotion) => <tr key={emotion.emotionId}>
        <th scope="row"><span className={withStyles(viewStyles, "report-color-dot")} style={{ backgroundColor: emotionColorsByName(emotion.name).foreground }} />{emotion.name ?? "Sem classificação"}</th>
        <td><span className={withStyles(viewStyles, "report-median")}>{emotion.medianIntensity == null ? "—" : `${formatNumber(emotion.medianIntensity)}/5`}</span></td>
        <td>{emotion.minIntensity == null || emotion.maxIntensity == null ? "—" : `${emotion.minIntensity}–${emotion.maxIntensity}`}</td>
        <td>{emotion.count}</td>
      </tr>)}</tbody>
    </table></div> : <p className={withStyles(viewStyles, "report-empty-text")}>Nenhuma intensidade disponível.</p>}
    <ChartNote>Mediana e faixa observada de cada emoção; não existe pontuação emocional geral.</ChartNote>
  </ReportCard>;
}

function EmotionalEventsChart({ value }: { value: Analytics }) {
  const observations = value.emotionDays ?? [];
  const days = value.daily;
  const valid = observations.filter((e) => e.medianIntensity != null);
  const frequencies = [...value.summary.frequencies].sort((a, b) => b.count - a.count);
  const palette = new Map(frequencies.map((e) => [e.emotionId, emotionColorsByName(e.name).foreground]));
  const x = (date: string) => 54 + Math.max(0, days.findIndex((d) => d.date === date)) * 880 / Math.max(1, days.length - 1);
  const y = (intensity: number) => 182 - (intensity - 1) * 36;
  const steps = Math.max(1, Math.ceil(days.length / 6));
  return <ReportCard title="Linha do tempo dos registros" icon={Activity} className={withStyles(viewStyles, "report-timeline")}>
    <div className={withStyles(viewStyles, "report-legend")}>{frequencies.slice(0, 6).map((e) => <span key={e.emotionId}><i className={withStyles(viewStyles, "report-color-dot")} style={{ backgroundColor: palette.get(e.emotionId) }} />{e.name ?? "Emoção"}</span>)}</div>
    {valid.length ? <div className={withStyles(viewStyles, "report-timeline-scroll")}><svg viewBox="0 0 980 225" role="img" aria-label="Registros de intensidade por emoção e dia. Valores detalhados disponíveis na tabela abaixo.">
      {[1, 2, 3, 4, 5].map((tick) => <g key={tick}>
        <line x1="54" x2="940" y1={y(tick)} y2={y(tick)} stroke="currentColor" opacity=".12" />
        <text x="28" y={y(tick) + 4} fill="currentColor" fontSize="12">{tick}</text>
      </g>)}
      {days.filter((_, i) => i % steps === 0 || i === days.length - 1).map((d) => <text key={d.date} x={x(d.date)} y="208" fill="currentColor" fontSize="11" textAnchor="middle">{formatDate(d.date)}</text>)}
      {valid.map((point, index) => <circle key={`${point.date}:${point.emotionId}`} cx={x(point.date)} cy={y(point.medianIntensity!) - (index % 3 - 1) * 2} r="6.5" fill={palette.get(point.emotionId) ?? colors[0]} stroke="var(--surface)" strokeWidth="2">
        <title>{formatDate(point.date)} · {point.name ?? "Emoção"} · mediana {formatNumber(point.medianIntensity)}/5 · {point.recordCount} registro(s)</title>
      </circle>)}
    </svg></div> : <p className={withStyles(viewStyles, "report-empty-text")}>Ainda não há pontos de intensidade disponíveis para o período.</p>}
    <details className={withStyles(viewStyles, "report-details")}><summary>Consultar valores do gráfico</summary>
      <div className={withStyles(viewStyles, "report-table-wrap")}><table className={withStyles(viewStyles, "report-table")}><thead><tr><th>Dia</th><th>Emoção</th><th>Mediana</th><th>Registros</th></tr></thead>
        <tbody>{observations.map((o) => <tr key={`${o.date}:${o.emotionId}`}><td>{formatDate(o.date)}</td><td>{o.name ?? "Emoção"}</td><td>{formatNumber(o.medianIntensity)}/5</td><td>{o.recordCount}</td></tr>)}</tbody>
      </table></div>
    </details>
    <ChartNote>Os pontos resumem cada emoção por dia, sem ligar emoções diferentes ou preencher dias sem registro. Datas de referência: {calendarNote(value.window.timezone)}.</ChartNote>
  </ReportCard>;
}

function ContextsCard({ value }: { value: Analytics }) {
  const entries = value.contextCounts ?? [];
  const base = value.summary.recordCount;
  return <ReportCard title="Contextos compartilhados" icon={NotebookTabs} className={withStyles(viewStyles, "report-contexts")}>
    {entries.length ? <div className={withStyles(viewStyles, "report-context-list")}>{entries.slice(0, 6).map((entry, index) => <div className={withStyles(viewStyles, "report-context-row")} key={entry.tag}>
      <span>{contextLabels[entry.tag] ?? entry.tag}</span>
      <div className={withStyles(viewStyles, "report-progress")}><span style={{ width: `${base ? entry.recordCount * 100 / base : 0}%`, backgroundColor: colors[index % colors.length] }} /></div>
      <strong>{entry.recordCount}</strong>
    </div>)}</div> : <p className={withStyles(viewStyles, "report-empty-text")}>Nenhuma categoria compartilhada disponível neste período.</p>}
    <ChartNote>Somente categorias compartilhadas com a psicóloga entram nesta análise. Um registro pode incluir mais de uma categoria.</ChartNote>
  </ReportCard>;
}

function ReviewPoints({ value }: { value: Analytics }) {
  const first = [...value.summary.frequencies].sort((a, b) => b.count - a.count)[0];
  const context = value.contextCounts?.[0];
  const points = [
    first ? `${first.name ?? "Emoção"} aparece em ${first.count} de ${value.summary.recordCount} registros.` : null,
    first?.medianIntensity != null ? `Intensidade mediana informada para ${first.name ?? "essa emoção"}: ${formatNumber(first.medianIntensity)}/5.` : null,
    context ? `${contextLabels[context.tag] ?? context.tag} foi informado em ${context.recordCount} registros compartilhados.` : null,
  ].filter((p): p is string => p != null);
  return <ReportCard title="Pontos para revisar na sessão" icon={ClipboardList} className={withStyles(viewStyles, "report-points")}>
    {points.length ? <ol className={withStyles(viewStyles, "report-points-list")}>{points.map((point, i) => <li key={point}><span>{i + 1}</span><p>{point}</p></li>)}</ol> : <p className={withStyles(viewStyles, "report-empty-text")}>Os registros do período serão apresentados aqui para revisão.</p>}
    <ChartNote>Observações descritivas, não interpretações clínicas ou recomendações automáticas.</ChartNote>
  </ReportCard>;
}

function AdvancedAnalyses({ value, enabled, patientId }: { value: Analytics; enabled: boolean; patientId: string }) {
  const analyses = ["Comparação entre períodos", "Emoção × contexto", "Distribuição por dia e horário"];
  if (!enabled) return <ReportCard title="Análises avançadas" icon={ChartNoAxesCombined} className={withStyles(viewStyles, "report-premium")}>
    <p className={withStyles(viewStyles, "report-premium-subtitle")}>Explorações adicionais no plano Avançado.</p>
    <div className={withStyles(viewStyles, "report-premium-list")}>{analyses.map((item) => <div key={item}><LockKeyhole size={16} aria-hidden="true" /><span>{item}</span></div>)}</div>
  </ReportCard>;
  return <ReportCard title="Análises avançadas" icon={ChartNoAxesCombined} className={withStyles(viewStyles, "report-premium")}>
    <p className={withStyles(viewStyles, "report-premium-subtitle")}>Dados descritivos adicionais, com limites de interpretação.</p>
    <details className={withStyles(viewStyles, "report-details")}><summary>{analyses[0]}</summary>
      {value.comparison?.status === "COMPARABLE" ? <div className={withStyles(viewStyles, "report-advanced-content")}>
        <p>Período anterior: {value.previous ? `${formatDate(value.previous.window.from)} a ${formatDate(value.previous.window.to)} (fim exclusivo)` : "—"}.</p>
        {value.comparison.emotionShareChanges.map((e) => <p key={e.emotionId}>{value.summary.frequencies.find((f) => f.emotionId === e.emotionId)?.name ?? value.previous?.summary.frequencies.find((f) => f.emotionId === e.emotionId)?.name ?? "Emoção"}: {e.percentagePointDelta > 0 ? "+" : ""}{formatNumber(e.percentagePointDelta)} pontos percentuais nos registros.</p>)}
      </div> : <p className={withStyles(viewStyles, "hint")}>Não há dois períodos completos, comparáveis e autorizados com dados suficientes para esta análise.</p>}
    </details>
    <details className={withStyles(viewStyles, "report-details")}><summary>{analyses[1]}</summary>
      {value.contexts?.length ? value.contexts.map((c) => <div className={withStyles(viewStyles, "report-advanced-content")} key={c.tag}><strong>{contextLabels[c.tag] ?? c.tag} · {c.recordCount} registros</strong>
        {c.frequencies.length ? c.frequencies.map((f) => <p key={f.emotionId}>{f.name ?? "Emoção"}: {f.count} registros</p>) : <p className={withStyles(viewStyles, "hint")}>Amostra insuficiente para detalhar.</p>}
      </div>) : <p className={withStyles(viewStyles, "hint")}>Sem contextos compartilhados para cruzamento.</p>}
    </details>
    <details className={withStyles(viewStyles, "report-details")}><summary>{analyses[2]}</summary>
      <p className={withStyles(viewStyles, "hint")}>Os horários são derivados da data informada no registro ({calendarNote(value.patterns?.timezone ?? value.window.timezone)}); não representam tempo de permanência em uma emoção.</p>
      {value.patterns?.heatmap.filter((h) => h.recordCount).sort((a, b) => b.recordCount - a.recordCount).slice(0, 8).map((h) => <p key={`${h.weekday}-${h.hour}`}>{["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"][h.weekday]}, {h.hour}h–{h.hour + 1}h: {h.recordCount} registros</p>) ?? null}
    </details>
    <details className={withStyles(viewStyles, "report-details report-goals-detail")}><summary>Metas estruturadas</summary><CareGoals patientId={patientId} view="summary" /></details>
  </ReportCard>;
}

export function PatientAnalytics({ id }: { id: string }) {
  const [period, setPeriod] = useState("30");
  // Períodos recentes: o servidor monta a janela no calendário do paciente (days). Só o personalizado envia from/to.
  const [selection, setSelection] = useState<{ days: number } | { from: string; to: string }>({ days: 30 });
  const [draft, setDraft] = useState(() => recentDays(30));
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const entitlements = useResource<Record<string, boolean | number>>("/subscriptions/me/entitlements");
  const hasReports = entitlements.data?.ADVANCED_ANALYTICS === true;
  const isAdvanced = entitlements.data?.ADVANCED_REPORTS === true;
  const query = new URLSearchParams("days" in selection ? { days: String(selection.days) } : selection).toString();
  const route = hasReports ? `/psychologist/patients/${id}/analytics/${isAdvanced ? "advanced" : "summary"}?${query}` : null;
  const report = useResource<Analytics>(route);

  function changePeriod(value: string) {
    setPeriod(value);
    setError("");
    if (value !== "custom") { setSelection({ days: Number(value) }); setDraft(recentDays(Number(value))); }
  }
  function applyCustom(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const numberOfDays = (Date.parse(draft.to + "T00:00:00Z") - Date.parse(draft.from + "T00:00:00Z")) / 86400000;
    if (!(numberOfDays >= 1 && numberOfDays <= MAX_ANALYTICS_DAYS) || draft.to > addDays(todayLocal(), 1)) {
      setError("Selecione um intervalo válido de até 366 dias, sem datas futuras."); return;
    }
    setError(""); setSelection(draft);
  }
  async function exportPDF() {
    setExporting(true); setError("");
    try { await download(`/psychologist/patients/${id}/reports.pdf?${query}&mode=FULL`, "acolira-relatorio-emocional.pdf"); }
    catch (e) { setError(ErrorText(e)); }
    finally { setExporting(false); }
  }

  if (entitlements.loading) return <p className={withStyles(viewStyles, "hint")}>Verificando os recursos do plano…</p>;
  if (entitlements.error) return <Message error>{entitlements.error}</Message>;
  if (!hasReports) return <div className={withStyles(viewStyles, "report-upgrade-state")}>
    <span className={withStyles(viewStyles, "report-upgrade-icon")}><LockKeyhole size={28} /></span>
    <h2>Relatórios disponíveis a partir do plano Profissional</h2>
    <p>No plano Essencial, você continua acessando o histórico individual e os registros compartilhados do paciente, sem indicadores automáticos.</p>
    <Link className={withStyles(viewStyles, "text-link")} href="/app/assinatura">Consultar planos <ArrowUpRight size={15} /></Link>
  </div>;

  return <div className={withStyles(viewStyles, "patient-report-page")}>
    <div className={withStyles(viewStyles, "report-toolbar")}>
      <div><p className={withStyles(viewStyles, "eyebrow")}>ACOMPANHAMENTO EMOCIONAL</p><h2>Relatório emocional</h2><p className={withStyles(viewStyles, "hint")}>Síntese dos registros autorizados do paciente no período selecionado.</p></div>
      <div className={withStyles(viewStyles, "report-toolbar-actions")}>
        <label className={withStyles(viewStyles, "report-period-control")}>Período
          <select value={period} onChange={(e) => changePeriod(e.target.value)} aria-label="Período do relatório">
            <option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option><option value="90">Últimos 90 dias</option><option value="365">Últimos 365 dias</option><option value="custom">Personalizado</option>
          </select>
        </label>
        {entitlements.data?.PDF_REPORTS === true ? <Button variant="outline" type="button" onClick={() => void exportPDF()} disabled={exporting}><Download size={16} />{exporting ? "Gerando…" : "Exportar PDF"}</Button> : null}
      </div>
    </div>
    {period === "custom" ? <form onSubmit={applyCustom} className={withStyles(viewStyles, "report-custom-period")}><label>Data inicial<input required type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} /></label><label>Data final (exclusiva)<input required type="date" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} /></label><Button type="submit">Aplicar</Button></form> : null}
    {error ? <Message error>{error}</Message> : null}
    <Resource {...report} loadingVariant="stats">{report.data ? <div className={withStyles(viewStyles, "report-dashboard")}>
      {(!report.data.window.historyComplete || !report.data.window.periodComplete) && <Message>Este intervalo inclui histórico parcial ou dias ainda em andamento. A ausência de registros não representa ausência de emoções.</Message>}
      <div className={withStyles(viewStyles, "report-stats")}>
        <SummaryCard icon={FileText} title="Registros" value={report.data.summary.recordCount} />
        <SummaryCard icon={CalendarDays} title="Dias com registros" value={report.data.summary.daysWithRecords} />
        <SummaryCard icon={Activity} title="Emoção mais registrada" value={[...report.data.summary.frequencies].sort((a, b) => b.count - a.count)[0]?.name ?? "—"} />
        <SummaryCard icon={ChartNoAxesCombined} title="Emoções distintas" value={report.data.summary.frequencies.length} />
      </div>
      <div className={withStyles(viewStyles, "report-grid-two")}><EmotionBreakdown frequencies={report.data.summary.frequencies} recordCount={report.data.summary.recordCount} /><IntensityByEmotion frequencies={report.data.summary.frequencies} /></div>
      <EmotionalEventsChart value={report.data} />
      <div className={withStyles(viewStyles, "report-grid-three")}><ContextsCard value={report.data} /><ReviewPoints value={report.data} /><AdvancedAnalyses value={report.data} enabled={isAdvanced} patientId={id} /></div>
      <div className={withStyles(viewStyles, "report-footer-note")}><Info size={18} aria-hidden="true" /><p>{report.data.summary.recordCount} registros em {report.data.summary.daysWithRecords} dias. Os percentuais são proporções dos registros, não do tempo vivido; dias sem registro representam ausência de informação. Somente dados autorizados pelo vínculo entram neste relatório.</p></div>
    </div> : null}</Resource>
  </div>;
}
