"use client";

import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./ProfessionalDashboard.module.css";
import Link from "next/link";
import { ArrowRight, ChartNoAxesColumnIncreasing, FileText, Leaf, Mail, UsersRound } from "lucide-react";
import { EmotionGlyph, emotionTone } from "@/features/emotions/components/EmotionGlyph";
import type { Subscription, User, ProfessionalOverview } from "@/lib/types";
import { dateBRLabel } from "@/lib/calendar-date";
import { dateTime } from "@/shared/lib/utils";
import { buildTrendDays, observedDays, trendAxisLabels } from "@/features/professional/dashboard/model/trend";
import { Empty } from "@/shared/ui/Empty";
import { Message } from "@/shared/ui/Message";
import { Resource } from "@/shared/feedback/Resource";
import { Status } from "@/shared/ui/Status";
import { useResource } from "@/shared/hooks/useResource";
import { PatientPhotoBadge } from "@/features/professional/patients/components/PatientPhotoBadge";

const formatInteger = (number: number | null | undefined) => typeof number === "number" && Number.isFinite(number) ? number.toLocaleString("pt-BR") : "—";
const isOverview = (value: ProfessionalOverview | null | undefined): value is ProfessionalOverview =>
  Boolean(value) && Array.isArray(value!.patients) && Array.isArray(value!.recent) && Array.isArray(value!.daily);

function recordDateTime(value: string): string {
  const date = new Date(value);
  const now = new Date();
  const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const time = new Intl.DateTimeFormat("pt-BR", {hour: "2-digit", minute: "2-digit"}).format(date);
  if (sameDay(date, now)) return `Hoje, ${time}`;
  if (sameDay(date, yesterday)) return `Ontem, ${time}`;
  return `${new Intl.DateTimeFormat("pt-BR", {day: "2-digit", month: "2-digit"}).format(date)}, ${time}`;
}

function DashboardIndicators({overview}: {overview: ProfessionalOverview}) {
  const stats = [
    {title: "Pacientes ativos", number: overview.patientCount, note: "Em acompanhamento", icon: UsersRound, tint: "sage", href: "/app/pacientes"},
    {title: "Convites pendentes", number: overview.pendingInvitationCount, note: "Aguardando aceite", icon: Mail, tint: "sand", href: "/app/convites"},
    {title: "Registros · 24 h", number: overview.recordCount24Hours, note: "Compartilhados", icon: FileText, tint: "mist", href: "/app/pacientes"},
    {title: "Ferramentas indicadas", number: overview.assignedToolCount, note: "Ativas no acompanhamento", icon: ChartNoAxesColumnIncreasing, tint: "sage", href: "/app/biblioteca"},
  ] as const;
  return (
    <section className={withStyles(viewStyles, "professional-home-indicators")} aria-label="Indicadores do acompanhamento">
      {stats.map(stat => {
        const Icon = stat.icon;
        return <Link key={stat.title} href={stat.href} className={withStyles(viewStyles, "professional-home-stat professional-home-card")}>
          <span className={withStyles(viewStyles, `professional-home-stat-icon professional-home-stat-icon--${stat.tint}`)} aria-hidden="true"><Icon size={23} strokeWidth={1.8} /></span>
          <span className={withStyles(viewStyles, "professional-home-stat-content")}>
            <span className={withStyles(viewStyles, "professional-home-stat-label")}>{stat.title}</span>
            <strong className={withStyles(viewStyles, "professional-home-stat-number")}>{formatInteger(stat.number)}</strong>
            <small>{stat.note}</small>
          </span>
          <ArrowRight size={16} className={withStyles(viewStyles, "professional-home-stat-arrow")} aria-hidden="true" />
        </Link>;
      })}
    </section>
  );
}

