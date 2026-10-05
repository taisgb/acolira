"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  Users,
  Mail,
  Leaf,
  Plus,
  Search,
  Download,
} from "lucide-react";
import { api, download } from "@/lib/api";
import type {
  User,
  Patient,
  Invitation,
  Subscription,
  Analytics,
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
  useResource,
} from "./common";
import { Records, SessionItems } from "./patient";
import { ProfessionalPatientTools } from "./tools";
export function ProfessionalHome({ user }: { user: User }) {
  const sub = useResource<Subscription>("/subscriptions/me");
  return (
    <>
      <Header
        eyebrow="ESPAÇO PROFISSIONAL"
        title={`Olá, ${user.displayName.split(" ")[0]}.`}
        description="Um olhar atento para o que acontece entre as sessões."
        action={
          <Button asChild>
            <Link href="/app/convites">
              <Plus />
              Convidar paciente
            </Link>
          </Button>
        }
      />
      <div className="grid-two">
        <div className="stack">
          <section className="welcome-card">
            <Leaf />
            <div className="eyebrow">CUIDADO COM CONTINUIDADE</div>
            <h2>Cada registro abre espaço para uma nova conversa.</h2>
            <p>
              Acompanhe os relatos compartilhados pelos seus pacientes, no tempo
              de cada pessoa.
            </p>
            <Button asChild variant="outline">
              <Link href="/app/pacientes">
                Acompanhar pacientes
                <ArrowRight />
              </Link>
            </Button>
          </section>
          <Card>
            <div className="card-title">
              <h2>Seus pacientes</h2>
              <Users size={18} />
            </div>
            <Patients compact />
          </Card>
        </div>
        <div className="stack">
          <Card>
            <div className="card-title">
              <h2>Seu plano</h2>
              <span className="badge">ACOLIRA</span>
            </div>
            <Resource {...sub}>
              {sub.data && (
                <>
                  <h2>{sub.data.plan_name}</h2>
                  <div style={{ margin: "12px 0" }}>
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
                  <div className="divider" />
                  <Link className="text-link" href="/app/assinatura">
                    Gerenciar assinatura →
                  </Link>
                </>
              )}
            </Resource>
          </Card>
          <Card>
            <Mail size={22} color="#8b9c78" />
            <h3 style={{ margin: "14px 0 8px" }}>Comece com um convite</h3>
            <p className="hint">
              O vínculo começa quando o paciente aceita o convite. Registros
              anteriores dependem de consentimento.
            </p>
            <div className="divider" />
            <Link className="text-link" href="/app/convites">
              Ver meus convites →
            </Link>
          </Card>
          <p className="hint">
            O acompanhamento apresenta informações descritivas. Não gera
            diagnósticos ou recomendações clínicas automáticas.
          </p>
        </div>
      </div>
    </>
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
          Conta e privacidade →
        </Link>
        <Button variant="outline" onClick={data.reload}>
          Tentar novamente
        </Button>
      </div>
    );
  return (
    <Resource {...data}>
      {!compact && (
        <label className="search">
          <span className="row">
            <Search size={15} />
            Buscar nesta página
          </span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nome do paciente"
          />
        </label>
      )}
      {!data.data?.length ? (
        <Empty
          title="O acompanhamento começa aqui"
          action={
            <Button asChild variant="outline">
              <Link href="/app/convites">
                <Plus />
                Enviar convite
              </Link>
            </Button>
          }
        >
          Convide seu primeiro paciente para começar a acompanhar seus
          registros.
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
                className="patient-row"
              >
                <span className="avatar">
                  {p.displayName.slice(0, 2).toUpperCase()}
                </span>
                <div>
                  <strong>{p.displayName}</strong>
                  <small>Vínculo ativo · Ver acompanhamento</small>
                </div>
                <ArrowRight size={18} />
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
          <p className="hint" style={{ margin: "10px 0 20px" }}>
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
  async function cancel(id: string) {
    if (!window.confirm("Cancelar este convite?")) return;
    try {
      await api("/invitations/" + id, "DELETE");
      data.reload();
    } catch (e) {
      setError(ErrorText(e));
    }
  }
  return (
    <Resource {...data}>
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
  );
}
export function PatientDetail({ id }: { id: string }) {
  const [tab, setTab] = useState("registros");
  return (
    <>
      <Link href="/app/pacientes" className="text-link">
        ← Voltar aos pacientes
      </Link>
      <Header
        eyebrow="ACOMPANHAMENTO"
        title="Um olhar para esta jornada"
        description="Somente conteúdos autorizados pelo vínculo e pelas regras de histórico."
      />
      <div className="tabs">
        {[
          ["registros", "Registros emocionais"],
          ["sessao", "Próxima sessão"],
          ["analytics", "Indicadores"],
          ["ferramentas", "Ferramentas"],
        ].map(([v, label]) => (
          <Button
            key={v}
            variant={tab === v ? "default" : "ghost"}
            onClick={() => setTab(v)}
            aria-pressed={tab === v}
          >
            {label}
          </Button>
        ))}
      </div>
      {tab === "registros" ? (
        <Card>
          <Records patientId={id} />
        </Card>
      ) : tab === "sessao" ? (
        <SessionItems patientId={id} />
      ) : tab === "analytics" ? (
        <PatientAnalytics id={id} />
      ) : (
        <ProfessionalPatientTools patientId={id} />
      )}
    </>
  );
}
function PatientAnalytics({ id }: { id: string }) {
  const [range, setRange] = useState(() => {
      const end = new Date();
      end.setUTCHours(0, 0, 0, 0);
      const start = new Date(end);
      start.setUTCDate(start.getUTCDate() - 30);
      return {
        from: start.toISOString().slice(0, 10),
        to: end.toISOString().slice(0, 10),
      };
    }),
    [advanced, setAdvanced] = useState(false),
    [error, setError] = useState("");
  const ent = useResource<Record<string, boolean | number>>(
    "/subscriptions/me/entitlements",
  );
  const query = new URLSearchParams(range).toString();
  async function pdf() {
    try {
      await download(
        `/psychologist/patients/${id}/reports.pdf?${query}`,
        "acolira-acompanhamento.pdf",
      );
    } catch (e) {
      setError(ErrorText(e));
    }
  }
  return (
    <div className="stack">
      <Card>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            setRange({
              from: String(data.get("from")),
              to: String(data.get("to")),
            });
          }}
        >
          <label>
            Início (UTC)
            <input type="date" name="from" defaultValue={range.from} required />
          </label>
          <label>
            Fim exclusivo (UTC)
            <input type="date" name="to" defaultValue={range.to} required />
          </label>
          <Button type="submit">Aplicar período</Button>
          {ent.data?.ADVANCED_ANALYTICS === true && (
            <Button
              variant="outline"
              onClick={() => setAdvanced(!advanced)}
              type="button"
            >
              {advanced ? "Indicadores básicos" : "Indicadores avançados"}
            </Button>
          )}
          {ent.data?.PDF_REPORTS === true && (
            <Button variant="outline" onClick={pdf} type="button">
              <Download />
              PDF
            </Button>
          )}
        </form>
        <p className="hint" style={{ marginTop: 12 }}>
          Até 90 dias. Inclui a data inicial e exclui a final, em UTC. Dias sem
          registro não têm intensidade zero.
        </p>
      </Card>
      {error && <Message error>{error}</Message>}
      <AnalyticsResult
        key={query + advanced}
        path={`/psychologist/patients/${id}/analytics/${advanced ? "advanced" : "summary"}?${query}`}
      />
    </div>
  );
}
function AnalyticsResult({ path }: { path: string }) {
  const data = useResource<Analytics>(path);
  const v = data.data;
  return (
    <Resource {...data}>
      {v && (
        <>
          {(!v.window.historyComplete || !v.window.periodComplete) && (
            <Message>
              O período contém histórico parcial ou dias ainda em andamento.
              Interprete apenas os registros disponíveis.
            </Message>
          )}
          <div className="stats">
            <Card className="stat">
              <span className="stat-label">Registros no período</span>
              <strong>{v.summary.recordCount}</strong>
            </Card>
            <Card className="stat">
              <span className="stat-label">Dias com registros</span>
              <strong>{v.summary.daysWithRecords}</strong>
            </Card>
            <Card className="stat">
              <span className="stat-label">Intensidade média</span>
              <strong>{v.summary.meanIntensity?.toFixed(1) ?? "—"}</strong>
              <small>Escala de 1 a 5</small>
            </Card>
          </div>
          <Card>
            <h2>Distribuição das emoções</h2>
            {v.summary.dataStatus === "INSUFFICIENT_DATA" ? (
              <Empty title="Dados insuficientes">
                Ainda não há registros suficientes neste período.
              </Empty>
            ) : (
              v.summary.frequencies.map((f) => (
                <div className="bar-row" key={f.emotionId}>
                  <div className="row spread">
                    <span>{f.name}</span>
                    <small>
                      {f.count} registros · {f.percentage.toFixed(1)}%
                    </small>
                  </div>
                  <div className="bar-track">
                    <div style={{ width: `${f.percentage}%` }} />
                  </div>
                </div>
              ))
            )}
            {v.variability && (
              <p style={{ marginTop: 20 }}>
                Variabilidade da intensidade (desvio-padrão populacional):{" "}
                {v.variability.intensityStandardDeviation?.toFixed(2) ??
                  "Dados insuficientes"}
              </p>
            )}
            {v.comparison && (
              <p style={{ marginTop: 12 }}>
                {v.comparison.status === "COMPARABLE"
                  ? `Comparação com período anterior de mesma duração: ${v.comparison.recordCountDelta} registros; diferença da média de intensidade ${v.comparison.meanIntensityDelta?.toFixed(2)}.`
                  : "Comparação indisponível: dados insuficientes ou período incompleto."}
              </p>
            )}
            <div className="divider" />
            <p className="hint">
              Indicadores estritamente descritivos, calculados pela API sobre os
              registros autorizados. Não representam diagnóstico, risco ou
              avaliação clínica.
            </p>
          </Card>
        </>
      )}
    </Resource>
  );
}
