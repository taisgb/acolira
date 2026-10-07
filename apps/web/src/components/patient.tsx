"use client";
import Link from "next/link";
import { AudioRecorder } from "./audio-recorder";
import { useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  Leaf,
  Plus,
  NotebookPen,
  Activity,
  CalendarDays,
  Play,
  Trash2,
  Pencil,
  Smile,
  Waves,
  CloudRain,
  Flame,
  ShieldAlert,
  Scale,
  CircleOff,
  EyeOff,
  UserRound,
  Sprout,
  Wind,
  Circle,
  type LucideIcon,
} from "lucide-react";
import { v7 as uuid } from "uuid";
import { api, ApiError, request } from "@/lib/api";
import { patientProfessionalSpaceContext } from "@/lib/professional-space";
import { dateTime } from "@/lib/utils";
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
  useResource,
} from "./common";
const emotionIcons: Record<string, LucideIcon> = {
  JOY: Smile,
  TRANQUILITY: Waves,
  ANXIETY: Activity,
  SADNESS: CloudRain,
  ANGER: Flame,
  FEAR: ShieldAlert,
  GUILT: Scale,
  FRUSTRATION: CircleOff,
  SHAME: EyeOff,
  LONELINESS: UserRound,
  HOPE: Sprout,
  RELIEF: Wind,
};
function EmotionGlyph({ code }: { code: string }) {
  const Icon = emotionIcons[code] || Circle;
  return <Icon size={24} strokeWidth={1.7} aria-hidden="true" />;
}
export function EmotionForm({ onSaved }: { onSaved: () => void }) {
  const emotions = useResource<Emotion[]>("/emotions");
  const [selected, setSelected] = useState("");
  const [variant, setVariant] = useState("");
  const [intensity, setIntensity] = useState(3);
  const [context, setContext] = useState("");
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(false);
  const attempt = useRef<{ body: unknown } | null>(null);
  const lock = useRef(false);
  const emotion = emotions.data?.find(e => e.id === selected);
  const steps = ["Emoção", ...(emotion?.variants.length ? ["Detalhe"] : []), "Intensidade", "Contexto", "Confirmar"];
  const current = steps[step] ?? "Confirmar";
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (current !== "Confirmar") { if (selected) setStep(x => x + 1); return; }
    if (!selected || lock.current) return;
    lock.current = true; setBusy(true); setError("");
    try {
      attempt.current ??= { body: { clientGeneratedId: uuid(), emotionId: selected, emotionVariantId: variant || null, intensity, occurredAt: new Date().toISOString(), context: context || null } };
      setPending(true);
      await api("/emotional-records", "POST", attempt.current.body);
      attempt.current = null; setPending(false); onSaved();
    } catch (cause) {
      if (cause instanceof ApiError && [400,403,422].includes(cause.status)) { attempt.current = null; setPending(false); }
      setError(ErrorText(cause));
    } finally { lock.current = false; setBusy(false); }
  }
  return <Resource {...emotions}><form onSubmit={submit} className="stack">
    <p role="status">Etapa {step + 1} de {steps.length} · {current}</p>
    <progress aria-label="Progresso do registro" value={step + 1} max={steps.length} />
    <fieldset disabled={busy || pending}>
      <legend className="sr-only">{current}</legend>
      {current === "Emoção" && <><h2>Qual emoção está mais presente agora?</h2><p className="hint">Perceba como você se sente.</p><div className="emotion-grid">{emotions.data?.map(item => <button key={item.id} type="button" className="emotion-choice" aria-pressed={selected === item.id} onClick={() => { setSelected(item.id); setVariant(""); }}><EmotionGlyph code={item.code} />{item.name}</button>)}</div></>}
      {current === "Detalhe" && <label>Algo mais específico? <span className="hint">Opcional</span><select name="variant" value={variant} onChange={e => setVariant(e.target.value)}><option value="">Manter a emoção principal</option>{emotion?.variants.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
      {current === "Intensidade" && <><h2>Qual a intensidade?</h2><div className="intensity">{[1,2,3,4,5].map(n => <button key={n} type="button" aria-label={`Intensidade ${n} de 5`} aria-pressed={intensity === n} onClick={() => setIntensity(n)}>{n}</button>)}</div><div className="intensity-labels"><span>Menos intensa</span><span>Mais intensa</span></div></>}
      {current === "Contexto" && <label>Quer contar um pouco mais? <span className="hint">Opcional</span><textarea name="context" value={context} onChange={e => setContext(e.target.value)} maxLength={4000} placeholder="O que estava acontecendo?" /></label>}
      {current === "Confirmar" && <><h2>Revisar seu registro</h2><p>{emotion?.name}{variant ? ` · ${emotion?.variants.find(v => v.id === variant)?.name}` : ""}</p><p>Intensidade: {intensity}/5</p>{context && <p style={{whiteSpace:"pre-wrap"}}>{context}</p>}</>}
    </fieldset>
    <div className="row spread"><Button type="button" variant="outline" disabled={step === 0 || busy || pending} onClick={() => setStep(x => x - 1)}>Voltar</Button><Button type="submit" disabled={!selected || busy}>{busy ? "Salvando…" : current === "Confirmar" ? pending ? "Tentar salvar novamente" : "Salvar registro" : "Continuar"}<ArrowRight /></Button></div>
    {error && <Message error>{error}</Message>}
  </form></Resource>;
}
export function EmotionalRecordPage() {
  const [saved, setSaved] = useState(false);
  return <><Header eyebrow="UM MOMENTO PARA VOCÊ" title="Registrar emoção" description="Um passo de cada vez." /><Card>{saved ? <><Message>Registro salvo.</Message><Button asChild><Link href="/app">Voltar ao meu espaço</Link></Button></> : <EmotionForm onSaved={() => setSaved(true)} />}</Card></>;
}
export function PatientHome({ user }: { user: User }) {
  const professionalSpaceContext = patientProfessionalSpaceContext(typeof window === "undefined" ? null : window.location.hostname, process.env.NEXT_PUBLIC_SPACE_DOMAIN || "acolira.com.br");
  const professionalSpace = useResource<PatientProfessionalSpace | null>(professionalSpaceContext.dataPath);
  return (
    <>
      {professionalSpace.data && (
        <section className="professional-welcome">
          <div className="professional-welcome-main">
            <span className="professional-welcome-mark">
              {professionalSpace.data.logoAvailable ? <span className="space-image" style={{ backgroundImage: `url('/api/backend${professionalSpaceContext.logoPath}')` }} aria-hidden /> : professionalSpace.data.spaceName.slice(0, 2).toUpperCase()}
            </span>
            <div>
              <div className="eyebrow">SEU ESPAÇO DE ACOMPANHAMENTO</div>
              <h2>{professionalSpace.data.spaceName}</h2>
              <small>com {professionalSpace.data.professionalName}</small>
            </div>
          </div>
          <p>{professionalSpace.data.welcomeMessage || "Um espaço para acompanhar seu cuidado e perceber o que acontece entre as sessões."}</p>
          {professionalSpace.data.guidance && (
            <div className="professional-guidance">
              <strong>Orientação para você</strong>
              <p>{professionalSpace.data.guidance}</p>
            </div>
          )}
          <div className="professional-welcome-platform"><span />acolira · acompanhamento entre sessões</div>
        </section>
      )}
      <Header
        eyebrow="MEU ESPAÇO"
        title={`Olá, ${user.displayName.split(" ")[0]}.`}
        description="Como está sendo o seu dia? Reserve um instante para perceber."
      />
      <div className="grid-two">
        <Card>
          <h2>Como você se sente agora?</h2><p className="hint">Registre sua emoção em poucos passos.</p><Button asChild><Link href="/app/registro">Registrar emoção <ArrowRight /></Link></Button>
        </Card>
        <div className="stack">
          <section className="welcome-card">
            <NotebookPen />
            <div className="eyebrow">PARA A PRÓXIMA CONVERSA</div>
            <h2>Tem algo que você não quer esquecer?</h2>
            <p>Guarde um assunto para levar à sua próxima sessão.</p>
            <Button asChild variant="outline">
              <Link href="/app/sessao">
                Anotar um assunto
                <ArrowRight />
              </Link>
            </Button>
          </section>
          <Card>
            <div className="card-title"><h2>Ferramentas de cuidado</h2><Leaf size={18} /></div>
            <p className="hint">Práticas autoguiadas e atividades indicadas pelo profissional ficam em um só lugar.</p>
            <div className="divider" />
            <Link href="/app/ferramentas" className="text-link">Abrir ferramentas →</Link>
          </Card>
          <Card>
            <div className="card-title">
              <h2>Seus últimos registros</h2>
              <Activity size={18} />
            </div>
            <Records compact />
            <div className="divider" />
            <Link href="/app/historico" className="text-link">
              Ver meu histórico →
            </Link>
          </Card>
          <p className="hint">
            Seu registro pertence a você. O profissional com vínculo ativo pode acessá-lo
            conforme as regras de histórico e consentimento.
          </p>
        </div>
      </div>
    </>
  );
}
export function Records({
  patientId,
  compact = false,
}: {
  patientId?: string;
  compact?: boolean;
}) {
  const [offset, setOffset] = useState(0);
  return (
    <RecordPage
      key={offset}
      patientId={patientId}
      compact={compact}
      offset={offset}
      setOffset={setOffset}
    />
  );
}
function RecordPage({
  patientId,
  compact,
  offset,
  setOffset,
}: {
  patientId?: string;
  compact: boolean;
  offset: number;
  setOffset: (v: number) => void;
}) {
  const result = useResource<RecordItem[]>(
    (patientId ? `/psychologist/patients/${patientId}` : "") +
      `/emotional-records?limit=${compact ? 3 : 20}&offset=${offset}`,
  );
  const emotions = useResource<Emotion[]>("/emotions");
  const [error, setError] = useState(""), [editing, setEditing] = useState<RecordItem | null>(null), [saving, setSaving] = useState(false);
  async function update(record: RecordItem, e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setSaving(true); setError("");
    try {
      await api(`/emotional-records/${record.id}`, "PATCH", {
        operationId: uuid(),
        expectedVersion: record.version,
        emotionId: String(fd.get("emotionId")),
        emotionVariantId: String(fd.get("emotionVariantId") || "") || null,
        intensity: Number(fd.get("intensity")),
        context: String(fd.get("context") || "") || null,
      });
      setEditing(null); result.reload();
    } catch (e) { setError(ErrorText(e)); }
    finally { setSaving(false); }
  }
  async function remove(record: RecordItem) {
    if (!window.confirm("Excluir este registro do seu histórico?")) return;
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
  return (
    <Resource {...result}>
      {error && <Message error>{error}</Message>}
      {!result.data?.length ? (
        <Empty title="Cada história começa com um registro">
          Quando houver registros disponíveis, eles aparecerão aqui.
        </Empty>
      ) : (
        result.data.map((r) => (
          <article className="entry" key={r.id}>
            {editing?.id === r.id ? (
              <RecordEditForm record={r} emotions={emotions.data || []} saving={saving} onCancel={() => setEditing(null)} onSubmit={(e) => update(r, e)} />
            ) : (
              <>
                <div className="entry-head">
                  <h3>{emotions.data?.find((e) => e.id === r.emotionId)?.name || "Registro emocional"}</h3>
                  <span className="dots" aria-label={`Intensidade ${r.intensity} de 5`}>{"●".repeat(r.intensity)}{"○".repeat(5 - r.intensity)}</span>
                </div>
                <small>{dateTime(r.occurredAt)}</small>
                {!compact && r.context && <p>{r.context}</p>}
                {!patientId && !compact && <div className="row"><Button variant="ghost" size="sm" onClick={() => setEditing(r)}><Pencil />Editar</Button><Button variant="ghost" size="sm" onClick={() => remove(r)}><Trash2 />Excluir</Button></div>}
              </>
            )}
          </article>
        ))
      )}
      {!compact && (
        <Pager
          offset={offset}
          count={result.data?.length || 0}
          onChange={setOffset}
        />
      )}
    </Resource>
  );
}
function RecordEditForm({ record, emotions, saving, onCancel, onSubmit }: { record: RecordItem; emotions: Emotion[]; saving: boolean; onCancel: () => void; onSubmit: (e: FormEvent<HTMLFormElement>) => void }) {
  const [emotionId, setEmotionId] = useState(record.emotionId);
  const variants = emotions.find((emotion) => emotion.id === emotionId)?.variants || [];
  return (
    <form className="stack" onSubmit={onSubmit}>
      <label>Emoção
        <select name="emotionId" value={emotionId} onChange={(e) => setEmotionId(e.target.value)} required>
          {emotions.map((emotion) => <option key={emotion.id} value={emotion.id}>{emotion.name}</option>)}
        </select>
      </label>
      <label>Variação opcional
        <select name="emotionVariantId" defaultValue={emotionId === record.emotionId ? record.emotionVariantId || "" : ""} key={emotionId}>
          <option value="">Sem variação</option>
          {variants.map((variant) => <option key={variant.id} value={variant.id}>{variant.name}</option>)}
        </select>
      </label>
      <label>Intensidade<select name="intensity" defaultValue={record.intensity}>{[1,2,3,4,5].map((n) => <option key={n} value={n}>{n}/5</option>)}</select></label>
      <label>Contexto opcional<textarea name="context" defaultValue={record.context || ""} maxLength={4000} /></label>
      <div className="row"><Button disabled={saving}>Salvar alterações</Button><Button type="button" variant="ghost" onClick={onCancel}>Cancelar</Button></div>
    </form>
  );
}

export function History() {
  return (
    <>
      <Header
        eyebrow="MINHA JORNADA"
        title="Meu histórico"
        description="Um registro de cada vez. Um olhar para o que você viveu."
        action={
          <Button asChild>
            <Link href="/app">
              <Plus />
              Novo registro
            </Link>
          </Button>
        }
      />
      <Card>
        <Records />
      </Card>
    </>
  );
}
export function SessionItems() {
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
    if (file.size > 12582912) {
      setError("O arquivo deve ter até 12 MiB.");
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
    <div className="stack">
      <Message>
        O que você registra aqui é privado. Só você pode visualizar, editar ou excluir estes assuntos.
      </Message>
      <Card>
            <form onSubmit={create} className="stack">
              <label>
                O que você quer levar para a próxima sessão?
                <textarea
                  name="content"
                  required
                  maxLength={10000}
                  disabled={busy || pending}
                  placeholder="Uma situação, uma reflexão ou algo que ficou com você…"
                />
              </label>
              <Button disabled={busy} type="submit">
                {busy
                  ? "Salvando…"
                  : pending
                    ? "Tentar salvar novamente"
                    : "Salvar assunto"}
              </Button>
            </form>
            <details style={{ marginTop: 20 }}>
              <summary className="text-link">Gravar ou enviar áudio</summary>
              <div style={{ marginTop: 18 }}>
                <AudioRecorder onSaved={() => setRevision((x) => x + 1)} />
              </div>
              <form
                className="stack"
                onSubmit={upload}
                style={{ marginTop: 14 }}
              >
                <p className="hint">
                  Envie um áudio WAV PCM de 16 bits, com até 60 segundos e 12
                  MiB. Disponível quando o plano do profissional com vínculo ativo permite
                  áudio.
                </p>
                <label>
                  Arquivo de áudio
                  <input
                    name="audio"
                    type="file"
                    accept="audio/wav,.wav"
                    required
                  />
                </label>
                <Button disabled={busy} type="submit" variant="outline">
                  Enviar áudio
                </Button>
              </form>
            </details>
      </Card>
      {error && <Message error>{error}</Message>}
      <Card>
        <ItemList
          key={`${offset}-${revision}`}
          offset={offset}
          setOffset={setOffset}
        />
      </Card>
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
    <Resource {...data}>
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
        <Empty title="Espaço para sua próxima conversa">
          Os assuntos disponíveis para a próxima sessão aparecerão aqui.
        </Empty>
      )}
      <Pager
        offset={offset}
        count={data.data?.length || 0}
        onChange={setOffset}
      />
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
  async function play() {
    try {
      const res = await api<{ url: string }>(
        `/session-items/${item.id}/audio-url`,
        "POST",
      );
      const url = new URL(res.url);
      if (!["https:", "http:"].includes(url.protocol))
        throw Error("Áudio indisponível.");
      setAudio(res.url);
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
    if (!window.confirm("Excluir este assunto?")) return;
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
    <article className="entry">
      <div className="entry-head">
        <span className="badge">
          {item.type === "TEXT"
            ? "Anotação"
            : `Áudio · ${Math.ceil(item.durationSeconds || 0)} s`}
        </span>
        <small>{dateTime(item.authoredAt)}</small>
      </div>
      {item.type === "TEXT" && editing ? (
        <div className="stack"><textarea value={content} onChange={(e) => setContent(e.target.value)} maxLength={10000} /><div className="row"><Button size="sm" disabled={busy} onClick={updateText}>Salvar</Button><Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancelar</Button></div></div>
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
          <Button variant="outline" size="sm" onClick={play}>
            <Play />
            Ouvir áudio
          </Button>
        ))}
      {own && <div className="row">
        {item.type === "TEXT" && !editing && <Button variant="ghost" size="sm" onClick={() => setEditing(true)}><Pencil />Editar</Button>}
        <Button variant="ghost" size="sm" onClick={remove}><Trash2 />Excluir</Button>
      </div>}
      {error && <Message error>{error}</Message>}
    </article>
  );
}
export function Relationships() {
  const data = useResource<Relationship[]>("/relationships?limit=100");
  const [error, setError] = useState("");
  async function change(id: string, scope: string) {
    if (
      !window.confirm(
        scope === "NONE"
          ? "Revogar o compartilhamento do histórico anterior?"
          : "Permitir acesso ao histórico selecionado?",
      )
    )
      return;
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
    if (
      !window.confirm(
        "Encerrar este vínculo? O profissional perderá acesso aos seus dados. Sua conta e seus registros serão preservados.",
      )
    )
      return;
    try {
      await api(`/relationships/${id}/end`, "POST");
      data.reload();
    } catch (e) {
      setError(ErrorText(e));
    }
  }
  return (
    <>
      <Header
        eyebrow="VÍNCULOS E CONSENTIMENTOS"
        title="Meu acompanhamento"
        description="Você decide sobre o compartilhamento do seu histórico anterior."
      />
      {error && <Message error>{error}</Message>}
      <Card>
        <Resource {...data}>
          {!data.data?.length ? (
            <Empty title="Seu espaço continua sendo seu">
              Você pode registrar emoções sem vínculo. Ao receber um convite de
              um profissional, abra o link enviado por e-mail.
            </Empty>
          ) : (
            data.data.map((r) => (
              <article className="entry" key={r.id}>
                <div className="row spread">
                  <h3>
                    <CalendarDays size={17} className="inline" /> Vínculo
                    iniciado em {dateTime(r.startedAt)}
                  </h3>
                  <Status value={r.status} />
                </div>
                <p>
                  Histórico acessível a partir de{" "}
                  {dateTime(r.historyAccessFrom)}.
                </p>
                {r.status === "ACTIVE" && (
                  <div className="row" style={{ marginTop: 15 }}>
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
      </Card>
    </>
  );
}