function PatientSummary({ overview }: { overview: ProfessionalOverview }) {
  const photos=useResource<string[]>("/psychologist/patients/photo-ids");
  const ids=new Set(photos.data??[]);
  return (
    <section className={withStyles(viewStyles, "professional-home-card professional-home-patients")} aria-labelledby="home-patients-title">
      <div className={withStyles(viewStyles, "professional-home-card-head")}>
        <div>
          <h2 id="home-patients-title">Seus pacientes</h2>
          <p>Acompanhe os registros mais recentes de cada paciente.</p>
        </div>
        <Link href="/app/pacientes" className={withStyles(viewStyles, "text-link")}>Ver todos <ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
      {overview.patients.length === 0 ? (
        <Empty title="Ainda não há pacientes vinculados" action={<Link className={withStyles(viewStyles, "text-link")} href="/app/convites">Enviar convite <ArrowRight size={15} /></Link>}>
          Convide um paciente para começar o acompanhamento.
        </Empty>
      ) : (
        <div className={withStyles(viewStyles, "professional-home-patient-list")}>
          {overview.patients.map(patient => (
            <Link className={withStyles(viewStyles, "professional-home-patient")} key={patient.id} href={`/app/pacientes/${patient.id}`}>
              <PatientPhotoBadge id={patient.id} name={patient.displayName} available={ids.has(patient.id)}/>
              <span className={withStyles(viewStyles, "professional-home-patient-identity")}>
                <strong>{patient.displayName}</strong>
                <small>{patient.lastRecordedAt ? `Último registro: ${recordDateTime(patient.lastRecordedAt)}` : "Nenhum registro compartilhado"}</small>
              </span>
              <span className={withStyles(viewStyles, "professional-home-patient-frequency")}>
                <strong>{formatInteger(patient.recordsThisWeek)} {patient.recordsThisWeek === 1 ? "registro" : "registros"}</strong>
                <small>nos últimos 7 dias</small>
              </span>
              <ArrowRight size={18} aria-hidden="true" className={withStyles(viewStyles, "professional-home-patient-arrow")} />
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

function EmotionalTrend({ overview }: { overview: ProfessionalOverview }) {
  // Only show means for days that contain data. Empty days are not scored as zero.
  const days = buildTrendDays(overview);
  const observed = observedDays(days);
  const width = 640, left = 44, right = 620, top = 15, bottom = 166;
  const x = (index: number) => left + index / (days.length - 1) * (right - left);
  const y = (intensity: number) => top + (5 - intensity) / 4 * (bottom - top);
  const points = days.flatMap((day, index) => day.recordCount > 0 && day.meanIntensity != null ? [{x: x(index), y: y(day.meanIntensity), date: day.date, value: day.meanIntensity}] : []);
  const labels = trendAxisLabels(days).map(({index, label}) => ({x: x(index), label}));
  return (
    <section className={withStyles(viewStyles, "professional-home-card professional-home-trend")} aria-labelledby="home-trend-title">
      <div className={withStyles(viewStyles, "professional-home-card-head")}>
        <div>
          <h2 id="home-trend-title">Evolução emocional</h2>
          <p>Intensidade média dos registros acessíveis.</p>
        </div>
        <span className={withStyles(viewStyles, "professional-home-period")}>Últimos 30 dias</span>
      </div>
      {points.length === 0 ? (
        <div className={withStyles(viewStyles, "professional-home-chart-empty")}><Leaf size={21} aria-hidden="true" /><p>Não há registros disponíveis neste período.</p></div>
      ) : (
        <div className={withStyles(viewStyles, "professional-home-chart")} role="img" aria-label={`Gráfico descritivo da intensidade média, de 1 a 5, em ${points.length} ${points.length === 1 ? "dia com registros" : "dias com registros"} nos últimos 30 dias.`}>
          <svg viewBox={`0 0 ${width} 200`} preserveAspectRatio="xMidYMid meet" focusable="false" aria-hidden="true">
            {[1, 3, 5].map(value => <g key={value}>
              <line x1={left} y1={y(value)} x2={right} y2={y(value)} className={withStyles(viewStyles, "professional-home-chart-grid")} />
              <text x="16" y={y(value) + 5} className={withStyles(viewStyles, "professional-home-chart-label")}>{value}</text>
            </g>)}
            {labels.map(label => <text key={label.x} x={label.x} y="190" className={withStyles(viewStyles, "professional-home-chart-label")} textAnchor="middle">{label.label}</text>)}
            {points.length > 1 && <polyline points={points.map(point => `${point.x},${point.y}`).join(" ")} className={withStyles(viewStyles, "professional-home-chart-line")} />}
            {points.map(point => <circle key={point.date} cx={point.x} cy={point.y} r="4" className={withStyles(viewStyles, "professional-home-chart-point")} />)}
          </svg>
        </div>
      )}
      {observed.length > 0 && <ul className={withStyles(viewStyles, "sr-only")} aria-label="Valores registrados por dia">
        {observed.map(day => <li key={day.date}>{dateBRLabel(day.date)}: intensidade média {day.meanIntensity!.toFixed(1)}, {day.recordCount} {day.recordCount === 1 ? "registro" : "registros"}.</li>)}
      </ul>}
      <p className={withStyles(viewStyles, "professional-home-chart-note")}>{formatInteger(overview.recordCount30Days)} {overview.recordCount30Days === 1 ? "registro acessível" : "registros acessíveis"} no período. A intensidade não representa diagnóstico ou melhora clínica.</p>
    </section>
  );
}

function PlanSummary({ subscription }: { subscription: ReturnType<typeof useResource<Subscription>> }) {
  return (
    <section className={withStyles(viewStyles, "professional-home-aside-section")} aria-labelledby="home-plan-title">
      <h2 className={withStyles(viewStyles, "eyebrow")} id="home-plan-title">SEU PLANO</h2>
      <Resource {...subscription} loadingVariant="content">
        {subscription.data && <>
          <div className={withStyles(viewStyles, "professional-home-plan-name")}>
            <strong>{subscription.data.plan_name}</strong>
            <Status value={subscription.data.status} />
          </div>
          <p className={withStyles(viewStyles, "professional-home-plan-description")}>
            {subscription.data.status === "TRIALING"
              ? `Período de teste até ${dateTime(subscription.data.trial_ends_at)}`
              : subscription.data.status === "BETA" ? "Participação no programa Beta · até 4 pacientes"
                : subscription.data.current_period_end ? `Período atual até ${dateTime(subscription.data.current_period_end)}` : "Consulte os recursos disponíveis na sua assinatura."}
          </p>
          <Link href="/app/assinatura" className={withStyles(viewStyles, "professional-home-plan-link")}>Ver plano e assinatura <ArrowRight size={16} aria-hidden="true" /></Link>
        </>}
      </Resource>
    </section>
  );
}

function RecentRecords({ overview }: { overview: ProfessionalOverview }) {
  return (
    <section className={withStyles(viewStyles, "professional-home-aside-section")} aria-labelledby="home-recent-title">
      <div className={withStyles(viewStyles, "professional-home-card-head")}>
        <div>
          <h2 id="home-recent-title">Registros recentes</h2>
          <p>Últimos registros dos seus pacientes.</p>
        </div>
      </div>
      {overview.recent.length === 0 ? <p className={withStyles(viewStyles, "professional-home-no-records")}>Nenhum registro compartilhado até o momento.</p> :
        <div className={withStyles(viewStyles, "professional-home-recent-list")}>
          {overview.recent.map(record => <Link key={record.id} href={`/app/pacientes/${record.patientId}`} className={withStyles(viewStyles, "professional-home-recent-row")}>
            <span className={withStyles(viewStyles, `professional-home-record-icon professional-home-record-icon--${emotionTone(record.emotionCode)}`)} aria-hidden="true">
              <EmotionGlyph code={record.emotionCode} size={19} />
            </span>
            <span className={withStyles(viewStyles, "professional-home-recent-info")}>
              <strong>{record.patientName} registrou {record.emotionName.toLocaleLowerCase("pt-BR")}</strong>
              <small>Intensidade {record.intensity} de 5 · {recordDateTime(record.occurredAt)}</small>
            </span>
            <ArrowRight size={15} aria-hidden="true" />
          </Link>)}
        </div>}
    </section>
  );
}

export function ProfessionalHomeDashboard({user}: {user: User}) {
  const overview = useResource<ProfessionalOverview>("/psychologist/dashboard");
  const subscription = useResource<Subscription>("/subscriptions/me");
  return (
    <div className={withStyles(viewStyles, "professional-home-page")}>
      <header className={withStyles(viewStyles, "professional-home-hero")}>
        <div className={withStyles(viewStyles, "professional-home-botanical")} aria-hidden="true" />
        <div className={withStyles(viewStyles, "professional-home-hero-copy")}>
          <div className={withStyles(viewStyles, "eyebrow")}>ESPAÇO PROFISSIONAL</div>
          <h1>Olá, {user.displayName.trim().split(/\s+/)[0]}.</h1>
          <p>Acompanhe seus pacientes e os registros que eles compartilharam.</p>
        </div>
      </header>
      <Resource {...overview} loadingVariant="list" errorTitle="Não foi possível carregar o acompanhamento">
        {isOverview(overview.data) ? <>
          <DashboardIndicators overview={overview.data} />
          <div className={withStyles(viewStyles, "professional-dashboard-layout")}>
          <div className={withStyles(viewStyles, "professional-dashboard-main")} role="group" aria-label="Acompanhamento dos pacientes">
            <PatientSummary overview={overview.data} />
            <EmotionalTrend overview={overview.data} />
          </div>
          <aside className={withStyles(viewStyles, "professional-dashboard-side")} aria-label="Plano e registros recentes">
            <div className={withStyles(viewStyles, "professional-home-card professional-home-aside-card")}>
              <PlanSummary subscription={subscription} />
            </div>
            <div className={withStyles(viewStyles, "professional-home-card professional-home-aside-card")}>
              <RecentRecords overview={overview.data} />
            </div>
          </aside>
          </div>
        </> : overview.data ? <Message error>Não foi possível interpretar os dados do acompanhamento. Tente novamente mais tarde.</Message> : null}
      </Resource>
      <p className={withStyles(viewStyles, "hint dashboard-disclaimer")}>O Acolira apresenta informações descritivas e não fornece diagnósticos nem recomendações clínicas automáticas.</p>
    </div>
  );
}
