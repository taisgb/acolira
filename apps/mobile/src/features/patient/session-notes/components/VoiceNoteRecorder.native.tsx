import { useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { AudioManager, AudioRecorder } from "react-native-audio-api";
import { Button, ErrorText, TextButton } from "@/shared/ui";
import { RemoteAudio } from "@/shared/media/RemoteAudio";
import { SessionActionButton } from "@/features/patient/session-notes/components/SessionActionButton";
import { defaultSpacePalette, type SpacePalette } from "@/features/professional-space/model/professional-space";
import {
  encodePcm16Wav,
  floatToPcm16,
  resampleMono,
  VOICE_NOTE_MAX_SECONDS,
  VOICE_NOTE_SAMPLE_RATE,
} from "@/lib/wav";
import { hapticError, hapticSelection, hapticSuccess } from "@/lib/haptics";
import { colors, radius, spacing } from "@/theme/tokens";

type Props = {
  disabled?: boolean;
  onReady(wav: ArrayBuffer, durationSeconds: number): Promise<void>;
  mode?: "default" | "session";
  palette?: SpacePalette;
  onStatusChange?(status: "idle" | "recording" | "draft" | "sending"): void;
};

function formatTimer(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remaining = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remaining).padStart(2, "0")}`;
}

export function VoiceNoteRecorder({ disabled, onReady, mode = "default", palette = defaultSpacePalette, onStatusChange }: Props) {
  const recorderRef = useRef<AudioRecorder | null>(null);
  const chunksRef = useRef<Int16Array[]>([]);
  const samplesRef = useRef(0);
  const startedAtRef = useRef(0);
  const stoppingRef = useRef(false);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState<ArrayBuffer | null>(null);
  const [error, setError] = useState("");
  const [waveform, setWaveform] = useState<number[]>(() => Array(28).fill(0.12));
  const lastWaveAt = useRef(0);

  useEffect(() => {
    onStatusChange?.(sending ? "sending" : recording ? "recording" : draft ? "draft" : "idle");
  }, [onStatusChange, sending, recording, draft]);

  useEffect(() => {
    if (!recording) return;

    const timer = setInterval(() => {
      const elapsed = Math.min(
        VOICE_NOTE_MAX_SECONDS,
        Math.floor((Date.now() - startedAtRef.current) / 1000),
      );
      setSeconds(elapsed);

      if (elapsed >= VOICE_NOTE_MAX_SECONDS) void finish();
    }, 250);

    return () => clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    if (!recording && !draft) return;

    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        setDraft(null);
        if (recording) void cancelForPrivacy();
      }
    });

    return () => subscription.remove();
  }, [recording, draft]);

  useEffect(
    () => () => {
      const recorder = recorderRef.current;
      if (AudioRecorder.isRecordingOngoing() && recorder) void recorder.stop();
      recorder?.clearOnAudioReady();
      chunksRef.current = [];
      samplesRef.current = 0;
      void AudioManager.setAudioSessionActivity(false).catch(() => undefined);
    },
    [],
  );

  async function resetRecorder() {
    const recorder = recorderRef.current;

    try {
      if (AudioRecorder.isRecordingOngoing() && recorder) await recorder.stop();
    } catch {
      // A sessão pode já ter sido encerrada pelo sistema operacional.
    }

    recorder?.clearOnAudioReady();
    await AudioManager.setAudioSessionActivity(false).catch(() => undefined);
    recorderRef.current = null;
    chunksRef.current = [];
    samplesRef.current = 0;
    setRecording(false);
    setSeconds(0);
    setWaveform(Array(28).fill(0.12));
  }

  async function cancelForPrivacy() {
    if (!recording || stoppingRef.current) return;

    stoppingRef.current = true;
    await resetRecorder();
    stoppingRef.current = false;
    setError(
      "A gravação foi interrompida ao sair do Acolira. O áudio foi descartado e não foi enviado.",
    );
  }

  async function cancel() {
    if (!recording || stoppingRef.current) return;

    stoppingRef.current = true;
    hapticSelection();
    await resetRecorder();
    stoppingRef.current = false;
    setError("");
  }

  async function start() {
    if (recording || sending || disabled || draft) return;

    setError("");
    hapticSelection();

    AudioManager.setAudioSessionOptions({
      iosCategory: "record",
      iosMode: "default",
      iosOptions: [],
    });

    let permission: Awaited<
  ReturnType<typeof AudioManager.checkRecordingPermissions>
    >;

    try {
      permission = await AudioManager.checkRecordingPermissions();

      if (permission !== "Granted") {
        permission = await AudioManager.requestRecordingPermissions();
      }
    } catch {
      hapticError();
      setError("Não foi possível verificar a permissão do microfone.");
      return;
    }

    if (permission !== "Granted") {
      hapticError();
      setError("Permita o uso do microfone para gravar um áudio.");
      return;
    }

    chunksRef.current = [];
    samplesRef.current = 0;
    lastWaveAt.current = 0;
    setWaveform(Array(28).fill(0.12));

    const recorder = new AudioRecorder();
    recorderRef.current = recorder;

    recorder.onAudioReady(
      {
        sampleRate: VOICE_NOTE_SAMPLE_RATE,
        bufferLength: 1600,
        channelCount: 1,
      },
      ({ buffer, numFrames }) => {
        const remaining =
          VOICE_NOTE_SAMPLE_RATE * VOICE_NOTE_MAX_SECONDS - samplesRef.current;

        if (remaining <= 0) return;

        const data = buffer
          .getChannelData(0)
          .subarray(0, Math.min(numFrames, buffer.length));

        const resampled = resampleMono(
          data,
          buffer.sampleRate,
          VOICE_NOTE_SAMPLE_RATE,
        );

        const chunk = floatToPcm16(
          resampled,
          Math.min(resampled.length, remaining),
        );

        chunksRef.current.push(chunk);
        samplesRef.current += chunk.length;

        // Somente amplitude agregada, sem reter dados ou conteúdo clínico no visual.
        const now = Date.now();
        if (mode === "session" && now - lastWaveAt.current >= 110 && chunk.length > 0) {
          lastWaveAt.current = now;
          let sum = 0;
          const stride = Math.max(1, Math.floor(chunk.length / 64));
          let count = 0;
          for (let i = 0; i < chunk.length; i += stride) {
            sum += Math.abs(chunk[i] ?? 0);
            count += 1;
          }
          const level = Math.max(0.12, Math.min(1, (sum / Math.max(count, 1)) / 6500));
          setWaveform((previous) => [...previous.slice(1), level]);
        }
      },
    );

    try {
      await AudioManager.setAudioSessionActivity(true);
      const result = await recorder.start();

      if (result.status === "error") throw new Error(result.message);

      startedAtRef.current = Date.now();
      setSeconds(0);
      setRecording(true);
    } catch {
      await resetRecorder();
      hapticError();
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
      if (!total) throw new Error("EMPTY_AUDIO");

      // Aumenta moderadamente a amplitude da voz sem ultrapassar o limite PCM16.
      // Não aumenta quase-silêncio, para reduzir amplificação desnecessária de ruído.
      let peak = 0;
      for (const chunk of chunksRef.current) {
        for (const sample of chunk) {
          peak = Math.max(peak, Math.abs(sample));
        }
      }

      const targetPeak = Math.floor(32767 * 0.9);
      const gain = peak >= 256 && peak < targetPeak
        ? Math.min(2, targetPeak / peak)
        : 1;
      const adjustedChunks = chunksRef.current.map((chunk) =>
        Int16Array.from(chunk, (sample) =>
          Math.max(-32768, Math.min(32767, Math.round(sample * gain)))
        )
      );

      setDraft(encodePcm16Wav(adjustedChunks, total));
      hapticSelection();
    } catch {
      hapticError();
      setError("Não foi possível salvar o áudio. Tente novamente.");
    } finally {
      recorderRef.current = null;
      chunksRef.current = [];
      samplesRef.current = 0;
      setSeconds(0);
      stoppingRef.current = false;
    }
  }

  async function sendDraft() {
    if (!draft || sending || disabled) return;
    setSending(true);
    setError("");
    try {
      await onReady(draft, (draft.byteLength - 44) / (VOICE_NOTE_SAMPLE_RATE * 2));
      setDraft(null);
      hapticSuccess();
    } catch {
      hapticError();
      setError("Não foi possível salvar o áudio. Tente novamente.");
    } finally {
      setSending(false);
    }
  }

  if (mode === "session") {
    const remaining = Math.max(0, VOICE_NOTE_MAX_SECONDS - seconds);
    return (
      <View style={[styles.sessionWrap, { borderColor: palette.border }]}>
        <View style={[styles.micHalo, { backgroundColor: palette.faint, borderColor: palette.border }]}>
          <View style={[styles.micCore, { backgroundColor: palette.soft }]}>
            <Ionicons name={recording ? "radio-outline" : "mic-outline"} size={39} color={palette.strong} />
          </View>
        </View>
        <Text accessibilityRole="header" style={styles.sessionTitle}>
          {sending ? "Salvando seu áudio" : recording ? "Gravando sua mensagem" : draft ? "Revise a gravação" : "Um momento para registrar"}
        </Text>
        <Text style={styles.sessionDescription}>
          {recording ? "Fale com tranquilidade. Você pode concluir antes do limite." : draft ? "Ouça a prévia antes de salvar ou descarte para tentar novamente." : "Grave o que você gostaria de lembrar na próxima sessão. Duração máxima: 1 minuto."}
        </Text>
        <View accessible={false} style={styles.waveform}>
          {waveform.map((value, index) => (
            <View
              key={index}
              style={[styles.waveBar, {
                height: Math.max(5, Math.round(value * 40)),
                backgroundColor: palette.strong,
                opacity: recording ? 0.9 : 0.25 + (index % 4) * 0.09,
              }]}
            />
          ))}
        </View>
        <View style={styles.timerLine}>
          {recording ? <View style={styles.recordingDot} /> : <Ionicons name="time-outline" size={15} color={palette.strong} />}
          <Text accessibilityLiveRegion="polite" style={styles.sessionTimer}>
            {recording ? `${formatTimer(seconds)} · ${remaining}s restantes` : draft ? "Gravação pronta para revisão" : "Até 01:00"}
          </Text>
        </View>
        {error ? <ErrorText message={error} /> : null}
        {recording ? (
          <View style={styles.sessionActions}>
            <SessionActionButton palette={palette} variant="outline" flex label="Cancelar" disabled={sending || disabled} onPress={() => void cancel()} />
            <SessionActionButton palette={palette} flex icon="stop-circle-outline" label="Concluir" disabled={sending || disabled} onPress={() => void finish()} />
          </View>
        ) : draft ? (
          <View style={styles.sessionReview}>
            <RemoteAudio getAudio={async () => draft} palette={palette} />
            <View style={styles.sessionActions}>
              <SessionActionButton palette={palette} variant="outline" flex label="Descartar" disabled={sending || disabled} onPress={() => { setDraft(null); setError(""); }} />
              <SessionActionButton palette={palette} flex icon="checkmark" label={sending ? "Salvando…" : "Salvar áudio"} disabled={sending || disabled} onPress={() => void sendDraft()} />
            </View>
          </View>
        ) : (
          <SessionActionButton palette={palette} icon="mic-outline" label="Iniciar gravação" disabled={sending || disabled} onPress={() => void start()} />
        )}
        <Text style={styles.sessionPrivacyNote}>Se sair do aplicativo durante a gravação ou com uma prévia não salva, o áudio será descartado.</Text>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <View style={styles.icon}>
          <Ionicons name="mic-outline" size={18} color={colors.primary} />
        </View>

        <View style={styles.copy}>
          <Text style={styles.title}>Gravar áudio</Text>
          <Text style={styles.description}>Áudio de até 1 minuto.</Text>
        </View>
      </View>

      {recording ? (
        <View style={styles.recordingRow}>
          <View style={styles.recordingDot} />
          <Text accessibilityLiveRegion="polite" style={styles.timer}>
            {formatTimer(seconds)}
          </Text>
          <Text style={styles.recordingLabel}>gravando</Text>
        </View>
      ) : null}

      {error ? <ErrorText message={error} /> : null}

      {recording ? (
        <View style={styles.actions}>
          <Button compact disabled={sending || disabled} onPress={() => void finish()}>
            Concluir gravação
          </Button>
          <TextButton disabled={sending} onPress={() => void cancel()}>
            Cancelar
          </TextButton>
        </View>
      ) : draft ? (
        <View style={styles.actions}>
          <Text style={styles.description}>Ouça a prévia antes de salvar.</Text>
          <RemoteAudio getAudio={async () => draft} />
          <Button compact disabled={sending || disabled} onPress={() => void sendDraft()}>
            {sending ? "Salvando…" : "Salvar áudio"}
          </Button>
          <TextButton disabled={sending} onPress={() => { setDraft(null); setError(""); }}>
            Descartar
          </TextButton>
        </View>
      ) : (
        <Button
          variant="secondary"
          disabled={sending || disabled}
          onPress={() => void start()}
        >
          {sending ? "Salvando…" : "Gravar áudio"}
        </Button>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sessionWrap: { gap: 13, padding: 18, backgroundColor: colors.surface, borderWidth: 1, borderRadius: 24, alignItems: "center" },
  micHalo: { width: 120, height: 120, borderRadius: 60, borderWidth: 1, alignItems: "center", justifyContent: "center", marginTop: 7 },
  micCore: { width: 84, height: 84, borderRadius: 42, alignItems: "center", justifyContent: "center" },
  sessionTitle: { color: colors.text, fontSize: 18, lineHeight: 23, fontWeight: "800", textAlign: "center" },
  sessionDescription: { color: colors.textMuted, fontSize: 13, lineHeight: 20, textAlign: "center", maxWidth: 310 },
  waveform: { flexDirection: "row", height: 50, alignItems: "center", justifyContent: "center", gap: 2, width: "100%" },
  waveBar: { width: 4, borderRadius: 5 },
  timerLine: { flexDirection: "row", alignItems: "center", gap: 9 },
  sessionTimer: { color: colors.text, fontVariant: ["tabular-nums"], fontSize: 14, fontWeight: "700" },
  sessionActions: { flexDirection: "row", width: "100%", gap: 9, marginTop: 4 },
  sessionReview: { width: "100%", gap: 12 },
  sessionPrivacyNote: { color: colors.textMuted, fontSize: 11, lineHeight: 16, textAlign: "center" },
  wrap: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primaryFaint,
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "700",
  },
  description: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
  },
  recordingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    minHeight: 30,
  },
  recordingDot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.danger,
  },
  timer: {
    color: colors.text,
    fontSize: 18,
    lineHeight: 23,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  recordingLabel: {
    color: colors.textMuted,
    fontSize: 12,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    flexWrap: "wrap",
  },
});
