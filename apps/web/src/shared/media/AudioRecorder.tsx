"use client";
import { useEffect, useRef, useState } from "react";
import { Mic, Square, Trash2 } from "lucide-react";
import { v7 as uuid } from "uuid";
import { ApiError, request } from "@/lib/api";
import { encodeWav } from "@/shared/media/wav";
import { Button } from "@/shared/ui/Button/Button";
import { Dialog } from "@/shared/ui/Dialog/Dialog";
import { ErrorText } from "@/shared/lib/error-text";
import { Message } from "@/shared/ui/Message";
/** Traduz falhas de acesso ao microfone em orientação clara; o resto segue para a mensagem genérica. */
function microphoneError(e: unknown) {
  if (!(e instanceof DOMException)) return e instanceof Error && !(e instanceof TypeError) ? e.message : null;
  if (e.name === "NotAllowedError" || e.name === "SecurityError")
    return "O acesso ao microfone está bloqueado. Libere o microfone nas permissões do navegador e tente de novo.";
  if (e.name === "NotFoundError" || e.name === "OverconstrainedError")
    return "Nenhum microfone foi encontrado neste aparelho.";
  if (e.name === "NotReadableError")
    return "Não foi possível usar o microfone. Feche outros apps que o estejam usando e tente de novo.";
  return null;
}
export function AudioRecorder({ onSaved, dailyLimit, usedToday = 0 }: { onSaved: () => void; dailyLimit?: number; usedToday?: number }) {
  const remaining = dailyLimit === undefined ? Infinity : Math.max(0, dailyLimit - usedToday);
  const recorder = useRef<MediaRecorder | null>(null),
    stream = useRef<MediaStream | null>(null),
    timer = useRef<ReturnType<typeof setInterval> | null>(null),
    attempt = useRef<{ id: string; at: string } | null>(null),
    meter = useRef<HTMLDivElement | null>(null),
    meterContext = useRef<AudioContext | null>(null),
    frame = useRef(0),
    mounted = useRef(true);
  const [recording, setRecording] = useState(false),
    [busy, setBusy] = useState(false),
    [seconds, setSeconds] = useState(0),
    [blob, setBlob] = useState<Blob | null>(null),
    [preview, setPreview] = useState(""),
    [error, setError] = useState(""),
    [limitOpen, setLimitOpen] = useState(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopMeter();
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
  /** Nível do microfone ao vivo: alimenta a variável --level das barras, sem re-renderizar o React. */
  function startMeter(media: MediaStream) {
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 256;
    context.createMediaStreamSource(media).connect(analyser);
    const data = new Uint8Array(analyser.fftSize);
    meterContext.current = context;
    const tick = () => {
      analyser.getByteTimeDomainData(data);
      let peak = 0;
      for (const value of data) peak = Math.max(peak, Math.abs(value - 128));
      meter.current?.style.setProperty("--level", String(Math.min(1, peak / 64)));
      frame.current = requestAnimationFrame(tick);
    };
    tick();
  }
  function stopMeter() {
    cancelAnimationFrame(frame.current);
    void meterContext.current?.close();
    meterContext.current = null;
  }
  function stop() {
    stopMeter();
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
          "Este navegador não oferece gravação de áudio. Tente em outro navegador.",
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
      startMeter(media);
      setSeconds(0);
      setRecording(true);
      const started = Date.now();
      timer.current = setInterval(() => {
        const value = Math.floor((Date.now() - started) / 1000);
        setSeconds(Math.min(60, value));
        if (value >= 60) stop();
      }, 250);
    } catch (e) {
      stopMeter();
      stream.current?.getTracks().forEach((t) => t.stop());
      setError(microphoneError(e) ?? ErrorText(e));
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
      if (e instanceof ApiError && e.code === "AUDIO_DAILY_LIMIT_REACHED") setLimitOpen(true);
      else setError(ErrorText(e));
    } finally {
      setBusy(false);
    }
  }
  const clock = (value: number) => `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
  return (
    <div className="audio-rec">
      {recording ? (
        <div className="audio-rec-live">
          <div className="audio-rec-status">
            <span className="audio-rec-dot" aria-hidden="true" />
            <strong role="status">Gravando</strong>
            <time aria-hidden="true">{clock(seconds)} / 1:00</time>
          </div>
          <div className="audio-rec-meter" ref={meter} aria-hidden="true">
            {Array.from({ length: 24 }, (_, i) => <i key={i} style={{ "--i": i } as React.CSSProperties} />)}
          </div>
          <div className="audio-rec-progress" aria-hidden="true">
            <span style={{ transform: `scaleX(${seconds / 60})` }} />
          </div>
          <Button type="button" className="audio-rec-action" onClick={stop}>
            <Square />
            Parar e revisar
          </Button>
        </div>
      ) : blob ? (
        <div className="audio-rec-review">
          <p className="audio-rec-title">Ouça antes de salvar</p>
          <audio controls src={preview || undefined} className="audio-player" />
          <div className="audio-rec-actions">
            <Button type="button" disabled={busy} onClick={save}>
              {busy ? "Salvando…" : "Salvar áudio"}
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
        </div>
      ) : (
        <div className="audio-rec-idle">
          <button type="button" className="audio-rec-start" disabled={busy} aria-disabled={remaining === 0 || undefined} onClick={remaining === 0 ? () => setLimitOpen(true) : start}>
            <Mic size={26} aria-hidden="true" />
            <span>{busy ? "Preparando…" : "Toque para gravar"}</span>
          </button>
          {dailyLimit !== undefined && (
            <p className="audio-rec-quota">
              {remaining === 0
                ? "Você já gravou o áudio de hoje."
                : dailyLimit === 1
                  ? "Você pode gravar 1 áudio de até 1 minuto por dia."
                  : `${usedToday} de ${dailyLimit} áudios usados hoje.`}
            </p>
          )}
          <p className="hint">Quem acompanha você poderá ouvir depois de salvar.</p>
        </div>
      )}
      {error && <Message error>{error}</Message>}
      <Dialog
        open={limitOpen}
        onClose={() => setLimitOpen(false)}
        title="Você já gravou o áudio de hoje"
        description="Você pode gravar 1 áudio de até 1 minuto por dia. Amanhã você poderá gravar outro. Por enquanto, registre seu assunto por texto."
        actions={<Button type="button" onClick={() => setLimitOpen(false)}>Entendi</Button>}
      />
    </div>
  );
}
