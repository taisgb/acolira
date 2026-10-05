import { useEffect, useRef, useState } from "react";
import { Text } from "react-native";
import { AudioManager, AudioRecorder } from "react-native-audio-api";
import { Button, Card, ErrorText, uiStyles } from "@/components/ui";
import { encodePcm16Wav, floatToPcm16, resampleMono, VOICE_NOTE_MAX_SECONDS, VOICE_NOTE_SAMPLE_RATE } from "@/lib/wav";


type Props = { disabled?: boolean; onReady(wav: ArrayBuffer, durationSeconds: number): Promise<void> };

export function VoiceNoteRecorder({ disabled, onReady }: Props) {
  const recorderRef = useRef<AudioRecorder | null>(null);
  const chunksRef = useRef<Int16Array[]>([]);
  const samplesRef = useRef(0);
  const startedAtRef = useRef(0);
  const stoppingRef = useRef(false);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => {
      const elapsed = Math.min(VOICE_NOTE_MAX_SECONDS, Math.floor((Date.now() - startedAtRef.current) / 1000));
      setSeconds(elapsed);
      if (elapsed >= VOICE_NOTE_MAX_SECONDS) void finish();
    }, 250);
    return () => clearInterval(timer);
  }, [recording]);

  useEffect(() => () => {
    const recorder = recorderRef.current;
    if (AudioRecorder.isRecordingOngoing() && recorder) void recorder.stop();
    recorder?.clearOnAudioReady();
    chunksRef.current = [];
    samplesRef.current = 0;
    void AudioManager.setAudioSessionActivity(false).catch(() => undefined);
  }, []);

  async function start() {
    if (recording || sending || disabled) return;
    setError("");
    AudioManager.setAudioSessionOptions({ iosCategory: "record", iosMode: "default", iosOptions: [] });
    const permission = await AudioManager.requestRecordingPermissions();
    if (permission !== "Granted") {
      setError("Permita o uso do microfone para gravar um áudio.");
      return;
    }
    chunksRef.current = [];
    samplesRef.current = 0;
    const recorder = new AudioRecorder();
    recorderRef.current = recorder;
    recorder.onAudioReady({ sampleRate: VOICE_NOTE_SAMPLE_RATE, bufferLength: 1600, channelCount: 1 }, ({ buffer, numFrames }) => {
      const remaining = VOICE_NOTE_SAMPLE_RATE * VOICE_NOTE_MAX_SECONDS - samplesRef.current;
      if (remaining <= 0) return;
      const data = buffer.getChannelData(0).subarray(0, Math.min(numFrames, buffer.length));
      const resampled = resampleMono(data, buffer.sampleRate, VOICE_NOTE_SAMPLE_RATE);
      const chunk = floatToPcm16(resampled, Math.min(resampled.length, remaining));
      chunksRef.current.push(chunk);
      samplesRef.current += chunk.length;
    });
    try {
      await AudioManager.setAudioSessionActivity(true);
      const result = await recorder.start();
      if (result.status === "error") throw new Error(result.message);
      startedAtRef.current = Date.now();
      setSeconds(0);
      setRecording(true);
    } catch {
      recorder.clearOnAudioReady();
      await AudioManager.setAudioSessionActivity(false).catch(() => undefined);
      setError("Não foi possível iniciar a gravação.");
    }
  }

  async function finish() {
    if (!recording || stoppingRef.current) return;
    stoppingRef.current = true;
    const recorder = recorderRef.current;
    try {
      if (recorder) await recorder.stop();
      recorder?.clearOnAudioReady();
      await AudioManager.setAudioSessionActivity(false).catch(() => undefined);
      setRecording(false);
      const total = samplesRef.current;
      const duration = Math.max(1, Math.min(VOICE_NOTE_MAX_SECONDS, total / VOICE_NOTE_SAMPLE_RATE));
      if (!total) throw new Error("EMPTY_AUDIO");
      setSending(true);
      await onReady(encodePcm16Wav(chunksRef.current, total), duration);
    } catch {
      setError("Não foi possível salvar o áudio. Tente novamente.");
    } finally {
      // O áudio clínico fica apenas em memória durante a gravação/upload.
      // Descartar os buffers inclusive em falha evita retenção local desnecessária.
      chunksRef.current = [];
      samplesRef.current = 0;
      setSeconds(0);
      setSending(false);
      stoppingRef.current = false;
    }
  }

  return <Card>
    <Text style={uiStyles.cardTitle}>Áudio</Text>
    <Text style={uiStyles.muted}>Grave até 60 segundos. O conteúdo é compartilhado somente conforme o vínculo e as permissões do acompanhamento.</Text>
    {recording ? <Text style={uiStyles.cardTitle}>{seconds}s / 60s</Text> : null}
    {error ? <ErrorText message={error} /> : null}
    <Button disabled={sending || disabled} variant={recording ? "danger" : "secondary"} onPress={() => void (recording ? finish() : start())}>
      {sending ? "Enviando…" : recording ? "Parar e salvar" : "Gravar áudio"}
    </Button>
  </Card>;
}
