import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { AudioContext, AudioManager, type AudioBufferSourceNode } from "react-native-audio-api";
import { Button, ErrorText } from "@/shared/ui";
import { SessionActionButton } from "@/features/patient/session-notes/components/SessionActionButton";
import type { SpacePalette } from "@/features/professional-space/model/professional-space";
import { hapticError, hapticSelection } from "@/lib/haptics";

export function RemoteAudio({ getAudio, palette }: { getAudio(): Promise<ArrayBuffer>; palette?: SpacePalette }) {
  const contextRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active" && sourceRef.current) void stop();
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => () => {
    try { sourceRef.current?.stop(); } catch { /* already ended */ }
    sourceRef.current = null;
    void AudioManager.setAudioSessionActivity(false).catch(() => undefined);
  }, []);

  async function stop() {
    try { sourceRef.current?.stop(); } catch { /* already ended */ }
    sourceRef.current = null;
    setPlaying(false);
    await AudioManager.setAudioSessionActivity(false).catch(() => undefined);
  }

  async function toggle() {
    hapticSelection();
    if (playing) { await stop(); return; }
    setBusy(true);
    setError("");
    try {
      const bytes = await getAudio();
      AudioManager.setAudioSessionOptions({ iosCategory: "playback", iosMode: "default", iosOptions: [] });
      await AudioManager.setAudioSessionActivity(true);
      const context = contextRef.current ?? new AudioContext();
      contextRef.current = context;
      if (context.state === "suspended") await context.resume();
      const buffer = await context.decodeAudioData(bytes);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      source.onEnded = () => {
        sourceRef.current = null;
        setPlaying(false);
        void AudioManager.setAudioSessionActivity(false).catch(() => undefined);
      };
      sourceRef.current = source;
      source.start();
      setPlaying(true);
    } catch {
      await AudioManager.setAudioSessionActivity(false).catch(() => undefined);
      hapticError();
      setError("Áudio indisponível no momento.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    {error ? <ErrorText message={error} /> : null}
    {palette ? (
      <SessionActionButton palette={palette} variant="outline" icon={playing ? "pause-outline" : "play-outline"} disabled={busy} onPress={() => void toggle()} label={busy ? "Carregando…" : playing ? "Parar áudio" : "Ouvir áudio"} />
    ) : (
      <Button variant="secondary" disabled={busy} onPress={() => void toggle()}>{busy ? "Carregando…" : playing ? "Parar áudio" : "Ouvir áudio"}</Button>
    )}
  </>;
}
