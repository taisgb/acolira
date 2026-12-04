"use client";

import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./ProfessionalDashboard.module.css";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { EmotionGlyph, emotionTone } from "@/features/emotions/components/EmotionGlyph";
import type { Subscription, User, ProfessionalOverview, ProfessionalAttention } from "@/lib/types";
import { attentionReasonText } from "@/features/professional/dashboard/model/attention";
import { Message } from "@/shared/ui/Message";
import { Resource } from "@/shared/feedback/Resource";
import { Status } from "@/shared/ui/Status";
import { Button } from "@/shared/ui/Button/Button";
import { useResource } from "@/shared/hooks/useResource";
import { PatientPhotoBadge } from "@/features/professional/patients/components/PatientPhotoBadge";

const formatInteger = (number: number | null | undefined) => typeof number === "number" && Number.isFinite(number) ? number.toLocaleString("pt-BR") : "—";
const isOverview = (value: ProfessionalOverview | null | undefined): value is ProfessionalOverview =>
  Boolean(value) && Array.isArray(value!.patients) && Array.isArray(value!.recent);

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
    {title: "Pacientes ativos", number: overview.patientCount, note: "Em acompanhamento", href: "/app/pacientes"},
    {title: "Registros nas últimas 24 horas", number: overview.recordCount24Hours, note: "Compartilhados com você", href: "/app/pacientes"},
    {title: "Ferramentas ativas", number: overview.assignedToolCount, note: "Indicadas a pacientes", href: "/app/biblioteca"},
    {title: "Convites pendentes", number: overview.pendingInvitationCount, note: "Aguardando aceite", href: "/app/convites"},
  ] as const;
  return (
    <section className={withStyles(viewStyles, "professional-home-indicators")} aria-label="Indicadores do acompanhamento">
      {stats.map(stat => (
        <Link key={stat.title} href={stat.href} className={withStyles(viewStyles, "professional-home-stat")}>
          <span className={withStyles(viewStyles, "professional-home-stat-label")}>{stat.title}</span>
          <strong className={withStyles(viewStyles, "professional-home-stat-number")}>{formatInteger(stat.number)}</strong>
          <small>{stat.note}</small>
          <ArrowRight size={16} className={withStyles(viewStyles, "professional-home-stat-arrow")} aria-hidden="true" />
        </Link>
      ))}
    </section>
  );
}

function AttentionList({ attention, photos }: { attention: ReturnType<typeof useResource<ProfessionalAttention>>; photos: ReturnType<typeof useResource<string[]>> }) {
  const ids = new Set(photos.data ?? []);
  const data = attention.data && Array.isArray(attention.data.items) ? attention.data : null;
  return (
    <section className={withStyles(viewStyles, "professional-home-card professional-home-attention")} aria-labelledby="home-attention-title">
      <div className={withStyles(viewStyles, "professional-home-card-head")}>
        <div>
          <h2 id="home-attention-title">Para acompanhar</h2>
          <p>Fatos objetivos dos registros compartilhados, sem interpretação clínica.</p>
        </div>
        {data && data.total > data.items.length && <span className={withStyles(viewStyles, "professional-home-period")}>{data.items.length} de {data.total}</span>}
      </div>
      <Resource {...attention} loadingVariant="list" errorTitle="Não foi possível carregar os itens para acompanhar">
        {data && (data.items.length === 0
          ? <p className={withStyles(viewStyles, "professional-home-no-records")}>Nenhum paciente com critérios de acompanhamento no momento.</p>
          : <ul className={withStyles(viewStyles, "professional-home-attention-list")}>
            {data.items.map(item => (
              <li key={item.patientId}>
                <Link className={withStyles(viewStyles, "professional-home-attention-item")} href={`/app/pacientes/${item.patientId}`}>
                  <PatientPhotoBadge id={item.patientId} name={item.displayName} available={ids.has(item.patientId)} />
                  <span className={withStyles(viewStyles, "professional-home-attention-body")}>
                    <strong>{item.displayName}</strong>
                    {item.reasons.map(reason => {
                      const text = attentionReasonText(reason);
                      return <span key={reason.code} className={withStyles(viewStyles, "professional-home-attention-reason")}>
                        <span>{text.title}</span><small>{text.detail}</small>
                      </span>;
                    })}
                  </span>
                  <span className={withStyles(viewStyles, "professional-home-attention-link")}>Ver ficha <ArrowRight size={15} aria-hidden="true" /></span>
                </Link>
              </li>
            ))}
          </ul>)}
      </Resource>
    </section>
  );
}

