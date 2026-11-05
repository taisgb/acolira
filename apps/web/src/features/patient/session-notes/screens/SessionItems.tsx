"use client";

import { useRef, useState, type FormEvent } from "react";
import { Mic, NotebookPen } from "lucide-react";
import { v7 as uuid } from "uuid";
import { api, request } from "@/lib/api";
import { AudioRecorder } from "@/shared/media/AudioRecorder";
import { Button } from "@/shared/ui/Button/Button";
import { ErrorText } from "@/shared/lib/error-text";
import { Message } from "@/shared/ui/Message";
import { useResource } from "@/shared/hooks/useResource";
import { ItemList } from "@/features/patient/session-notes/components/ItemList";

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
