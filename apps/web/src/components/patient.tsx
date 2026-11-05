"use client";
import { EmotionFace } from "./emotion-face";
import { EmotionExplanation } from "./emotion-explanation";
import { EmotionGlyph } from "./emotion-glyph";
import { emotionColors } from "@/lib/emotion-colors";
import { PatientProfessionalIdentity } from "./patient-professional-identity";
import { ContextCategories, RecordContextCategories, contextLabels } from "./context-categories";
import { PatientHomeGoals } from "./care-goals";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ToolAssignment, ToolSession } from "@/lib/types";
import { AudioRecorder } from "./audio-recorder";
import { authenticatedAudioBlobUrl } from "@/lib/api";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  Leaf,
  Plus,
  NotebookPen,
  Mic,
  Activity,
  CalendarDays,
  Play,
  Trash2,
  Pencil,
  MoreHorizontal,
  BriefcaseBusiness, CalendarRange, Heart, HeartPulse, BookOpen, Moon, Sun, UsersRound, Tag, SlidersHorizontal, RotateCcw, Ellipsis,
} from "lucide-react";
import { v7 as uuid } from "uuid";
import { api, ApiError, request } from "@/lib/api";
import { patientProfessionalSpaceContext } from "@/lib/professional-space";
import { dateTime } from "@/lib/utils";
import type { PsychoeducationResult } from "@/lib/psychoeducation";
import type {
  User,
  Emotion,
  RecordItem,
  SessionItem,
  Relationship,
  PatientProfessionalSpace,
} from "@/lib/types";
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
const intensityLabels: Record<number, string> = {
  1: "Leve",
  2: "Baixa",
  3: "Moderada",
  4: "Forte",
  5: "Muito forte",
};
export function EmotionForm({ onSaved }: { onSaved: () => void }) {
  const emotions = useResource<Emotion[]>("/emotions");
  const [explanations, setExplanations] = useState<PsychoeducationResult | null>(null);
  useEffect(() => {
    let active = true;
    void api<PsychoeducationResult>("/emotions/psychoeducation")
      .then(result => { if (active && result.enabled) setExplanations(result); })
      .catch(() => { /* Optional content must never block emotional registration. */ });
    return () => { active = false; };
  }, []);

  const [selected, setSelected] = useState("");
  const [variant, setVariant] = useState("");
  const [intensity, setIntensity] = useState(3);
  const [context, setContext] = useState("");
  const [contextTags,setContextTags]=useState<string[]>([]);
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(false);
  const attempt = useRef<{ body: unknown } | null>(null);
  const lock = useRef(false);
  const emotion = emotions.data?.find((item) => item.id === selected);
  const variantName = emotion?.variants.find((item) => item.id === variant)?.name;
  const mainExplanation = explanations?.entries.find(entry => entry.kind === "MAIN_EMOTION" && entry.emotionId === selected);
  const variantExplanation = explanations?.entries.find(entry => entry.kind === "VARIANT" && entry.emotionId === selected && entry.variantId === variant);

  const needsDetail = !!emotion?.variants.length;
  const steps = ["Emoção", ...(emotion?.variants.length === 0 ? [] : ["Detalhar emoção"]), "Intensidade", "Contexto", "Confirmar"];
  const current = steps[step] ?? "Confirmar";

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if ((current === "Detalhar emoção" || current === "Confirmar") && needsDetail && !variantName) {
      setError("Escolha uma subemoção para continuar.");
      return;
    }
    if (current !== "Confirmar") {
      if (current === "Contexto" && contextTags.length < 1) {
        setError("Selecione pelo menos uma categoria para continuar.");
        return;
      }
      setError("");
      if (selected) setStep((value) => value + 1);
      return;
    }
    if (!selected || lock.current) return;
    if (contextTags.length < 1 || contextTags.length > 4) { setError("Selecione de 1 a 4 categorias."); return; }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      attempt.current ??= {
        body: {
          clientGeneratedId: uuid(),
          emotionId: selected,
          emotionVariantId: variant || null,
          intensity,
          occurredAt: new Date().toISOString(),
          context: context.trim() || null, contextTags,
        },
      };
      setPending(true);
      await api("/emotional-records", "POST", attempt.current.body);
      attempt.current = null;
      setPending(false);
      onSaved();
    } catch (cause) {
      if (cause instanceof ApiError && [400, 403, 422].includes(cause.status)) {
        attempt.current = null;
        setPending(false);
      }
      setError(ErrorText(cause));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <Resource {...emotions} loadingVariant="form">
      <form onSubmit={submit} className="stack emotion-flow">
        <div className="emotion-flow-progress" role="status" aria-live="polite">
          <span>Etapa {step + 1} de {steps.length}</span>
          <strong>{current}</strong>
        </div>
        <progress className="emotion-progress" aria-label="Progresso do registro" value={step + 1} max={steps.length} />

        <fieldset disabled={busy || pending} className="emotion-flow-step">
          <legend className="sr-only">{current}</legend>

          {current === "Emoção" && (
            <>
              <div className="patient-step-heading">
                <h2>Qual emoção está mais presente agora?</h2>
                <p className="hint">Escolha a que mais se aproxima do que você percebe neste momento.</p>
              </div>
              <div className="emotion-grid">
                {emotions.data?.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="emotion-choice"
                    aria-label={item.name}
                    style={selected === item.id ? { borderColor: "var(--primary)" } : undefined}
                    aria-pressed={selected === item.id}
                    onClick={() => {
                      setSelected(item.id);
                      setVariant("");
                    }}
                  >
                    <span className="emotion-choice-icon" style={{ backgroundColor: emotionColors(item.code).background, color: emotionColors(item.code).foreground }}><EmotionFace code={item.code} selected={selected === item.id} /></span>
                    <span>{item.name}</span>
                  </button>
                ))}
              </div>
              <EmotionExplanation key={selected} definition={mainExplanation} faceCode={emotion?.code} />
            </>
          )}

          {current === "Detalhar emoção" && emotion && (
            <div className="emotion-variant-panel">
              <div className="patient-step-heading">
                <div className="emotion-review-row">
                  <span>Emoção escolhida</span>
                  <strong style={{ color: emotionColors(emotion.code).foreground }}><EmotionGlyph code={emotion.code} /> {emotion.name}</strong>
                </div>
                <h2>Qual palavra descreve melhor essa emoção?</h2>
                <p className="hint">Escolha uma subemoção para continuar.</p>
              </div>
              <div className="emotion-variant-grid" role="group" aria-label={`Variações de ${emotion.name}`}>
                {emotion.variants.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="emotion-variant-choice"
                    aria-pressed={variant === item.id}
                    onClick={() => { setVariant(item.id); setError(""); }}
                  >
                    {item.name}
                  </button>
                ))}
              </div>
              <EmotionExplanation key={variant} definition={variantExplanation} faceCode={emotion.code} />
            </div>
          )}

          {current === "Intensidade" && (
            <>
              <div className="patient-step-heading">
                <h2>Com que intensidade você sente isso?</h2>
                <p className="hint">Não existe resposta certa. Marque a intensidade percebida agora.</p>
              </div>
              <div className="intensity" aria-label="Escolha a intensidade">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-label={`Intensidade ${n} de 5`}
                    aria-pressed={intensity === n}
                    onClick={() => setIntensity(n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <div className="intensity-selected" aria-live="polite">
                <strong>{intensityLabels[intensity]}</strong>
                <span>{intensity}/5</span>
              </div>
              <div className="intensity-labels"><span>Menos intensa</span><span>Mais intensa</span></div>
            </>
          )}

          {current === "Contexto" && (
            <div className="patient-step-field patient-step-field--context">
              <div className="patient-step-heading">
                <h2>Quer registrar o que estava acontecendo?</h2>
                <p className="hint" id="patient-context-description">O texto é opcional. Se preenchido, será compartilhado com quem acompanha você.</p>
              </div>
              <div className="patient-context-input-wrap">
                <Pencil size={17} className="patient-context-input-icon" aria-hidden="true" />
                <label className="sr-only" htmlFor="patient-context-description-input">O que estava acontecendo? (opcional)</label>
                <textarea
                  id="patient-context-description-input"
                  aria-describedby="patient-context-description patient-context-counter"
                  name="context"
                  value={context}
                  onChange={(e) => setContext(e.target.value)}
                  maxLength={4000}
                  placeholder="O que estava acontecendo?"
                />
              </div>
              <p id="patient-context-counter" className="patient-context-character-counter">{context.length}/4000 caracteres</p>
              <ContextCategories tags={contextTags} onTags={setContextTags} appearance="record" />
            </div>
          )}

          {current === "Confirmar" && (
            <div className="emotion-review">
              <div className="patient-step-heading">
                <h2>Revise antes de salvar</h2>
                <p className="hint">Se precisar, volte uma etapa e ajuste o registro.</p>
              </div>
              <div className="emotion-review-row">
                <span>Emoção</span>
                <strong>{emotion?.name}{variantName ? ` · ${variantName}` : ""}</strong>
              </div>
              <div className="emotion-review-row">
                <span>Intensidade</span>
                <strong>{intensityLabels[intensity]} · {intensity}/5</strong>
              </div>
              <div className="emotion-review-row">
                <span>Áreas</span>
                <strong>{contextTags.map((tag) => contextLabels[tag] ?? tag).join(", ")}</strong>
              </div>
              <p className="hint">O texto e as categorias deste registro estarão disponíveis para quem acompanha você, conforme o vínculo ativo.</p>
              {context && (
                <div className="emotion-review-context">
                  <span>Contexto</span>
                  <p>{context}</p>
                </div>
              )}
            </div>
          )}
        </fieldset>

        <div className="row spread emotion-flow-actions">
          <Button
            type="button"
            variant="outline"
            disabled={step === 0 || busy || pending}
            onClick={() => {
              setError("");
              setStep((value) => value - 1);
            }}
          >
            Voltar
          </Button>
          <Button type="submit" disabled={!selected || busy || pending || (current === "Detalhar emoção" && !variantName)}>
            {busy ? "Salvando…" : current === "Confirmar" ? pending ? "Tentar salvar novamente" : "Salvar registro" : "Continuar"}
            {current !== "Confirmar" && <ArrowRight />}
          </Button>
        </div>
        {error && <Message error>{error}</Message>}
      </form>
    </Resource>
  );
}
export function EmotionalRecordPage() {
  const [saved, setSaved] = useState(false);
  return (
    <div className="patient-focus-page">
      <Header eyebrow="UM MOMENTO PARA VOCÊ" title="Registrar emoção" description="Um passo de cada vez." />
      <Card className="emotion-flow-card">
        {saved ? (
          <div className="stack record-success">
            <Message>Registro salvo.</Message>
            <div className="row">
              <Button asChild><Link href="/app">Voltar para Hoje</Link></Button>
              <Button asChild variant="outline"><Link href="/app/historico">Ver histórico</Link></Button>
            </div>
          </div>
        ) : (
          <EmotionForm onSaved={() => setSaved(true)} />
        )}
      </Card>
    </div>
  );
}
export function PatientHome({ user }: { user: User }) {
  const professionalSpaceContext = patientProfessionalSpaceContext(
    typeof window === "undefined" ? null : window.location.hostname,
    process.env.NEXT_PUBLIC_SPACE_DOMAIN || "acolira.com.br",
  );
  const professionalSpace = useResource<PatientProfessionalSpace | null>(professionalSpaceContext.dataPath);

  return (
    <div className="patient-home-page patient-premium-home">
      {professionalSpace.data && (
        <PatientProfessionalIdentity space={professionalSpace.data} logoUrl={`/api/backend${professionalSpaceContext.logoPath}`} featured />
      )}

      <Header
        eyebrow="HOJE"
        title={`Olá, ${user.displayName.split(" ")[0]}.`}
        description="Como está sendo o seu dia? Reserve um instante para perceber."
      />

      <section className="patient-today-layout" aria-label="Ações de hoje">
        <Card className="patient-checkin-card">
          <div className="patient-primary-icon" aria-hidden="true"><Activity size={21} /></div>
          <div className="eyebrow">REGISTRO EMOCIONAL</div>
          <h2>Como você se sente agora?</h2>
          <p className="hint">Registre a emoção mais presente e, se quiser, detalhe como ela aparece para você.</p>
          <Button asChild>
            <Link href="/app/registro">Registrar emoção <ArrowRight /></Link>
          </Button>
        </Card>

        <nav className="patient-home-quick-list" aria-label="Outros acessos de hoje">
          <Link href="/app/sessao" className="patient-home-quick-row">
            <span className="patient-quick-link-icon" aria-hidden="true"><NotebookPen size={19} /></span>
            <span className="patient-home-quick-copy">
              <span className="eyebrow">PRÓXIMA SESSÃO</span>
              <strong>Algo que você não quer esquecer?</strong>
              <small>Guarde um assunto para conversar depois.</small>
            </span>
            <ArrowRight size={17} aria-hidden="true" />
          </Link>

          <Link href="/app/ferramentas" className="patient-home-quick-row">
            <span className="patient-quick-link-icon" aria-hidden="true"><Leaf size={19} /></span>
            <span className="patient-home-quick-copy">
              <span className="eyebrow">CUIDADO ENTRE SESSÕES</span>
              <strong>Ferramentas</strong>
              <small>Práticas e atividades disponíveis para você.</small>
            </span>
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </nav>
      </section>

      <section className="patient-home-section patient-recent-section patient-recent-block" aria-labelledby="patient-recent-title">
        <div className="patient-section-heading">
          <div>
            <div className="eyebrow">HISTÓRICO</div>
            <h2 id="patient-recent-title">Seus últimos registros</h2>
          </div>
          <Link href="/app/historico" className="text-link patient-section-link">
            Ver histórico <ArrowRight size={14} />
          </Link>
        </div>
        <Records compact />
      </section>

      <PatientHomeGoals />
    </div>
  );
}
const historyCategoryIcons: Record<string, typeof Tag> = {
  WORK: BriefcaseBusiness,
  RELATIONSHIPS: Heart,
  FAMILY: UsersRound,
  HEALTH: HeartPulse,
  SLEEP: Moon,
  STUDY: BookOpen,
  LEISURE: Sun,
  OTHER: Ellipsis,
};

