"use client";

import { useRef, useState, type FormEvent } from "react";
import { Mic, NotebookPen, CheckCircle2 } from "lucide-react";
import { v7 as uuid } from "uuid";
import { api } from "@/lib/api";
import { AudioRecorder } from "@/shared/media/AudioRecorder";
import { Button } from "@/shared/ui/Button/Button";
import { ErrorText } from "@/shared/lib/error-text";
import { Message } from "@/shared/ui/Message";
import { useResource } from "@/shared/hooks/useResource";
import { ItemList } from "@/features/patient/session-notes/components/ItemList";

export function SessionItems() {
  type Capabilities = { canCreateAudio: boolean; canManageDiscussion?: boolean; audioDailyLimit?: number; audioUsedToday?: number };
  const audioCapabilities = useResource<Capabilities>("/session-items/capabilities");
  /** Atualiza o limite diário sem esvaziar a tela (reload zera os dados e piscaria o gravador e a lista). */
  const refreshCapabilities = async () => {
    try { audioCapabilities.replace(await api<Capabilities>("/session-items/capabilities")); } catch { /* mantém o último valor conhecido */ }
  };
  const [discussionTab, setDiscussionTab] = useState<"pending" | "done">("pending");
  const canManageDiscussion = audioCapabilities.data?.canManageDiscussion === true;
  const canRecordAudio = audioCapabilities.data?.canCreateAudio === true;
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
  return (
    <div className="session-page-stack">
      {error && <Message error>{error}</Message>}

      {canRecordAudio && (
        <div className="session-quick-actions" role="group" aria-label="Registrar para a próxima sessão">
          <button type="button" onClick={() => setEntryMode("TEXT")}
            aria-pressed={entryMode === "TEXT"}><NotebookPen size={22} aria-hidden="true" /> Escrever assunto</button>
          <button type="button" onClick={() => setEntryMode("AUDIO")}
            aria-pressed={entryMode === "AUDIO"}><Mic size={22} aria-hidden="true" /> Gravar áudio</button>
        </div>
      )}

      <div className="session-main-grid">
        <section className="session-composer-card" aria-labelledby="session-composer-title">
          <div className="patient-section-heading session-composer-heading">
            <div>
              <h2 id="session-composer-title">O que você quer lembrar de conversar?</h2>
            </div>
          </div>
          <form
            id="session-entry-text"
            aria-labelledby="session-mode-text"
            onSubmit={create}
            className="stack session-composer-form"
            hidden={canRecordAudio && entryMode !== "TEXT"}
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

          {canRecordAudio && entryMode === "AUDIO" && (
            <div id="session-entry-audio" role="region" aria-labelledby="session-mode-audio" className="session-audio-panel">
              <div className="session-audio-recorder">
                <AudioRecorder dailyLimit={audioCapabilities.data?.audioDailyLimit} usedToday={audioCapabilities.data?.audioUsedToday} onSaved={() => { setRevision((x) => x + 1); void refreshCapabilities(); }} />
              </div>
            </div>
          )}
        </section>

        <section className="session-saved-section" aria-label="Assuntos salvos">
          <div className="session-discussion-tabs" role="tablist" aria-label="Situação dos assuntos">
            <button type="button" role="tab" aria-selected={discussionTab === "pending"}
              onClick={() => { setOffset(0); setDiscussionTab("pending"); }}>Para conversar</button>
            <button type="button" role="tab" aria-selected={discussionTab === "done"}
              onClick={() => { setOffset(0); setDiscussionTab("done"); }}>
              <CheckCircle2 size={16} aria-hidden="true" /> Já conversados
            </button>
          </div>
          {discussionTab === "done" && (
            <p className="hint session-saved-description">Registros preservados no histórico, que você pode reabrir.</p>
          )}
          {discussionTab === "done" && !canManageDiscussion ? (
            <p role="status" className="hint">A organização dos assuntos conversados estará disponível após a atualização do servidor.</p>
          ) : (
            <ItemList
              key={`${discussionTab}-${offset}-${revision}`}
              offset={offset}
              setOffset={setOffset}
              discussion={discussionTab}
              canManageDiscussion={canManageDiscussion}
              onItemsChanged={refreshCapabilities}
            />
          )}
        </section>
      </div>
    </div>
  );
}
