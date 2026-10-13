"use client";
import { PatientAnalytics } from "./analytics";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  Mail,
  Leaf,
  Palette,
  Plus,
  Search,
} from "lucide-react";
import { api } from "@/lib/api";
import type {
  User,
  Patient,
  Invitation,
  Subscription,
  Relationship,
} from "@/lib/types";
import { dateTime } from "@/lib/utils";
import { Button } from "./ui/button";
import {
  Card,
  Empty,
  ErrorText,
  Header,
  Message,
  Pager,
  Resource,
  Status,
  useConfirmDialog,
  useResource,
} from "./common";
import { Records } from "./patient";
import { ProfessionalPatientTools } from "./tools";
const dateOnly = (value: string) =>
  new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(new Date(value));
const historyAccessLabel = (value?: string | null) => {
  if (!value) return "Conforme consentimento";
  const date = new Date(value);
  return date.getUTCFullYear() <= 1 ? "Todo o histórico" : `Desde ${dateOnly(value)}`;
};
export function ProfessionalHome({ user }: { user: User }) {
  const sub = useResource<Subscription>("/subscriptions/me");
  return (
    <div className="professional-home-page">
      <Header
        eyebrow="ESPAÇO PROFISSIONAL"
        title={`Olá, ${user.displayName.split(" ")[0]}.`}
        description="Acesse rapidamente seus pacientes e os recursos mais usados no acompanhamento."
        action={
          <Button asChild>
            <Link href="/app/convites">
              <Plus />
              Convidar paciente
            </Link>
          </Button>
        }
      />
      <div className="professional-dashboard-layout">
        <section className="professional-dashboard-main" aria-labelledby="dashboard-patients-title">
          <div className="professional-dashboard-section-heading">
            <div>
              <div className="eyebrow">ACOMPANHAMENTO</div>
              <h2 id="dashboard-patients-title">Seus pacientes</h2>
              <p>Abra um acompanhamento para consultar registros, indicadores e ferramentas.</p>
            </div>
            <Link className="text-link" href="/app/pacientes">
              Ver todos <ArrowRight size={14} />
            </Link>
          </div>
          <div className="professional-patients-surface">
            <Patients compact />
          </div>
        </section>
        <aside className="professional-dashboard-side" aria-label="Atalhos e informações da conta">
          <section className="professional-dashboard-quick" aria-labelledby="dashboard-quick-title">
            <div className="professional-dashboard-section-heading compact">
              <div>
                <div className="eyebrow">ATALHOS</div>
                <h2 id="dashboard-quick-title">Ações frequentes</h2>
              </div>
            </div>
            <div className="quick-action-list">
              <Link href="/app/convites">
                <span><Mail size={18} aria-hidden="true" /></span>
                <div><strong>Gerenciar convites</strong><small>Acompanhar convites enviados e pendentes.</small></div>
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <Link href="/app/biblioteca">
                <span><Leaf size={18} aria-hidden="true" /></span>
                <div><strong>Biblioteca</strong><small>Consultar ferramentas disponíveis.</small></div>
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <Link href="/app/espaco">
                <span><Palette size={18} aria-hidden="true" /></span>
                <div><strong>Espaço profissional</strong><small>Revisar a experiência apresentada aos seus pacientes.</small></div>
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
            </div>
          </section>
          <section className="professional-plan-strip" aria-labelledby="dashboard-plan-title">
            <div className="professional-plan-strip-heading">
              <div>
                <div className="eyebrow">CONTA</div>
                <h2 id="dashboard-plan-title">Plano atual</h2>
              </div>
              <span className="badge">ACOLIRA</span>
            </div>
            <Resource {...sub} loadingVariant="content">
              {sub.data && (
                <div className="professional-plan-strip-body">
                  <div className="professional-plan-strip-status">
                    <strong>{sub.data.plan_name}</strong>
                    <Status value={sub.data.status} />
                  </div>
                  <p className="hint">
                    {sub.data.status === "TRIALING"
                      ? `Teste até ${dateTime(sub.data.trial_ends_at)}`
                      : sub.data.status === "BETA"
                        ? "Participação no programa Beta · até 4 pacientes"
                        : sub.data.current_period_end
                          ? `Período atual até ${dateTime(sub.data.current_period_end)}`
                          : "Consulte os recursos da sua assinatura."}
                  </p>
                  <Link className="text-link" href="/app/assinatura">
                    Ver plano e assinatura <ArrowRight size={14} />
                  </Link>
                </div>
              )}
            </Resource>
          </section>
        </aside>
      </div>
      <p className="hint dashboard-disclaimer">
        O acompanhamento apresenta informações descritivas. Não gera diagnósticos ou recomendações clínicas automáticas.
      </p>
    </div>
  );
}
export function Patients({ compact = false }: { compact?: boolean }) {
  const [offset, setOffset] = useState(0);
  return (
    <PatientPage
      key={offset}
      compact={compact}
      offset={offset}
      setOffset={setOffset}
    />
  );
}
function PatientPage({
  compact,
  offset,
  setOffset,
}: {
  compact: boolean;
  offset: number;
  setOffset: (n: number) => void;
}) {
  const data = useResource<Patient[]>(
    `/psychologist/patients?limit=${compact ? 5 : 20}&offset=${offset}`,
  );
  const [query, setQuery] = useState("");
  if (data.error)
    return (
      <div className="stack">
        <Message error>{data.error}</Message>
        <Link className="text-link" href="/app/conta">
          Conta e privacidade <ArrowRight size={14} aria-hidden="true" />
        </Link>
        <Button variant="outline" onClick={data.reload}>
          Tentar novamente
        </Button>
      </div>
    );
  return (
    <Resource {...data} loadingVariant="list">
      {!compact && (
        <div className="patient-list-toolbar">
          <label className="search patient-search">
            <span className="row">
              <Search size={15} aria-hidden="true" />
              Buscar nesta página
            </span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por nome"
            />
          </label>
          <p className="hint patient-page-count">
            {data.data?.length ?? 0} {(data.data?.length ?? 0) === 1 ? "paciente nesta página" : "pacientes nesta página"}
          </p>
        </div>
      )}
      {!data.data?.length ? (
        <Empty
          title="Ainda não há pacientes vinculados"
          action={
            <Button asChild variant="outline">
              <Link href="/app/convites">
                <Plus />
                Enviar convite
              </Link>
            </Button>
          }
        >
          Envie um convite para criar o primeiro vínculo de acompanhamento.
        </Empty>
      ) : (
        <div className="patient-list">
          {!data.data.some((p) => p.displayName.toLocaleLowerCase("pt-BR").includes(query.toLocaleLowerCase("pt-BR"))) && <Empty title="Nenhum paciente encontrado nesta página" action={<Button variant="outline" onClick={() => setQuery("")}>Limpar busca</Button>}>Tente outro nome ou consulte as outras páginas.</Empty>}
          {data.data
            .filter((x) =>
              x.displayName
                .toLocaleLowerCase("pt-BR")
                .includes(query.toLocaleLowerCase("pt-BR")),
            )
            .map((p) => (
              <Link
                href={`/app/pacientes/${p.id}`}
                key={p.id}
                className={`patient-row ${compact ? "is-compact" : ""}`}
              >
                <span className="avatar">
                  {p.displayName.slice(0, 2).toUpperCase()}
                </span>
                <div className="patient-row-copy">
                  <strong>{p.displayName}</strong>
                  <small>{compact ? "Abrir acompanhamento" : "Vínculo ativo"}</small>
                </div>
                {!compact && <span className="patient-row-action">Ver acompanhamento</span>}
                <ArrowRight size={18} aria-hidden="true" />
              </Link>
            ))}
        </div>
      )}
      {!compact && (
        <Pager
          offset={offset}
          count={data.data?.length || 0}
          onChange={setOffset}
        />
      )}
    </Resource>
  );
}
export function Invitations() {
  const [offset, setOffset] = useState(0),
    [revision, setRevision] = useState(0),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setError("");
    try {
      await api("/invitations", "POST", {
        email: new FormData(form).get("email"),
      });
      setMessage("Convite criado e encaminhado para envio por e-mail.");
      form.reset();
      setRevision((x) => x + 1);
    } catch (e) {
      setError(ErrorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Header
        eyebrow="CUIDADO COMPARTILHADO"
        title="Convites"
        description="O próximo passo começa com um convite."
      />
      <div className="grid-two">
        <Card>
          <InviteList
            key={`${offset}-${revision}`}
            offset={offset}
            setOffset={setOffset}
          />
        </Card>
        <Card>
          <h2>Convidar paciente</h2>
          <p className="hint invite-form-hint">
            Use o e-mail da pessoa que você acompanha. O vínculo depende da
            aceitação do convite.
          </p>
          <form onSubmit={submit} className="stack">
            <label>
              E-mail do paciente
              <input
                type="email"
                name="email"
                required
                placeholder="paciente@exemplo.com"
              />
            </label>
            <Button disabled={busy} type="submit">
              <Mail />
              {busy ? "Enviando…" : "Enviar convite"}
            </Button>
            {message && <Message>{message}</Message>}
            {error && <Message error>{error}</Message>}
          </form>
        </Card>
      </div>
    </>
  );
}
function InviteList({
  offset,
  setOffset,
}: {
  offset: number;
  setOffset: (n: number) => void;
}) {
  const data = useResource<Invitation[]>(
      `/invitations?limit=20&offset=${offset}`,
    ),
    [error, setError] = useState("");
  const confirmation = useConfirmDialog();
  async function cancel(id: string) {
    if (!(await confirmation.confirm({
      title: "Cancelar convite?",
      description: "O link deste convite deixará de poder ser utilizado.",
      confirmLabel: "Cancelar convite",
      destructive: true,
    }))) return;
    try {
      await api("/invitations/" + id, "DELETE");
      data.reload();
    } catch (e) {
      setError(ErrorText(e));
    }
  }
  return (
    <>
    <Resource {...data} loadingVariant="list">
      {error && <Message error>{error}</Message>}
      {!data.data?.length ? (
        <Empty title="Nenhum convite nesta página">
          Os convites enviados e seus status aparecerão aqui.
        </Empty>
      ) : (
        data.data.map((i) => (
          <article className="entry" key={i.id}>
            <div className="row spread">
              <strong>{i.email}</strong>
              <Status value={i.status} />
            </div>
            <small>{dateTime(i.createdAt)}</small>
            {i.status === "PENDING" && (
              <div>
                <Button variant="ghost" size="sm" onClick={() => cancel(i.id)}>
                  Cancelar convite
                </Button>
              </div>
            )}
          </article>
        ))
      )}
      <Pager
        offset={offset}
        count={data.data?.length || 0}
        onChange={setOffset}
      />
    </Resource>
    {confirmation.dialog}
    </>
  );
}
export function PatientDetail({ id }: { id: string }) {
  const [tab, setTab] = useState("registros");
  const patients = useResource<Patient[]>("/psychologist/patients?limit=100&offset=0");
  const patient = patients.data?.find((item) => item.id === id) ?? null;
  const relationship = useResource<Relationship>(patient ? `/relationships/${patient.relationshipId}` : null);
  const initials = patient?.displayName.slice(0, 2).toUpperCase() || "PA";
  return (
    <div className="patient-detail-page">
      <Link href="/app/pacientes" className="text-link patient-detail-back">
        <ArrowRight className="back-icon" size={14} aria-hidden="true" /> Voltar aos pacientes
      </Link>
      <Header
        eyebrow="PACIENTE"
        title={patient?.displayName || "Acompanhamento"}
        description="Consulte registros, indicadores e recursos disponíveis neste vínculo."
      />
      <section className="patient-detail-context" aria-label="Contexto do vínculo">
        <div className="patient-detail-identity">
          <span className="avatar patient-detail-avatar" aria-hidden="true">{initials}</span>
          <div className="patient-detail-identity-copy">
            <span className="patient-detail-identity-label">VÍNCULO</span>
            <div className="patient-detail-identity-line">
              <strong>{patient?.displayName || (patients.loading ? "Carregando paciente…" : "Paciente")}</strong>
              {patient && <Status value={relationship.data?.status || "ACTIVE"} />}
            </div>
          </div>
        </div>
        <div className="patient-detail-meta">
          <div>
            <span>Acompanhamento</span>
            <strong>{relationship.data?.startedAt ? `Desde ${dateOnly(relationship.data.startedAt)}` : "Vínculo ativo"}</strong>
          </div>
          <div>
            <span>Histórico disponível</span>
            <strong>{historyAccessLabel(relationship.data?.historyAccessFrom)}</strong>
          </div>
        </div>
      </section>
      {patients.error && <Message error>{patients.error}</Message>}
      {relationship.error && patient && <Message error>{relationship.error}</Message>}
      <div
        className="tabs patient-detail-tabs"
        role="tablist"
        aria-label="Seções do acompanhamento"
      >
        {[
          ["registros", "Histórico"],
          ["analytics", "Indicadores"],
          ["ferramentas", "Ferramentas"],
        ].map(([v, label]) => (
          <Button
            key={v}
            id={`patient-tab-${v}`}
            variant="ghost"
            className={tab === v ? "tab-active" : ""}
            onClick={() => setTab(v)}
            onKeyDown={(event) => {
              if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
              const tabs = Array.from(
                event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button[role="tab"]') ?? [],
              );
              const currentIndex = tabs.findIndex((item) => item === event.currentTarget);
              if (currentIndex < 0 || !tabs.length) return;
              event.preventDefault();
              const nextIndex = event.key === "Home"
                ? 0
                : event.key === "End"
                  ? tabs.length - 1
                  : event.key === "ArrowRight"
                    ? (currentIndex + 1) % tabs.length
                    : (currentIndex - 1 + tabs.length) % tabs.length;
              tabs[nextIndex]?.focus();
              tabs[nextIndex]?.click();
            }}
            role="tab"
            aria-selected={tab === v}
            aria-controls={`patient-panel-${v}`}
            tabIndex={tab === v ? 0 : -1}
          >
            {label}
          </Button>
        ))}
      </div>
      <section
        className="patient-detail-content"
        id={`patient-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`patient-tab-${tab}`}
      >
        {tab === "registros" ? (
          <div className="patient-detail-records">
            <div className="patient-detail-section-heading">
              <div>
                <div className="eyebrow">HISTÓRICO EMOCIONAL</div>
                <h2>Registros compartilhados</h2>
                <p>Somente registros disponíveis pelas regras do vínculo e de histórico.</p>
              </div>
            </div>
            <Records patientId={id} />
          </div>
        ) : tab === "analytics" ? (
          <PatientAnalytics id={id} />
        ) : (
          <ProfessionalPatientTools patientId={id} />
        )}
      </section>
    </div>
  );
}