export function Records({
  patientId,
  compact = false,
  history = false,
}: {
  patientId?: string;
  compact?: boolean;
  history?: boolean;
}) {
  const [offset, setOffset] = useState(0);
  return (
    <RecordPage
      key={history ? "patient-history" : offset}
      patientId={patientId}
      compact={compact}
      history={history}
      offset={offset}
      setOffset={setOffset}
    />
  );
}
function RecordPage({
  patientId,
  compact,
  history,
  offset,
  setOffset,
}: {
  patientId?: string;
  compact: boolean;
  history: boolean;
  offset: number;
  setOffset: (v: number) => void;
}) {
  const [period, setPeriod] = useState("30");
  const [emotionFilter, setEmotionFilter] = useState("");
  const [contextFilter, setContextFilter] = useState("");
  const [intensityFilter, setIntensityFilter] = useState("");
  const from = useMemo(() => {
    if (!history || period === "all") return null;
    const days = Number(period);
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - days + 1);
    return start.toISOString();
  }, [history, period]);
  const query = new URLSearchParams({limit: String(compact ? 3 : 20),offset: String(offset)});
  if (history && from) query.set("from", from);
  if (history && emotionFilter) query.set("emotionId", emotionFilter);
  if (history && contextFilter) query.set("contextTag", contextFilter);
  if (history && intensityFilter) query.set("intensity", intensityFilter);
  const result = useResource<RecordItem[]>(
    (patientId ? `/psychologist/patients/${patientId}` : "") +
      `/emotional-records?${query.toString()}`,
  );
  const emotions = useResource<Emotion[]>("/emotions/history");
  const assignments = useResource<ToolAssignment[]>(!patientId ? "/me/tool-assignments?limit=100&offset=0" : null);
  const thoughtAssignment = assignments.data?.find(a => a.toolCode === "TCC-001" && a.status === "ACTIVE" && Date.parse(a.availableFrom) <= Date.now());
  const router = useRouter();
  const [starting, setStarting] = useState("");
  async function startThought(recordId: string) {
    if (!thoughtAssignment || starting) return;
    setStarting(recordId); setError("");
    try { const session = await api<ToolSession>("/tool-sessions", "POST", { toolVersionId: thoughtAssignment.toolVersionId, assignmentId: thoughtAssignment.id, sourceEmotionalRecordId: recordId }, { "idempotency-key": uuid() }); router.push(`/app/ferramentas/sessoes/${session.id}`); }
    catch (e) { setError(ErrorText(e)); } finally { setStarting(""); }
  }
  const [error, setError] = useState(""), [editing, setEditing] = useState<RecordItem | null>(null), [saving, setSaving] = useState(false);
  const confirmation = useConfirmDialog();
  async function update(record: RecordItem, e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (!fd.get("emotionVariantId") && (fd.get("emotionId") !== record.emotionId || record.emotionVariantId !== null)) { setError("Escolha a palavra que descreve melhor a emoção."); return; }
    if (fd.getAll("contextTags").length < 1) { setError("Selecione pelo menos uma categoria."); return; }
    setSaving(true); setError("");
    try {
      await api(`/emotional-records/${record.id}`, "PATCH", {
        operationId: uuid(),
        expectedVersion: record.version,
        emotionId: String(fd.get("emotionId")),
        emotionVariantId: String(fd.get("emotionVariantId") || "") || null,
        intensity: Number(fd.get("intensity")),
        context: String(fd.get("context") || "") || null,
        contextTags: fd.getAll("contextTags").map(String),
        contextAnalysisAllowed: true,
      });
      setEditing(null); result.reload();
    } catch (e) { setError(ErrorText(e)); }
    finally { setSaving(false); }
  }
  async function remove(record: RecordItem) {
    if (!(await confirmation.confirm({
      title: "Excluir registro?",
      description: "Este registro será removido do seu histórico. Esta ação não pode ser desfeita.",
      confirmLabel: "Excluir registro",
      destructive: true,
    }))) return;
    try {
      await api(
        `/emotional-records/${record.id}?expectedVersion=${record.version}`,
        "DELETE",
      );
      result.reload();
    } catch (e) {
      setError(ErrorText(e));
    }
  }
  const hasHistoryFilters = period !== "30" || !!emotionFilter || !!contextFilter || !!intensityFilter;
  function updateHistoryFilter(change: () => void) {
    change();
    setOffset(0);
  }
  function resetHistoryFilters() {
    updateHistoryFilter(() => {
      setPeriod("30");
      setEmotionFilter("");
      setContextFilter("");
      setIntensityFilter("");
    });
  }
  return (
    <>
    {history && <div className="patient-history-filters" role="group" aria-label="Filtrar registros do histórico">
      <label className="patient-history-filter">
        <CalendarRange size={18} aria-hidden="true" />
        <span><strong>Período</strong><select value={period} onChange={event => updateHistoryFilter(() => setPeriod(event.target.value))}>
          <option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option><option value="90">Últimos 90 dias</option><option value="all">Todo o período</option>
        </select></span>
      </label>
      <label className="patient-history-filter">
        <Activity size={18} aria-hidden="true" />
        <span><strong>Emoção</strong><select value={emotionFilter} onChange={event => updateHistoryFilter(() => setEmotionFilter(event.target.value))}>
          <option value="">Todas</option>{emotions.data?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></span>
      </label>
      <label className="patient-history-filter">
        <Tag size={18} aria-hidden="true" />
        <span><strong>Contexto</strong><select value={contextFilter} onChange={event => updateHistoryFilter(() => setContextFilter(event.target.value))}>
          <option value="">Todos</option>{Object.entries(contextLabels).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </select></span>
      </label>
      <label className="patient-history-filter">
        <SlidersHorizontal size={18} aria-hidden="true" />
        <span><strong>Intensidade</strong><select value={intensityFilter} onChange={event => updateHistoryFilter(() => setIntensityFilter(event.target.value))}>
          <option value="">Todas</option>{[1,2,3,4,5].map(value => <option key={value} value={value}>{intensityLabels[value]} ({value}/5)</option>)}
        </select></span>
      </label>
      <button type="button" className="patient-history-clear" onClick={resetHistoryFilters} disabled={!hasHistoryFilters}>
        <RotateCcw size={15} aria-hidden="true" /> Limpar filtros
      </button>
    </div>}
    <Resource {...result} loadingVariant="list">
      {error && <Message error>{error}</Message>}
      {!result.data?.length ? (
        <Empty
          title={history ? "Nenhum registro encontrado" : patientId ? "Ainda não há registros disponíveis" : compact ? "Nenhum registro recente" : "Ainda não há registros por aqui"}
          compact={compact}
          action={!patientId && !compact ? (
            <Button asChild>
              <Link href="/app/registro">Registrar emoção</Link>
            </Button>
          ) : undefined}
        >
          {history ? "Não há registros que correspondam aos filtros selecionados. Você pode modificar os filtros ou consultar todo o período."
            : patientId
            ? "Os registros compartilhados por este vínculo aparecerão aqui."
            : compact
              ? "Quando você registrar uma emoção, ela aparecerá neste resumo."
              : "Registre como você está se sentindo para começar a construir seu histórico."}
        </Empty>
      ) : (
        result.data.map((r) => {
          const recordEmotion = emotions.data?.find((item) => item.id === r.emotionId);
          const recordVariant = recordEmotion?.variants.find((item) => item.id === r.emotionVariantId);
          return (
            <article className={`entry emotional-record ${patientId ? "professional-record" : "patient-record"} ${compact ? "is-compact" : ""} ${history ? "patient-history-record" : ""}`} key={r.id}>
              {editing?.id === r.id ? (
                <RecordEditForm record={r} emotions={emotions.data || []} saving={saving} onCancel={() => setEditing(null)} onSubmit={(e) => update(r, e)} />
              ) : history ? (
                <div className="patient-history-record-grid">
                  <span className="record-emotion-icon" style={{ backgroundColor: emotionColors(recordEmotion?.code).background, color: emotionColors(recordEmotion?.code).foreground }} aria-hidden="true">
                    <EmotionGlyph code={recordEmotion?.code || ""} />
                  </span>
                  <div className="patient-history-record-identity">
                    <h3>{recordEmotion?.name || "Registro emocional"}</h3>
                    {recordVariant && <span className="record-variant">{recordVariant.name}</span>}
                    <time dateTime={r.occurredAt}>{dateTime(r.occurredAt)}</time>
                  </div>
                  <div className="patient-history-record-context">
                    {!!r.contextTags?.length && <ul className="patient-history-context-tags" aria-label="Áreas relacionadas">
                      {r.contextTags.map(code => {
                        const CategoryIcon = historyCategoryIcons[code] || Ellipsis;
                        return <li key={code}><CategoryIcon size={14} aria-hidden="true" /> {contextLabels[code] || code}</li>;
                      })}
                    </ul>}
                    {r.context && <p>{r.context}</p>}
                  </div>
                  <span className="intensity-badge" aria-label={`Intensidade ${r.intensity} de 5: ${intensityLabels[r.intensity] || ""}`}>
                    <span>{intensityLabels[r.intensity] || "Intensidade"}</span><small>{r.intensity}/5</small>
                  </span>
                  <details className="entry-menu record-entry-menu">
                    <summary aria-label={`Ações do registro de ${recordEmotion?.name || "emoção"}`}><MoreHorizontal size={18} aria-hidden="true" /></summary>
                    <div className="entry-menu-popover">
                      {thoughtAssignment && <Button variant="ghost" size="sm" disabled={Boolean(starting)} onClick={() => startThought(r.id)}>Registrar pensamento a partir desta emoção</Button>}
                      <Button variant="ghost" size="sm" onClick={() => setEditing(r)}><Pencil />Editar</Button>
                      <Button variant="ghost" size="sm" onClick={() => remove(r)}><Trash2 />Excluir</Button>
                    </div>
                  </details>
                </div>
              ) : (
                <>
                  <div className="emotional-record-main">
                    <span className="record-emotion-icon" style={{ backgroundColor: emotionColors(recordEmotion?.code).background, color: emotionColors(recordEmotion?.code).foreground }} aria-hidden="true">
                      <EmotionGlyph code={recordEmotion?.code || ""} />
                    </span>
                    <div className="emotional-record-copy">
                      <h3>{recordEmotion?.name || "Registro emocional"}</h3>
                      {recordVariant && <span className="record-variant">{recordVariant.name}</span>}
                      <small>{dateTime(r.occurredAt)}</small>
                    </div>
                    <span className="intensity-badge" aria-label={`Intensidade ${r.intensity} de 5: ${intensityLabels[r.intensity] || ""}`}>
                      <span>{intensityLabels[r.intensity] || "Intensidade"}</span>
                      <small>{r.intensity}/5</small>
                    </span>
                  {!patientId && !compact && (
                    <details className="entry-menu record-entry-menu">
                      <summary aria-label="Ações do registro"><MoreHorizontal size={18} aria-hidden="true" /></summary>
                      <div className="entry-menu-popover">
                        {thoughtAssignment && <Button variant="ghost" size="sm" disabled={Boolean(starting)} onClick={() => startThought(r.id)}>Registrar pensamento a partir desta emoção</Button>}
                        <Button variant="ghost" size="sm" onClick={() => setEditing(r)}><Pencil />Editar</Button>
                        <Button variant="ghost" size="sm" onClick={() => remove(r)}><Trash2 />Excluir</Button>
                      </div>
                    </details>
                  )}
                  </div>
                  {!compact && r.context && (
                    <div className="record-context">
                      <span>Contexto</span>
                      <p>{r.context}</p>
                    </div>
                  )}

                </>
              )}
            </article>
          );
        })
      )}
      {!compact && (
        <Pager
          offset={offset}
          count={result.data?.length || 0}
          onChange={setOffset}
        />
      )}
    </Resource>
    {confirmation.dialog}
    </>
  );
}
function RecordEditForm({ record, emotions, saving, onCancel, onSubmit }: { record: RecordItem; emotions: Emotion[]; saving: boolean; onCancel: () => void; onSubmit: (e: FormEvent<HTMLFormElement>) => void }) {
  const [emotionId, setEmotionId] = useState(record.emotionId);
  const [variantId, setVariantId] = useState(record.emotionVariantId || "");
  const [editIntensity, setEditIntensity] = useState(record.intensity);
  const selectedEmotion = emotions.find((emotion) => emotion.id === emotionId);
  const variants = selectedEmotion?.variants.filter(v => (selectedEmotion.isActive !== false && v.isActive !== false) || (emotionId === record.emotionId && v.id === record.emotionVariantId)) || [];
  return (
    <form className="stack record-edit-form" onSubmit={onSubmit}>
      <div className="record-edit-group">
        <span className="field-label">Emoção</span>
        <input type="hidden" name="emotionId" value={emotionId} />
        <div className="record-edit-emotions" role="group" aria-label="Escolha a emoção">
          {emotions.filter(e => e.isActive !== false || e.id === record.emotionId).map((emotion) => (
            <button
              key={emotion.id}
              type="button"
              className="record-edit-emotion"
              style={{ backgroundColor: emotionId === emotion.id ? emotionColors(emotion.code).background : undefined, borderColor: emotionId === emotion.id ? "var(--primary)" : undefined }}
              aria-pressed={emotionId === emotion.id}
              onClick={() => {
                setEmotionId(emotion.id);
                setVariantId(emotion.id === record.emotionId ? (record.emotionVariantId || "") : "");
              }}
            >
              <EmotionGlyph code={emotion.code} />
              <span>{emotion.name}</span>
            </button>
          ))}
        </div>
      </div>

      {!!variants.length && (
        <div className="record-edit-group">
          <span className="field-label">Detalhar emoção</span>
          <input type="hidden" name="emotionVariantId" value={variantId} />
          <div className="emotion-variant-grid" role="group" aria-label={`Variações de ${selectedEmotion?.name || "emoção"}`}>
            {variants.map((item) => (
              <button
                key={item.id}
                type="button"
                className="emotion-variant-choice"
                aria-pressed={variantId === item.id}
                onClick={() => setVariantId(item.id)}
              >
                {item.name}
              </button>
            ))}
          </div>
        </div>
      )}
      {!variants.length && <input type="hidden" name="emotionVariantId" value="" />}

      <div className="record-edit-group">
        <span className="field-label">Intensidade</span>
        <input type="hidden" name="intensity" value={editIntensity} />
        <div className="intensity record-edit-intensity" aria-label="Escolha a intensidade">
          {[1,2,3,4,5].map((n) => (
            <button key={n} type="button" aria-pressed={editIntensity === n} onClick={() => setEditIntensity(n)}>
              {n}
            </button>
          ))}
        </div>
        <small className="hint">{intensityLabels[editIntensity]} · {editIntensity}/5</small>
      </div>

      <label>Contexto opcional<textarea name="context" defaultValue={record.context || ""} maxLength={4000} /></label>
      <RecordContextCategories tags={record.contextTags}/>
      <div className="row record-edit-actions"><Button disabled={saving}>Salvar alterações</Button><Button type="button" variant="ghost" onClick={onCancel}>Cancelar</Button></div>
    </form>
  );
}

export function History() {
  return (
    <div className="patient-history-page">
      <Header
        eyebrow="MINHA JORNADA"
        title="Meu histórico"
        description="Reveja seus registros em ordem cronológica e perceba o que esteve mais presente."
        action={
          <Button asChild>
            <Link href="/app/registro">
              <Plus />
              Novo registro
            </Link>
          </Button>
        }
      />
      <section className="patient-history-list" aria-label="Registros emocionais">
        <Records history />
      </section>
    </div>
  );
}
export function SessionItems() {
  const audioCapabilities = useResource<{ canCreateAudio: boolean }>("/session-items/capabilities");
  const [entryMode, setEntryMode] = useState<"TEXT" | "AUDIO">("TEXT");
  const [draft, setDraft] = useState("");
  const [offset, setOffset] = useState(0),
    [revision, setRevision] = useState(0),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [pending, setPending] = useState(false);
  const attempt = useRef<{
    clientGeneratedId: string;
    authoredAt: string;
    content: string;
  } | null>(null);
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const form = e.currentTarget;
    try {
      attempt.current ??= {
        clientGeneratedId: uuid(),
        authoredAt: new Date().toISOString(),
        content: String(new FormData(form).get("content")),
      };
      setPending(true);
      await api("/session-items", "POST", attempt.current);
      attempt.current = null;
      setPending(false);
      form.reset();
      setDraft("");
      setRevision((x) => x + 1);
    } catch (e) {
      setError(ErrorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function upload(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const file = new FormData(form).get("audio") as File;
    if (file.size > 5242880) {
      setError("O arquivo deve ter até 5 MB.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await request("/session-items/audio", {
        method: "POST",
        body: file,
        headers: { "Content-Type": "audio/wav" },
      });
      form.reset();
      setRevision((x) => x + 1);
    } catch (e) {
      setError(ErrorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="session-page-stack">
      <aside className="session-context-note" aria-label="Como funciona esta área">
        <NotebookPen size={18} aria-hidden="true" />
        <div>
          <strong>Para retomar na próxima sessão</strong>
          <p>Organize situações, pensamentos e assuntos que você quer lembrar. Durante um vínculo ativo, esses conteúdos ficam disponíveis para quem acompanha você.</p>
        </div>
      </aside>

      {error && <Message error>{error}</Message>}

      <div className="session-main-grid">
        <section className="session-composer-card" aria-labelledby="session-composer-title">
          <div className="patient-section-heading session-composer-heading">
            <div>
              <div className="eyebrow">NOVO ASSUNTO</div>
              <h2 id="session-composer-title">O que você quer lembrar de conversar?</h2>
            </div>
          </div>
          <div className="session-composer-modes" role="group" aria-label="Forma de registrar o assunto">
            <button
              type="button"
              id="session-mode-text"
              className="session-composer-mode"
              aria-pressed={entryMode === "TEXT"}
              onClick={() => setEntryMode("TEXT")}
            >
              <NotebookPen size={17} aria-hidden="true" /> Texto
            </button>
            <button
              type="button"
              id="session-mode-audio"
              className="session-composer-mode"
              aria-pressed={entryMode === "AUDIO"}
              onClick={() => setEntryMode("AUDIO")}
            >
              <Mic size={17} aria-hidden="true" /> Áudio
            </button>
          </div>

          <form
            id="session-entry-text"
            aria-labelledby="session-mode-text"
            onSubmit={create}
            className="stack session-composer-form"
            hidden={entryMode !== "TEXT"}
          >
            <label htmlFor="session-new-text">Anotação</label>
            <textarea
              id="session-new-text"
              aria-describedby="session-new-text-counter"
              name="content"
              required
              maxLength={10000}
              disabled={busy || pending}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Uma situação, uma reflexão ou algo que ficou com você…"
            />
            <span id="session-new-text-counter" className="session-text-counter">{draft.length}/10000</span>
            <div className="session-composer-actions">
              <Button disabled={busy || !draft.trim()} type="submit">
                {busy
                  ? "Salvando…"
                  : pending
                    ? "Tentar salvar novamente"
                    : "Salvar assunto"}
              </Button>
            </div>
          </form>

          {entryMode === "AUDIO" && (
            <div id="session-entry-audio" role="region" aria-labelledby="session-mode-audio" className="session-audio-panel">
              {audioCapabilities.loading ? (
                <p className="hint" role="status">Verificando disponibilidade do recurso de áudio…</p>
              ) : audioCapabilities.error ? (
                <div className="session-audio-availability">
                  <p>Não foi possível verificar se a gravação está disponível.</p>
                  <button type="button" className="text-link" onClick={audioCapabilities.reload}>Tentar novamente</button>
                </div>
              ) : audioCapabilities.data?.canCreateAudio === true ? (
                <>
                  <div className="session-audio-recorder">
                    <AudioRecorder onSaved={() => setRevision((x) => x + 1)} />
                  </div>
                  <details className="session-audio-upload-options">
                    <summary>Ou envie um arquivo de áudio WAV</summary>
                    <form className="stack session-audio-upload" onSubmit={upload}>
                      <p className="hint">Arquivo WAV de até 60 segundos e 12 MB.</p>
                      <label htmlFor="session-upload-audio">Arquivo de áudio</label>
                      <input id="session-upload-audio" name="audio" type="file" accept="audio/wav,.wav" required />
                      <Button disabled={busy} type="submit" variant="outline">Enviar áudio</Button>
                    </form>
                  </details>
                </>
              ) : (
                <div className="session-audio-availability">
                  <Mic size={22} aria-hidden="true" />
                  <strong>Áudio indisponível neste momento</strong>
                  <p>O envio de áudios depende de um vínculo ativo e de um plano que inclua esse recurso. Você pode continuar registrando por texto.</p>
                </div>
              )}
            </div>
          )}
        </section>

        <section className="session-saved-section" aria-labelledby="saved-session-items-title">
          <div className="patient-section-heading">
            <div>
              <div className="eyebrow">PRÓXIMA SESSÃO</div>
              <h2 id="saved-session-items-title">Assuntos salvos</h2>
            </div>
          </div>
          <p className="hint session-saved-description">Revise os textos e áudios que você guardou para conversar depois.</p>
          <ItemList
            key={`${offset}-${revision}`}
            offset={offset}
            setOffset={setOffset}
          />
        </section>
      </div>
    </div>
  );
}
function ItemList({
  offset,
  setOffset,
}: {
  offset: number;
  setOffset: (n: number) => void;
}) {
  const data = useResource<SessionItem[]>(`/session-items?limit=20&offset=${offset}`);
  return (
    <Resource {...data} loadingVariant="list">
      {data.data?.length ? (
        data.data.map((item) => (
          <Item
            key={item.id}
            item={item}
            own
            onChange={data.reload}
          />
        ))
      ) : (
        <Empty title="Nada anotado para a próxima sessão">
          Quando você guardar um assunto, texto ou áudio para conversar depois, ele aparecerá aqui.
        </Empty>
      )}
      {Boolean(data.data?.length) && (
        <Pager
          offset={offset}
          count={data.data?.length || 0}
          onChange={setOffset}
        />
      )}
    </Resource>
  );
}
function Item({
  item,
  own,
  onChange,
}: {
  item: SessionItem;
  own: boolean;
  onChange: () => void;
}) {
  const [audio, setAudio] = useState(""),
    [error, setError] = useState(""),
    [editing, setEditing] = useState(false),
    [content, setContent] = useState(item.content || ""),
    [busy, setBusy] = useState(false);
  const confirmation = useConfirmDialog();
  useEffect(()=>()=>{if(audio)URL.revokeObjectURL(audio);},[audio]);
  async function play() {
    try {
      setAudio(await authenticatedAudioBlobUrl(`/session-items/${item.id}/audio`));
    } catch (e) {
      setError(ErrorText(e));
    }
  }
  async function updateText() {
    if (item.type !== "TEXT" || !content.trim()) return;
    setBusy(true); setError("");
    try {
      await api(`/session-items/${item.id}`, "PATCH", { content: content.trim(), operationId: uuid(), expectedVersion: item.version });
      setEditing(false); onChange();
    } catch (e) { setError(ErrorText(e)); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!(await confirmation.confirm({
      title: "Excluir assunto?",
      description: "Este assunto será removido da sua lista para a próxima sessão.",
      confirmLabel: "Excluir assunto",
      destructive: true,
    }))) return;
    try {
      await api(
        `/session-items/${item.id}?expectedVersion=${item.version}`,
        "DELETE",
      );
      onChange();
    } catch (e) {
      setError(ErrorText(e));
    }
  }
  return (
    <>
    <article className={`entry session-item session-item-${item.type.toLowerCase()}`}>
      <div className="entry-head session-item-head">
        <div className="session-item-meta">
          <span className="session-item-type-icon" aria-hidden="true">
            {item.type === "TEXT" ? <NotebookPen size={17} /> : <Mic size={17} />}
          </span>
          <div>
            <strong>{item.type === "TEXT" ? "Anotação" : "Áudio"}</strong>
            <small>{dateTime(item.authoredAt)}{item.type === "AUDIO" ? ` · ${Math.ceil(item.durationSeconds || 0)} s` : ""}</small>
          </div>
        </div>
        {own && !editing && (
          <details className="entry-menu session-item-menu">
            <summary aria-label="Ações do assunto"><MoreHorizontal size={18} aria-hidden="true" /></summary>
            <div className="entry-menu-popover">
              {item.type === "TEXT" && <Button variant="ghost" size="sm" onClick={() => setEditing(true)}><Pencil />Editar</Button>}
              <Button variant="ghost" size="sm" onClick={remove}><Trash2 />Excluir</Button>
            </div>
          </details>
        )}
      </div>
      {item.type === "TEXT" && editing ? (
        <div className="stack session-item-edit"><textarea value={content} onChange={(e) => setContent(e.target.value)} maxLength={10000} /><div className="row"><Button size="sm" disabled={busy} onClick={updateText}>Salvar</Button><Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancelar</Button></div></div>
      ) : item.content ? <p>{item.content}</p> : null}
      {item.type === "AUDIO" &&
        (audio ? (
          <audio
            className="audio-player"
            controls
            src={audio}
            autoPlay
            preload="none"
          />
        ) : (
          <Button variant="outline" size="sm" className="session-audio-play" onClick={play}>
            <Play />
            Ouvir áudio
          </Button>
        ))}
      {error && <Message error>{error}</Message>}
    </article>
    {confirmation.dialog}
    </>
  );
}
export function Relationships({ embedded = false }: { embedded?: boolean }) {
  const data = useResource<Relationship[]>("/relationships?limit=100");
  const [error, setError] = useState("");
  const confirmation = useConfirmDialog();
  async function change(id: string, scope: string) {
    if (!(await confirmation.confirm({
      title: scope === "NONE" ? "Revogar acesso ao histórico anterior?" : "Compartilhar histórico anterior?",
      description: scope === "NONE"
        ? "O profissional deixará de acessar os registros anteriores ao início do vínculo."
        : "O período selecionado do seu histórico anterior ficará disponível conforme este consentimento.",
      confirmLabel: scope === "NONE" ? "Revogar acesso" : "Confirmar compartilhamento",
      destructive: scope === "NONE",
    }))) return;
    try {
      await api(
        `/relationships/${id}/history-consent`,
        scope === "NONE" ? "DELETE" : "PUT",
        scope === "NONE" ? undefined : { scope },
      );
      data.reload();
    } catch (e) {
      setError(ErrorText(e));
    }
  }
  async function end(id: string) {
    if (!(await confirmation.confirm({
      title: "Encerrar vínculo?",
      description: "O profissional perderá o acesso concedido pelo vínculo. Sua conta e seus registros serão preservados.",
      confirmLabel: "Encerrar vínculo",
      destructive: true,
    }))) return;
    try {
      await api(`/relationships/${id}/end`, "POST");
      data.reload();
    } catch (e) {
      setError(ErrorText(e));
    }
  }
  return (
    <>
      {!embedded && <Header
        eyebrow="VÍNCULOS E CONSENTIMENTOS"
        title="Meu acompanhamento"
        description="Você decide sobre o compartilhamento do seu histórico anterior."
      />}
      {error && <Message error>{error}</Message>}
      <section className="patient-relationships-list" aria-label="Vínculos de acompanhamento">
        <Resource {...data} loadingVariant="list">
          {!data.data?.length ? (
            <Empty title="Seu espaço continua sendo seu">
              Você pode registrar emoções sem vínculo. Ao receber um convite de
              um profissional, abra o link enviado por e-mail.
            </Empty>
          ) : (
            data.data.map((r) => (
              <article className="entry relationship-item" key={r.id}>
                <div className="row spread">
                  <h3>
                    <CalendarDays size={17} className="inline" /> Vínculo
                    iniciado em {dateTime(r.startedAt)}
                  </h3>
                  <Status value={r.status} />
                </div>
                <p>
                  {new Date(r.historyAccessFrom).getUTCFullYear() <= 1
                    ? "Todo o histórico anterior está compartilhado."
                    : `Histórico acessível a partir de ${dateTime(r.historyAccessFrom)}.`}
                </p>
                {r.status === "ACTIVE" && (
                  <div className="row relationship-actions">
                    <label>
                      Compartilhar histórico anterior
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          if (e.target.value) void change(r.id, e.target.value);
                          e.target.value = "";
                        }}
                      >
                        <option value="">Escolher período…</option>
                        <option value="NONE">
                          Somente a partir do vínculo
                        </option>
                        <option value="LAST_30_DAYS">
                          30 dias anteriores ao vínculo
                        </option>
                        <option value="LAST_90_DAYS">
                          90 dias anteriores ao vínculo
                        </option>
                        <option value="ALL_HISTORY">Todo o histórico</option>
                      </select>
                    </label>
                    <Button variant="outline" onClick={() => end(r.id)}>
                      Encerrar vínculo
                    </Button>
                  </div>
                )}
              </article>
            ))
          )}
        </Resource>
      </section>
      {confirmation.dialog}
    </>
  );
}


