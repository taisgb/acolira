"use client";

import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./ProfessionalPatientsPage.module.css";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, ChevronDown, MoreVertical, Plus, Search } from "lucide-react";
import { api } from "@/lib/api";
import { ErrorText } from "@/shared/lib/error-text";
import { Empty } from "@/shared/ui/Empty";
import { Message } from "@/shared/ui/Message";
import { Resource } from "@/shared/feedback/Resource";
import { useConfirmDialog } from "@/shared/hooks/useConfirmDialog";
import { useResource } from "@/shared/hooks/useResource";
import { PatientPhotoBadge } from "@/features/professional/patients/components/PatientPhotoBadge";
import { EmotionGlyph, emotionTone } from "@/features/emotions/components/EmotionGlyph";

type Activity = "ALL" | "WITH_RECORDS" | "WITHOUT_RECORDS";
type Sort = "RECENT" | "NAME" | "FREQUENCY";
type PatientListOverview = {
  total: number;
  counts: { all: number; withRecords: number; withoutRecords: number };
  patients: Array<{
    id: string;
    relationshipId: string;
    displayName: string;
    lastRecordedAt: string | null;
    recordsThisWeek: number;
    records30Days: number;
    dailyCounts: number[];
    topEmotions: Array<{ code: string; name: string; count: number }>;
  }>;
};
const PAGE_SIZE = 20;

