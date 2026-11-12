import Ionicons from "@expo/vector-icons/Ionicons";
import { EMOTION_FALLBACK_COLORS, EMOTION_FIXED_COLORS, type EmotionCode } from "@acolira/design-tokens/fixed";

export type EmotionLook = {
  icon: keyof typeof Ionicons.glyphMap;
  background: string;
  foreground: string;
};

/** Ícones compatíveis com Ionicons; cores fixas vêm de `@acolira/design-tokens/fixed` (iguais às do web). */
const icons: Record<EmotionCode, EmotionLook["icon"]> = {
  JOY: "happy-outline",
  TRANQUILITY: "water-outline",
  ANXIETY: "pulse-outline",
  SADNESS: "rainy-outline",
  ANGER: "flame-outline",
  FEAR: "shield-outline",
  GUILT: "chatbubble-ellipses-outline",
  FRUSTRATION: "close-circle-outline",
  SHAME: "eye-off-outline",
  LONELINESS: "person-outline",
  HOPE: "leaf-outline",
  AFFECTION: "heart-outline",
  RELIEF: "cloudy-outline",
};

const looks: Record<string, EmotionLook> = Object.fromEntries(
  (Object.keys(icons) as EmotionCode[]).map((code) => [code, { icon: icons[code], ...EMOTION_FIXED_COLORS[code] }]),
);

const neutralLook: EmotionLook = { icon: "help-outline", ...EMOTION_FALLBACK_COLORS };

const codeByName: Record<string, string> = {
  "alegria": "JOY",
  "tranquilidade": "TRANQUILITY",
  "ansiedade": "ANXIETY",
  "tristeza": "SADNESS",
  "raiva": "ANGER",
  "medo": "FEAR",
  "culpa": "GUILT",
  "frustracao": "FRUSTRATION",
  "vergonha": "SHAME",
  "solidao": "LONELINESS",
  "esperanca": "HOPE",
  "alivio": "RELIEF",
  "afeto": "AFFECTION",
};

/** Preferir código oficial (ex.: JOY), mas aceitar nome onde os históricos não fornecem código. */
export function emotionCode(nameOrCode: string): string {
  const normalized = nameOrCode.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
  return looks[nameOrCode] ? nameOrCode : codeByName[normalized] ?? "";
}

export function emotionLook(nameOrCode: string, _fallbackIndex = 0): EmotionLook {
  const normalized = nameOrCode.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
  const code = looks[nameOrCode] ? nameOrCode : codeByName[normalized];
  return (code ? looks[code] : undefined) ?? neutralLook;
}

export function intensityLabel(intensity: number) {
  if (intensity <= 1) return "Leve";
  if (intensity === 2) return "Baixa";
  if (intensity === 3) return "Moderada";
  if (intensity === 4) return "Forte";
  return "Muito forte";
}

function startOfLocalDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function isValidDate(date: Date) {
  return Number.isFinite(date.getTime());
}

export function formatRecordTime(value: string) {
  const date = new Date(value);
  if (!isValidDate(date)) return "Horário indisponível";
  return date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export function formatRelativeRecordDate(value: string, now = new Date()) {
  const date = new Date(value);
  if (!isValidDate(date)) return "Data indisponível";

  const today = startOfLocalDay(now).getTime();
  const target = startOfLocalDay(date).getTime();
  const diffDays = Math.round((today - target) / 86_400_000);
  const time = formatRecordTime(value);

  if (diffDays === 0) return `Hoje · ${time}`;
  if (diffDays === 1) return `Ontem · ${time}`;

  const sameYear = date.getFullYear() === now.getFullYear();
  const dateLabel = date.toLocaleDateString("pt-BR", sameYear
    ? { day: "numeric", month: "short" }
    : { day: "numeric", month: "short", year: "numeric" });
  return `${dateLabel.replace(/\.$/, "")} · ${time}`;
}

export function formatGroupedRecordDate(value: string, groupLabel: string) {
  if (groupLabel !== "Esta semana") return formatRecordTime(value);
  const date = new Date(value);
  if (!isValidDate(date)) return "Horário indisponível";
  const weekday = date.toLocaleDateString("pt-BR", { weekday: "short" }).replace(/\.$/, "");
  return `${weekday} · ${formatRecordTime(value)}`;
}

export function historyGroupLabel(value: string, now = new Date()) {
  const date = new Date(value);
  if (!isValidDate(date)) return "Outros registros";

  const todayStart = startOfLocalDay(now);
  const targetStart = startOfLocalDay(date);
  const diffDays = Math.round((todayStart.getTime() - targetStart.getTime()) / 86_400_000);

  if (diffDays === 0) return "Hoje";
  if (diffDays === 1) return "Ontem";

  const dayOfWeek = todayStart.getDay();
  const mondayOffset = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  const weekStart = new Date(todayStart);
  weekStart.setDate(todayStart.getDate() - mondayOffset);
  if (targetStart >= weekStart && targetStart < todayStart) return "Esta semana";

  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString("pt-BR", sameYear
    ? { day: "numeric", month: "short" }
    : { day: "numeric", month: "short", year: "numeric" }).replace(/\.$/, "");
}
