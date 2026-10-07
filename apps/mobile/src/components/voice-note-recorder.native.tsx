import { useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { AudioManager, AudioRecorder } from "react-native-audio-api";
import { Button, ErrorText, TextButton } from "@/components/ui";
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
};

function formatTimer(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remaining = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remaining).padStart(2, "0")}`;
}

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
    if (!recording) return;

    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") void cancelForPrivacy();
    });

    return () => subscription.remove();
  }, [recording]);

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
    if (recording || sending || disabled) return;

    setError("");
    hapticSelection();

    AudioManager.setAudioSessionOptions({
      iosCategory: "record",
      iosMode: "default",
      iosOptions: [],
    });

    const permission = await AudioManager.requestRecordingPermissions();

    if (permission !== "Granted") {
      hapticError();
      setError("Permita o uso do microfone para gravar um áudio.");
      return;
    }

    chunksRef.current = [];
    samplesRef.current = 0;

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
      const duration = Math.max(
        1,
        Math.min(VOICE_NOTE_MAX_SECONDS, total / VOICE_NOTE_SAMPLE_RATE),
      );

      if (!total) throw new Error("EMPTY_AUDIO");

      setSending(true);
      await onReady(encodePcm16Wav(chunksRef.current, total), duration);
      hapticSuccess();
    } catch {
      hapticError();
      setError("Não foi possível salvar o áudio. Tente novamente.");
    } finally {
      recorderRef.current = null;
      chunksRef.current = [];
      samplesRef.current = 0;
      setSeconds(0);
      setSending(false);
      stoppingRef.current = false;
    }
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
            {sending ? "Salvando…" : "Concluir e salvar"}
          </Button>
          <TextButton disabled={sending} onPress={() => void cancel()}>
            Cancelar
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
