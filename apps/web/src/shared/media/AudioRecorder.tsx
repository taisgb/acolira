"use client";
import { useEffect, useRef, useState } from "react";
import { Mic, Square, Trash2 } from "lucide-react";
import { v7 as uuid } from "uuid";
import { request } from "@/lib/api";
import { encodeWav } from "@/shared/media/wav";
import { Button } from "@/shared/ui/Button/Button";
import { ErrorText } from "@/shared/lib/error-text";
import { Message } from "@/shared/ui/Message";
export function AudioRecorder({ onSaved }: { onSaved: () => void }) {
  const recorder = useRef<MediaRecorder | null>(null),
    stream = useRef<MediaStream | null>(null),
    timer = useRef<ReturnType<typeof setInterval> | null>(null),
    attempt = useRef<{ id: string; at: string } | null>(null),
    mounted = useRef(true);
  const [recording, setRecording] = useState(false),
    [busy, setBusy] = useState(false),
    [seconds, setSeconds] = useState(0),
    [blob, setBlob] = useState<Blob | null>(null),
    [preview, setPreview] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearInterval(timer.current);
      if (recorder.current?.state === "recording") recorder.current.stop();
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    queueMicrotask(() => setPreview(url));
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  function stop() {
    if (recorder.current?.state === "recording") recorder.current.stop();
    stream.current?.getTracks().forEach((t) => t.stop());
    if (timer.current) clearInterval(timer.current);
    setRecording(false);
  }
  async function start() {
    setError("");
    setBusy(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
        throw Error(
          "Este navegador não oferece gravação. Você pode enviar um arquivo WAV.",
        );
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = media;
      const capture = new MediaRecorder(media);
      recorder.current = capture;
      const chunks: Blob[] = [];
      capture.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      capture.onstop = async () => {
        if (!mounted.current) return;
        setBusy(true);
        let context: AudioContext | undefined;
        try {
          context = new AudioContext();
          const decoded = await context.decodeAudioData(
            await new Blob(chunks, { type: capture.mimeType }).arrayBuffer(),
          );
          const channels = Array.from(
            { length: decoded.numberOfChannels },
            (_, i) => decoded.getChannelData(i),
          );
          if (mounted.current) {
            setBlob(
              new Blob([encodeWav(channels, decoded.sampleRate)], {
                type: "audio/wav",
              }),
            );
            attempt.current = { id: uuid(), at: new Date().toISOString() };
          }
        } catch (e) {
          if (mounted.current) setError(ErrorText(e));
        } finally {
          await context?.close();
          if (mounted.current) setBusy(false);
        }
      };
      capture.start();
      setSeconds(0);
      setRecording(true);
      const started = Date.now();
      timer.current = setInterval(() => {
        const value = Math.floor((Date.now() - started) / 1000);
        setSeconds(Math.min(60, value));
        if (value >= 60) stop();
      }, 250);
    } catch (e) {
      stream.current?.getTracks().forEach((t) => t.stop());
      setError(ErrorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!blob || !attempt.current) return;
    setBusy(true);
    setError("");
    try {
      const query = new URLSearchParams({
        clientGeneratedId: attempt.current.id,
        authoredAt: attempt.current.at,
      });
      await request("/session-items/audio?" + query, {
        method: "POST",
        body: blob,
        headers: { "Content-Type": "audio/wav" },
      });
      setBlob(null);
      setPreview("");
      attempt.current = null;
      onSaved();
    } catch (e) {
      setError(ErrorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack">
      <p className="hint">
        Até 1 minuto. Ao salvar, quem acompanha você com vínculo ativo poderá ouvir o áudio.
        O recurso precisa estar disponível no plano.
      </p>
      {recording ? (
        <div className="row">
          <span role="status">Gravando · {seconds}s / 60s</span>
          <Button type="button" variant="outline" onClick={stop}>
            <Square />
            Parar gravação
          </Button>
        </div>
      ) : blob ? (
        <>
          <audio controls src={preview || undefined} className="audio-player" />
          <div className="row">
            <Button type="button" disabled={busy} onClick={save}>
              Salvar áudio
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setBlob(null);
                setPreview("");
                attempt.current = null;
              }}
            >
              <Trash2 />
              Descartar
            </Button>
          </div>
        </>
      ) : (
        <Button type="button" variant="outline" disabled={busy} onClick={start}>
          <Mic />
          {busy ? "Preparando áudio…" : "Gravar áudio"}
        </Button>
      )}
      {error && <Message error>{error}</Message>}
    </div>
  );
}
