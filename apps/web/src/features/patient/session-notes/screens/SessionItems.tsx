"use client";

import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./SessionItems.module.css";
import { useRef, useState, type FormEvent } from "react";
import { Mic, NotebookPen, ShieldCheck, CheckCircle2 } from "lucide-react";
import { v7 as uuid } from "uuid";
import { api, request } from "@/lib/api";
import { AudioRecorder } from "@/shared/media/AudioRecorder";
import { Button } from "@/shared/ui/Button/Button";
import { ErrorText } from "@/shared/lib/error-text";
import { Message } from "@/shared/ui/Message";
import { useResource } from "@/shared/hooks/useResource";
import { ItemList } from "@/features/patient/session-notes/components/ItemList";
import { usePatientIdentity } from "@/features/professional-space/hooks/usePatientIdentity";
import type { Relationship } from "@/lib/types";

export function SessionItems() {
  const audioCapabilities = useResource<{ canCreateAudio: boolean; canManageDiscussion?: boolean }>("/session-items/capabilities");
  const relationships = useResource<Relationship[]>("/relationships?limit=100&offset=0");
  const professionalIdentity = usePatientIdentity();
  const activeRelationship = relationships.data?.some((relationship) => relationship.status === "ACTIVE") === true;
  const relationshipKnown = !relationships.loading && !relationships.error;
  const professionalName = professionalIdentity.status === "ready"
    ? professionalIdentity.data.professionalName?.trim()
    : null;
  const recipientName = professionalName || "quem acompanha você em terapia";
  const sharingDescription = !relationshipKnown
    ? "A disponibilidade dos registros depende de vínculo ativo e autorização de acesso."
    : activeRelationship
      ? `Seus registros ficam disponíveis para ${recipientName} enquanto houver vínculo ativo e autorização de acesso.`
      : "Seus registros permanecem disponíveis para você. Não há vínculo profissional ativo para compartilhamento.";
  const [discussionTab, setDiscussionTab] = useState<"pending" | "done">("pending");
  const canManageDiscussion = audioCapabilities.data?.canManageDiscussion === true;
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
    <div className={withStyles(viewStyles, "session-page-stack")}>
      <aside className={withStyles(viewStyles, "session-context-note session-sharing-note")} aria-label="Compartilhamento dos registros">
        <span className={withStyles(viewStyles, "session-sharing-icon")} aria-hidden="true"><ShieldCheck size={20} /></span>
        <div>
          <strong>Compartilhamento dos registros</strong>
          <p>{sharingDescription}</p>
        </div>
      </aside>

      {error && <Message error>{error}</Message>}

      <div className={withStyles(viewStyles, "session-quick-actions")} role="group" aria-label="Registrar para a próxima sessão">
        <button type="button" onClick={() => setEntryMode("TEXT")}
          aria-pressed={entryMode === "TEXT"}><NotebookPen size={22} aria-hidden="true" /> Escrever assunto</button>
        <button type="button" onClick={() => setEntryMode("AUDIO")}
          aria-pressed={entryMode === "AUDIO"}><Mic size={22} aria-hidden="true" /> Gravar áudio</button>
      </div>

      <div className={withStyles(viewStyles, "session-main-grid")}>
        <section className={withStyles(viewStyles, "session-composer-card")} aria-labelledby="session-composer-title">
          <div className={withStyles(viewStyles, "patient-section-heading session-composer-heading")}>
            <div>
              <div className={withStyles(viewStyles, "eyebrow")}>NOVO ASSUNTO</div>
              <h2 id="session-composer-title">O que você quer lembrar de conversar?</h2>
            </div>
          </div>
          <form
            id="session-entry-text"
            aria-labelledby="session-mode-text"
            onSubmit={create}
            className={withStyles(viewStyles, "stack session-composer-form")}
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
            <span id="session-new-text-counter" className={withStyles(viewStyles, "session-text-counter")}>{draft.length}/10000</span>
            <div className={withStyles(viewStyles, "session-composer-actions")}>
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
            <div id="session-entry-audio" role="region" aria-labelledby="session-mode-audio" className={withStyles(viewStyles, "session-audio-panel")}>
              {audioCapabilities.loading ? (
                <p className={withStyles(viewStyles, "hint")} role="status">Verificando disponibilidade do recurso de áudio…</p>
              ) : audioCapabilities.error ? (
                <div className={withStyles(viewStyles, "session-audio-availability")}>
                  <p>Não foi possível verificar se a gravação está disponível.</p>
                  <button type="button" className={withStyles(viewStyles, "text-link")} onClick={audioCapabilities.reload}>Tentar novamente</button>
                </div>
              ) : audioCapabilities.data?.canCreateAudio === true ? (
                <>
                  <div className={withStyles(viewStyles, "session-audio-recorder")}>
                    <AudioRecorder onSaved={() => setRevision((x) => x + 1)} />
                  </div>
                  <details className={withStyles(viewStyles, "session-audio-upload-options")}>
                    <summary>Ou envie um arquivo de áudio WAV</summary>
                    <form className={withStyles(viewStyles, "stack session-audio-upload")} onSubmit={upload}>
                      <p className={withStyles(viewStyles, "hint")}>Arquivo WAV de até 60 segundos e 12 MB.</p>
                      <label htmlFor="session-upload-audio">Arquivo de áudio</label>
                      <input id="session-upload-audio" name="audio" type="file" accept="audio/wav,.wav" required />
                      <Button disabled={busy} type="submit" variant="outline">Enviar áudio</Button>
                    </form>
                  </details>
                </>
              ) : (
                <div className={withStyles(viewStyles, "session-audio-availability")}>
                  <Mic size={22} aria-hidden="true" />
                  <strong>Áudio indisponível neste momento</strong>
                  <p>O envio de áudios depende de um vínculo ativo e de um plano que inclua esse recurso. Você pode continuar registrando por texto.</p>
                </div>
              )}
            </div>
          )}
        </section>

        <section className={withStyles(viewStyles, "session-saved-section")} aria-labelledby="saved-session-items-title">
          <div className={withStyles(viewStyles, "session-discussion-tabs")} role="tablist" aria-label="Situação dos assuntos">
            <button type="button" role="tab" aria-selected={discussionTab === "pending"}
              onClick={() => { setOffset(0); setDiscussionTab("pending"); }}>Para conversar</button>
            <button type="button" role="tab" aria-selected={discussionTab === "done"}
              onClick={() => { setOffset(0); setDiscussionTab("done"); }}>
              <CheckCircle2 size={16} aria-hidden="true" /> Já conversados
            </button>
          </div>
          <div className={withStyles(viewStyles, "patient-section-heading")}>
            <div>
              <div className={withStyles(viewStyles, "eyebrow")}>{discussionTab === "pending" ? "PRÓXIMA SESSÃO" : "HISTÓRICO"}</div>
              <h2 id="saved-session-items-title">{discussionTab === "pending" ? "Assuntos para conversar" : "Já conversados"}</h2>
            </div>
          </div>
          <p className={withStyles(viewStyles, "hint session-saved-description")}>{discussionTab === "pending"
            ? "Registros que deseja levar para conversar na terapia."
            : "Registros preservados no histórico, que você pode reabrir."}</p>
          {discussionTab === "done" && !canManageDiscussion ? (
            <p role="status" className={withStyles(viewStyles, "hint")}>A organização dos assuntos conversados estará disponível após a atualização do servidor.</p>
          ) : (
            <ItemList
              key={`${discussionTab}-${offset}-${revision}`}
              offset={offset}
              setOffset={setOffset}
              discussion={discussionTab}
              canManageDiscussion={canManageDiscussion}
            />
          )}
        </section>
      </div>
    </div>
  );
}
