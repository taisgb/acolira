"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Mic, MoreHorizontal, NotebookPen, Pencil, Play, Trash2 } from "lucide-react";
import { v7 as uuid } from "uuid";
import type { SessionItem } from "@/lib/types";
import { api, authenticatedAudioBlobUrl } from "@/lib/api";
import { dateTime } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/Button/Button";
import { ErrorText } from "@/shared/lib/error-text";
import { Message } from "@/shared/ui/Message";
import { audioRetentionNotice } from "@/features/patient/session-notes/model/audio-retention";
import { RecordNote } from "@/features/patient/emotional-history/components/RecordNote";
import { useConfirmDialog } from "@/shared/hooks/useConfirmDialog";

export function Item({
  item,
  own,
  onChange, canManageDiscussion = false,
}: {
  item: SessionItem;
  own: boolean;
  canManageDiscussion?: boolean;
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
  async function setDiscussionStatus() {
    if (!own || !canManageDiscussion || busy) return;
    setBusy(true); setError("");
    try {
      await api(`/session-items/${item.id}/discussion-status`, "PATCH", {
        discussed: !item.discussedAt,
        expectedVersion: item.version,
        operationId: uuid(),
      });
      onChange();
    } catch (e) {
      setError(ErrorText(e));
    } finally { setBusy(false); }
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
  const retention = item.type === "AUDIO" && !item.audioExpired ? audioRetentionNotice(item.audioExpiresAt) : null;
  const discussionButton = own && canManageDiscussion && !item.discussedAt ? (
    <button type="button" className="session-discussion-button" disabled={busy}
      onClick={() => void setDiscussionStatus()}>
      <CheckCircle2 size={16} aria-hidden="true" />
      Marcar como conversado
    </button>
  ) : null;
  return (
    <>
    <article className={`entry session-item session-item-${item.type.toLowerCase()}`}>
      <div className="entry-head session-item-head">
        <div className="session-item-meta">
          <span className="session-item-type-icon" aria-hidden="true">
            {item.type === "TEXT" ? <NotebookPen size={16} /> : <Mic size={16} />}
          </span>
          <strong>{item.type === "TEXT" ? "Anotação" : "Áudio"}</strong>
        </div>
        <div className="session-item-aside">
          <small>{dateTime(item.authoredAt)}{item.type === "AUDIO" ? ` · ${Math.ceil(item.durationSeconds || 0)} s` : ""}</small>
        {own && !editing && (
          <details className="entry-menu session-item-menu">
            <summary aria-label="Ações do assunto"><MoreHorizontal size={18} aria-hidden="true" /></summary>
            <div className="entry-menu-popover">
              {item.type === "TEXT" && !item.discussedAt && <Button variant="ghost" size="sm" onClick={() => setEditing(true)}><Pencil />Editar</Button>}
              <Button variant="ghost" size="sm" onClick={remove}><Trash2 />Excluir</Button>
            </div>
          </details>
        )}
        </div>
      </div>
      {item.type === "TEXT" && editing ? (
        <div className="stack session-item-edit"><textarea value={content} onChange={(e) => setContent(e.target.value)} maxLength={10000} /><div className="row"><Button size="sm" disabled={busy} onClick={updateText}>Salvar</Button><Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancelar</Button></div></div>
      ) : item.content ? (
        item.type === "TEXT"
          ? <RecordNote text={item.content} trailing={discussionButton} />
          : <p>{item.content}</p>
      ) : null}
      {item.type === "AUDIO" && item.audioExpired && (
        <div className="session-audio-expired">
          <strong>Áudio expirado</strong>
          <p>Gravação removida após o período de armazenamento.</p>
        </div>
      )}
      {item.type === "AUDIO" && !item.audioExpired &&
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
      {item.type === "AUDIO" && (retention || discussionButton) && (
        <div className="record-note-footer">
          {retention ? <span className={`session-audio-retention${retention.soon ? " is-soon" : ""}`}>{retention.text}</span> : <span />}
          {discussionButton}
        </div>
      )}
      {item.discussedAt ? <small className="session-conversed-date">Conversado em {dateTime(item.discussedAt)}</small> : null}
      {error && <Message error>{error}</Message>}
    </article>
    {confirmation.dialog}
    </>
  );
}
