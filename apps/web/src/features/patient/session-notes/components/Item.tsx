"use client";

import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./Item.module.css";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, RotateCcw, Mic, MoreHorizontal, NotebookPen, Pencil, Play, Trash2 } from "lucide-react";
import { v7 as uuid } from "uuid";
import type { SessionItem } from "@/lib/types";
import { api, authenticatedAudioBlobUrl } from "@/lib/api";
import { dateTime } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/Button/Button";
import { ErrorText } from "@/shared/lib/error-text";
import { Message } from "@/shared/ui/Message";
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
  // PR-02: audio resolved after unmount is revoked instead of kept in memory.
  const mounted = useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  async function play() {
    try {
      const url = await authenticatedAudioBlobUrl(`/session-items/${item.id}/audio`);
      if (!mounted.current) { URL.revokeObjectURL(url); return; }
      setAudio(url);
    } catch (e) {
      if (mounted.current) setError(ErrorText(e));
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
  return (
    <>
    <article className={withStyles(viewStyles, `entry session-item session-item-${item.type.toLowerCase()}`)}>
      <div className={withStyles(viewStyles, "entry-head session-item-head")}>
        <div className={withStyles(viewStyles, "session-item-meta")}>
          <span className={withStyles(viewStyles, "session-item-type-icon")} aria-hidden="true">
            {item.type === "TEXT" ? <NotebookPen size={17} /> : <Mic size={17} />}
          </span>
          <div>
            <strong>{item.type === "TEXT" ? "Anotação" : "Áudio"}</strong>
            <small>{dateTime(item.authoredAt)}{item.type === "AUDIO" ? ` · ${Math.ceil(item.durationSeconds || 0)} s` : ""}</small>
          </div>
        </div>
        {own && !editing && (
          <details className={withStyles(viewStyles, "entry-menu session-item-menu")}>
            <summary aria-label="Ações do assunto"><MoreHorizontal size={18} aria-hidden="true" /></summary>
            <div className={withStyles(viewStyles, "entry-menu-popover")}>
              {item.type === "TEXT" && <Button variant="ghost" size="sm" onClick={() => setEditing(true)}><Pencil />Editar</Button>}
              <Button variant="ghost" size="sm" onClick={remove}><Trash2 />Excluir</Button>
            </div>
          </details>
        )}
      </div>
      {item.type === "TEXT" && editing ? (
        <div className={withStyles(viewStyles, "stack session-item-edit")}><textarea value={content} onChange={(e) => setContent(e.target.value)} maxLength={10000} /><div className={withStyles(viewStyles, "row")}><Button size="sm" disabled={busy} onClick={updateText}>Salvar</Button><Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancelar</Button></div></div>
      ) : item.content ? <p>{item.content}</p> : null}
      {item.type === "AUDIO" &&
        (audio ? (
          <audio
            className={withStyles(viewStyles, "audio-player")}
            controls
            src={audio}
            autoPlay
            preload="none"
          />
        ) : (
          <Button variant="outline" size="sm" className={withStyles(viewStyles, "session-audio-play")} onClick={play}>
            <Play />
            Ouvir áudio
          </Button>
        ))}
      {item.discussedAt ? <small className={withStyles(viewStyles, "session-conversed-date")}>Conversado em {dateTime(item.discussedAt)}</small> : null}
      {own && canManageDiscussion && (
        <button type="button" className={withStyles(viewStyles, "session-discussion-button")} disabled={busy}
          onClick={() => void setDiscussionStatus()}>
          {item.discussedAt ? <RotateCcw size={16} aria-hidden="true" /> : <CheckCircle2 size={16} aria-hidden="true" />}
          {item.discussedAt ? "Voltar para conversar" : "Marcar como conversado"}
        </button>
      )}
      {error && <Message error>{error}</Message>}
    </article>
    {confirmation.dialog}
    </>
  );
}
