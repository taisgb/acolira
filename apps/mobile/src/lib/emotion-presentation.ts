import Ionicons from "@expo/vector-icons/Ionicons";

export type EmotionLook = {
  icon: keyof typeof Ionicons.glyphMap;
  background: string;
  foreground: string;
};

const emotionLooks = [
  { icon: "sunny-outline", background: "#EEF4E8", foreground: "#4C6944" },
  { icon: "leaf-outline", background: "#E7F1EF", foreground: "#3F6B64" },
  { icon: "pulse-outline", background: "#EEF0F5", foreground: "#566173" },
  { icon: "rainy-outline", background: "#EFF0F2", foreground: "#5F6670" },
  { icon: "flame-outline", background: "#F4E9E7", foreground: "#84544D" },
  { icon: "warning-outline", background: "#F2EDE7", foreground: "#745F4B" },
  { icon: "ellipse-outline", background: "#F0ECEF", foreground: "#705D6B" },
  { icon: "flash-outline", background: "#F5EEE2", foreground: "#7A633C" },
  { icon: "eye-off-outline", background: "#EEEAF1", foreground: "#675B72" },
  { icon: "person-outline", background: "#EAEFF2", foreground: "#536875" },
  { icon: "trending-up-outline", background: "#E8F1EA", foreground: "#4E6D55" },
  { icon: "water-outline", background: "#E8F2EF", foreground: "#477066" },
] as const satisfies readonly EmotionLook[];

function normalizedEmotionName(name: string) {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function emotionLook(name: string, fallbackIndex = 0): EmotionLook {
  const normalized = normalizedEmotionName(name);
  if (normalized.includes("alegr")) return emotionLooks[0];
  if (normalized.includes("tranquil")) return emotionLooks[1];
  if (normalized.includes("ansied")) return emotionLooks[2];
  if (normalized.includes("triste")) return emotionLooks[3];
  if (normalized.includes("raiva")) return emotionLooks[4];
  if (normalized.includes("medo")) return emotionLooks[5];
  if (normalized.includes("culpa")) return emotionLooks[6];
  if (normalized.includes("frustr")) return emotionLooks[7];
  if (normalized.includes("vergon")) return emotionLooks[8];
  if (normalized.includes("solid")) return emotionLooks[9];
  if (normalized.includes("esper")) return emotionLooks[10];
  if (normalized.includes("aliv")) return emotionLooks[11];
  return emotionLooks[Math.abs(fallbackIndex) % emotionLooks.length] ?? emotionLooks[0];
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
