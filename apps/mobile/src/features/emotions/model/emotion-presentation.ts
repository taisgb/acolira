import Ionicons from "@expo/vector-icons/Ionicons";

export type EmotionLook = {
  icon: keyof typeof Ionicons.glyphMap;
  background: string;
  foreground: string;
};

/** Mantém ícones compatíveis com Ionicons e cores consistentes com o web. */
const looks: Record<string, EmotionLook> = {
  JOY: { icon: "happy-outline", foreground: "#916000", background: "#FFF2CA" },
  TRANQUILITY: { icon: "water-outline", foreground: "#2C7863", background: "#E8F5ED" },
  ANXIETY: { icon: "pulse-outline", foreground: "#A9503F", background: "#FBE8E3" },
  SADNESS: { icon: "rainy-outline", foreground: "#3F6F9D", background: "#E8F1FA" },
  ANGER: { icon: "flame-outline", foreground: "#A83C42", background: "#FBE7E7" },
  FEAR: { icon: "shield-outline", foreground: "#7351A0", background: "#F0E9FA" },
  GUILT: { icon: "chatbubble-ellipses-outline", foreground: "#866027", background: "#F8F0E1" },
  FRUSTRATION: { icon: "close-circle-outline", foreground: "#98552C", background: "#FAECE1" },
  SHAME: { icon: "eye-off-outline", foreground: "#8D5578", background: "#F7EAF2" },
  LONELINESS: { icon: "person-outline", foreground: "#50678A", background: "#EBF0F8" },
  HOPE: { icon: "leaf-outline", foreground: "#40733C", background: "#EDF5DF" },
  AFFECTION: { icon: "heart-outline", foreground: "#B76E79", background: "#F8ECEF" },
  RELIEF: { icon: "cloudy-outline", foreground: "#267885", background: "#E4F5F5" },
};

const neutralLook: EmotionLook = { icon: "help-outline", foreground: "#526860", background: "#EDF2EF" };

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