function lastActivity(dateValue: string | null) {
  if (!dateValue) return "Nenhum registro compartilhado";
  const date = new Date(dateValue);
  const now = new Date();
  const formatTime = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(date);
  if (date.toDateString() === now.toDateString()) return `Hoje, ${formatTime}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return `Ontem, ${formatTime}`;
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(date);
}

function WeeklyBars({ counts }: { counts: number[] }) {
  const max = Math.max(...counts, 1);
  if (counts.every(count => count === 0)) return <span className={withStyles(viewStyles, "patient-directory-no-bars")}>—</span>;
  return <span className={withStyles(viewStyles, "patient-directory-bars")} role="img" aria-label={`Registros dos últimos sete dias: ${counts.join(", ")}`}>
    {counts.map((count, day) => <span key={day} className={withStyles(viewStyles, count ? "has-records" : "")} style={{ height: `${Math.max(4, count / max * 27)}px` }} />)}
  </span>;
}

export function ProfessionalPatientsPage() {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [activity, setActivity] = useState<Activity>("ALL");
  const [sort, setSort] = useState<Sort>("RECENT");
  const [offset, setOffset] = useState(0);
  const [actionError, setActionError] = useState("");
  const confirmation = useConfirmDialog();

  useEffect(() => {
    const handle = setTimeout(() => { setSearch(query.trim()); setOffset(0); }, 250);
    return () => clearTimeout(handle);
  }, [query]);

  const path = `/psychologist/patients/overview?limit=${PAGE_SIZE}&offset=${offset}&search=${encodeURIComponent(search)}&activity=${activity}&sort=${sort}`;
  const resource = useResource<PatientListOverview>(path);
  const photoResource=useResource<string[]>("/psychologist/patients/photo-ids");
  const photoIds=new Set(photoResource.data??[]);
  // Resposta sem a lista esperada não derruba a página: nada é exibido além do estado vazio/erro do Resource.
  const payload = resource.data && Array.isArray(resource.data.patients) ? resource.data : undefined;
  const total = payload?.total ?? 0;
  const start = total ? offset + 1 : 0;
  const end = Math.min(offset + PAGE_SIZE, total);
  const tabs: Array<{ value: Activity; label: string; count?: number }> = [
    { value: "ALL", label: "Todos", count: payload?.counts?.all },
    { value: "WITH_RECORDS", label: "Com registros", count: payload?.counts?.withRecords },
    { value: "WITHOUT_RECORDS", label: "Sem registros", count: payload?.counts?.withoutRecords },
  ];

  useEffect(() => {
    if (payload && offset > 0 && offset >= payload.total) setOffset(Math.max(0, Math.floor((payload.total - 1) / PAGE_SIZE) * PAGE_SIZE));
  }, [payload, offset]);

  async function endRelationship(relationshipId: string, displayName: string) {
    if (!(await confirmation.confirm({
      title: `Encerrar vínculo com ${displayName}?`,
      description: "O acompanhamento será encerrado e você deixará de ter acesso aos registros desta pessoa. Os registros permanecem pertencendo ao paciente.",
      confirmLabel: "Encerrar vínculo", destructive: true,
    }))) return;
    try {
      setActionError("");
      await api(`/relationships/${relationshipId}/end`, "POST");
      resource.reload();
    } catch (error) { setActionError(ErrorText(error)); }
  }

  return <div className={withStyles(viewStyles, "professional-patients-page")}>
    <header className={withStyles(viewStyles, "professional-patients-hero")}>
      <div className={withStyles(viewStyles, "professional-patients-botanical")} aria-hidden="true" />
      <div className={withStyles(viewStyles, "professional-patients-hero-copy")}>
        <span className={withStyles(viewStyles, "eyebrow")}>ACOMPANHAMENTO</span>
        <h1>Pacientes</h1>
        <p>Cada pessoa, uma história. Acompanhe seus vínculos e os registros compartilhados.</p>
      </div>
      <Link className={withStyles(viewStyles, "professional-patients-invite")} href="/app/convites"><Plus size={18} aria-hidden="true" /> Convidar paciente</Link>
    </header>

    <section className={withStyles(viewStyles, "professional-patients-surface")} aria-label="Lista de pacientes">
      <div className={withStyles(viewStyles, "professional-patients-toolbar")}>
        <label className={withStyles(viewStyles, "professional-patients-search")}>
          <Search size={19} aria-hidden="true" />
          <span className={withStyles(viewStyles, "sr-only")}>Buscar paciente por nome</span>
          <input type="search" value={query} maxLength={100} onChange={event => setQuery(event.target.value)} placeholder="Buscar por nome do paciente..." />
        </label>
        <div className={withStyles(viewStyles, "professional-patients-filters")} role="group" aria-label="Filtrar por registros nos últimos 30 dias">
          {tabs.map(tab => <button type="button" key={tab.value} className={withStyles(viewStyles, activity === tab.value ? "is-active" : "")}
            aria-pressed={activity === tab.value} onClick={() => {setActivity(tab.value); setOffset(0);}}>
            {tab.label}{tab.count !== undefined ? ` (${tab.count})` : ""}
          </button>)}
        </div>
        <label className={withStyles(viewStyles, "professional-patients-sort")}>
          <span className={withStyles(viewStyles, "sr-only")}>Ordenar pacientes</span>
          <select value={sort} onChange={event => {setSort(event.target.value as Sort); setOffset(0);}}>
            <option value="RECENT">Mais recentes</option>
            <option value="NAME">Nome (A–Z)</option>
            <option value="FREQUENCY">Mais registros</option>
          </select>
          <ChevronDown size={16} aria-hidden="true" />
        </label>
      </div>
      {actionError && <div className={withStyles(viewStyles, "professional-patients-alert")}><Message error>{actionError}</Message></div>}
      <Resource {...resource} loadingVariant="list" errorTitle="Não foi possível carregar seus pacientes">
        {payload && (payload.patients.length === 0 ? <div className={withStyles(viewStyles, "professional-patients-empty")}>
          <Empty title={search ? "Nenhum paciente encontrado" : activity !== "ALL" ? "Nenhum paciente neste filtro" : "Ainda não há pacientes vinculados"}>
            {search ? "Tente outro nome." : activity !== "ALL" ? "Altere o filtro para visualizar outros vínculos." : "Envie um convite para começar o acompanhamento."}
          </Empty>
          {search && <button className={withStyles(viewStyles, "professional-patients-clear")} type="button" onClick={() => setQuery("")}>Limpar busca</button>}
        </div> : <div className={withStyles(viewStyles, "professional-patients-rows")}>
          {payload.patients.map(patient => <article key={patient.id} className={withStyles(viewStyles, "professional-patients-row")}>
            <div className={withStyles(viewStyles, "professional-patients-person")}>
              <PatientPhotoBadge id={patient.id} name={patient.displayName} available={photoIds.has(patient.id)}/>
              <div className={withStyles(viewStyles, "professional-patients-identity")}>
                <Link href={`/app/pacientes/${patient.id}`} className={withStyles(viewStyles, "professional-patients-name")}>{patient.displayName}</Link>
                <span className={withStyles(viewStyles, "professional-patients-status")}>Vínculo ativo</span>
                <small>Último registro: {lastActivity(patient.lastRecordedAt)}</small>
              </div>
            </div>
            <div className={withStyles(viewStyles, "professional-patients-frequency")}>
              <div><strong>{patient.recordsThisWeek} {patient.recordsThisWeek === 1 ? "registro" : "registros"}</strong><small>nos últimos 7 dias</small></div>
              <WeeklyBars counts={patient.dailyCounts} />
            </div>
            <div className={withStyles(viewStyles, "professional-patients-emotions")}>
              <span>Emoções mais frequentes</span>
              {patient.topEmotions.length ? <div className={withStyles(viewStyles, "professional-patients-emotion-icons")} aria-label="Emoções registradas nos últimos 30 dias">
                {patient.topEmotions.map(emotion => <span key={emotion.code} className={withStyles(viewStyles, `professional-patients-emotion professional-home-record-icon--${emotionTone(emotion.code)}`)} title={`${emotion.name}: ${emotion.count} ${emotion.count === 1 ? "registro" : "registros"}`} aria-label={`${emotion.name}, ${emotion.count} ${emotion.count === 1 ? "registro" : "registros"}`}>
                  <EmotionGlyph code={emotion.code} size={21} />
                </span>)}
              </div> : <small>Sem registros nos últimos 30 dias</small>}
            </div>
            <Link href={`/app/pacientes/${patient.id}`} className={withStyles(viewStyles, "professional-patients-view")}>Ver acompanhamento <ArrowRight size={17} aria-hidden="true" /></Link>
            <details className={withStyles(viewStyles, "professional-patients-options")}>
              <summary title={`Mais opções para ${patient.displayName}`} aria-label={`Mais opções para ${patient.displayName}`}><MoreVertical size={19} aria-hidden="true" /></summary>
              <div className={withStyles(viewStyles, "professional-patients-options-menu")}>
                <Link href={`/app/pacientes/${patient.id}`}>Abrir acompanhamento</Link>
                <button type="button" onClick={() => {void endRelationship(patient.relationshipId, patient.displayName);}}>Encerrar vínculo</button>
              </div>
            </details>
          </article>)}
        </div>)}
      </Resource>
      {payload && <footer className={withStyles(viewStyles, "professional-patients-footer")}>
        <span>Mostrando {start}–{end} de {total} {total === 1 ? "paciente" : "pacientes"}</span>
        <nav className={withStyles(viewStyles, "professional-patients-pagination")} aria-label="Paginação de pacientes">
          <button type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}><ArrowLeft size={15} aria-hidden="true" /> Anterior</button>
          <span aria-current="page">{Math.floor(offset / PAGE_SIZE) + 1}</span>
          <button type="button" disabled={end >= total} onClick={() => setOffset(offset + PAGE_SIZE)}>Próxima <ArrowRight size={15} aria-hidden="true" /></button>
        </nav>
      </footer>}
    </section>
    <p className={withStyles(viewStyles, "professional-patients-footnote")}>Os indicadores consideram apenas registros acessíveis conforme os vínculos e as permissões de histórico.</p>
    {confirmation.dialog}
  </div>;
}