function PlanChip({ subscription }: { subscription: ReturnType<typeof useResource<Subscription>> }) {
  if (!subscription.data?.plan_name) return null;
  return (
    <Link href="/app/assinatura" className={withStyles(viewStyles, "professional-home-plan")} aria-label={`Plano ${subscription.data.plan_name}. Ver plano e assinatura`}>
      <span>Plano</span>
      <strong>{subscription.data.plan_name}</strong>
      <Status value={subscription.data.status} />
    </Link>
  );
}

function RecentRecords({ overview }: { overview: ProfessionalOverview }) {
  return (
    <section className={withStyles(viewStyles, "professional-home-card professional-home-recent")} aria-labelledby="home-recent-title">
      <div className={withStyles(viewStyles, "professional-home-card-head")}>
        <div>
          <h2 id="home-recent-title">Últimos registros</h2>
          <p>Do mais recente para o mais antigo.</p>
        </div>
      </div>
      {overview.recent.length === 0 ? <p className={withStyles(viewStyles, "professional-home-no-records")}>Quando um paciente compartilhar um registro, ele aparece aqui.</p> :
        <div className={withStyles(viewStyles, "professional-home-recent-list")}>
          {overview.recent.map(record => <Link key={record.id} href={`/app/pacientes/${record.patientId}`} className={withStyles(viewStyles, "professional-home-recent-row")}>
            <span className={withStyles(viewStyles, `professional-home-record-icon professional-home-record-icon--${emotionTone(record.emotionCode)}`)} aria-hidden="true">
              <EmotionGlyph code={record.emotionCode} size={19} />
            </span>
            <span className={withStyles(viewStyles, "professional-home-recent-info")}>
              <strong>{record.patientName}</strong>
              <small>{record.emotionName} · intensidade {record.intensity} de 5 · {recordDateTime(record.occurredAt)}</small>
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
  // Disparadas junto com o dashboard (não depois dele) para não formar cascata de requisições.
  const attention = useResource<ProfessionalAttention>("/psychologist/attention");
  const photos = useResource<string[]>("/psychologist/patients/photo-ids");
  return (
    <div className={withStyles(viewStyles, "professional-home-page")}>
      <header className={withStyles(viewStyles, "professional-home-hero")}>
        <div className={withStyles(viewStyles, "professional-home-hero-copy")}>
          <h1>Olá, {user.displayName.trim().split(/\s+/)[0]}.</h1>
          <p>Acompanhe seus pacientes e os registros que eles compartilharam.</p>
        </div>
        <div className={withStyles(viewStyles, "professional-home-hero-actions")}>
          <PlanChip subscription={subscription} />
          <Button asChild className={withStyles(viewStyles, "professional-home-invite")}>
            <Link href="/app/convites">Convidar paciente</Link>
          </Button>
        </div>
      </header>
      <Resource {...overview} loadingVariant="list" errorTitle="Não foi possível carregar o acompanhamento">
        {isOverview(overview.data) ? <>
          <DashboardIndicators overview={overview.data} />
          <div className={withStyles(viewStyles, "professional-dashboard-layout")}>
            <AttentionList attention={attention} photos={photos} />
            <RecentRecords overview={overview.data} />
          </div>
        </> : overview.data ? <Message error>Não foi possível interpretar os dados do acompanhamento. Tente novamente mais tarde.</Message> : null}
      </Resource>
      <p className={withStyles(viewStyles, "hint dashboard-disclaimer")}>O Acolira apresenta informações descritivas e não fornece diagnósticos nem recomendações clínicas automáticas.</p>
    </div>
  );
}
