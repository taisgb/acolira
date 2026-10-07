import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { AudioContext, AudioManager, type AudioBufferSourceNode } from "react-native-audio-api";
import { Button, ErrorText } from "@/components/ui";
import { hapticError, hapticSelection } from "@/lib/haptics";

export function RemoteAudio({ getUrl }: { getUrl(): Promise<string> }) {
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
      const url = await getUrl();
      const parsed = new URL(url);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("INVALID_AUDIO_URL");
      AudioManager.setAudioSessionOptions({ iosCategory: "playback", iosMode: "default", iosOptions: [] });
      await AudioManager.setAudioSessionActivity(true);
      const context = contextRef.current ?? new AudioContext();
      contextRef.current = context;
      if (context.state === "suspended") await context.resume();
      const buffer = await context.decodeAudioData(url);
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
    <Button variant="secondary" disabled={busy} onPress={() => void toggle()}>{busy ? "Carregando…" : playing ? "Parar áudio" : "Ouvir áudio"}</Button>
  </>;
}
