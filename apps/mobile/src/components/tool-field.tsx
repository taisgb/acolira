import { useEffect, useMemo, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import type { Emotion, ToolField } from "@/lib/types";
import { colors, radius, spacing } from "@/theme/tokens";

const labels: Record<string, string> = {
  focus: "Foco da atividade",
  reviewBy: "Data sugerida para revisão",
  title: "Título",
  label: "Nome",
  partA: "Primeira parte",
  partB: "Segunda parte",
  modeTerm: "Termo usado na atividade",
};

function fieldLabel(key: string) {
  return labels[key] ?? key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());
}

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function referenceOptions(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    if (typeof item === "string") return { id: item, label: item };
    if (item && typeof item === "object") {
      const row = item as Record<string, unknown>;
      const id = String(row.id ?? "");
      return { id, label: String(row.label ?? row.title ?? row.name ?? id) };
    }
    return { id: "", label: "" };
  }).filter((item) => item.id);
}

function ChoicePills({ options, value, onChange, disabled }: { options: { id: string; label: string }[]; value: unknown; onChange(value: unknown): void; disabled?: boolean }) {
  return <View style={styles.pills}>{options.map((option) => {
    const selected = value === option.id;
    return <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled }} disabled={disabled} key={option.id} onPress={() => onChange(option.id)} style={[styles.pill, selected && styles.pillSelected, disabled && styles.disabled]}>
      <Text style={[styles.pillText, selected && styles.pillTextSelected]}>{option.label}</Text>
    </Pressable>;
  })}</View>;
}

function DateTimeField({ value, onChange, disabled }: { value: unknown; onChange(value: unknown): void; disabled?: boolean }) {
  const format = (input: unknown) => {
    if (typeof input !== "string" || !input) return "";
    const date = new Date(input);
    if (Number.isNaN(date.getTime())) return "";
    const two = (n: number) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
  };
  const [text, setText] = useState(format(value));
  useEffect(() => setText(format(value)), [value]);
  return <View style={styles.stack}>
    <TextInput editable={!disabled} value={text} placeholder="AAAA-MM-DD HH:mm" placeholderTextColor={colors.textMuted} onChangeText={setText} onEndEditing={() => {
      const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(text.trim());
      if (!match) { if (!text.trim()) onChange(undefined); return; }
      const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]));
      if (!Number.isNaN(date.getTime())) onChange(date.toISOString());
    }} style={[styles.input, disabled && styles.disabled]} />
    <Text style={styles.hint}>Formato: ano-mês-dia hora:minuto</Text>
  </View>;
}

export function ToolFieldEditor({ field, value, onChange, emotions = [], context = {}, disabled = false }: { field: ToolField; value: unknown; onChange(value: unknown): void; emotions?: Emotion[]; context?: Record<string, unknown>; disabled?: boolean }) {
  if (field.kind === "text") {
    return <TextInput editable={!disabled} multiline={field.max > 220} value={typeof value === "string" ? value : ""} maxLength={field.max} placeholderTextColor={colors.textMuted} onChangeText={onChange} style={[styles.input, field.max > 220 && styles.multiline, disabled && styles.disabled]} />;
  }
  if (field.kind === "number") {
    return <View style={styles.stack}>
      <TextInput editable={!disabled} keyboardType="numeric" value={typeof value === "number" ? String(value) : ""} placeholder={`${field.min} a ${field.max}`} placeholderTextColor={colors.textMuted} onChangeText={(text) => {
        if (!text.trim()) { onChange(undefined); return; }
        const next = Number(text.replace(",", "."));
        if (Number.isFinite(next)) onChange(next);
      }} style={[styles.input, disabled && styles.disabled]} />
      <Text style={styles.hint}>{field.min} a {field.max}</Text>
    </View>;
  }
  if (field.kind === "boolean") {
    return <View style={styles.switchRow}><Text style={styles.optionText}>{value === true ? "Sim" : "Não"}</Text><Switch disabled={disabled} value={value === true} onValueChange={onChange} trackColor={{ false: colors.border, true: colors.primarySoft }} thumbColor={value === true ? colors.primary : colors.surface} /></View>;
  }
  if (field.kind === "choice") return <ChoicePills options={field.options} value={value} onChange={onChange} disabled={disabled} />;
  if (field.kind === "emotion") return <ChoicePills options={emotions.map((emotion) => ({ id: emotion.id, label: emotion.name }))} value={value} onChange={onChange} disabled={disabled} />;
  if (field.kind === "date_time") return <DateTimeField value={value} onChange={onChange} disabled={disabled} />;
  if (field.kind === "reference") {
    return <ChoicePills options={referenceOptions(context[field.key])} value={value} onChange={onChange} disabled={disabled} />;
  }
  if (field.kind === "list" && field.item.kind === "choice") {
    const current = Array.isArray(value) ? value.map(String) : [];
    return <View style={styles.pills}>{field.item.options.map((option) => {
      const selected = current.includes(option.id);
      return <Pressable disabled={disabled} accessibilityRole="checkbox" accessibilityState={{ checked: selected, disabled }} key={option.id} onPress={() => {
        if (selected) { onChange(current.filter((item) => item !== option.id)); return; }
        if (field.exclusive?.includes(option.id)) { onChange([option.id]); return; }
        const next = current.filter((item) => !field.exclusive?.includes(item));
        onChange([...next, option.id].slice(0, field.max));
      }} style={[styles.pill, selected && styles.pillSelected, disabled && styles.disabled]}><Text style={[styles.pillText, selected && styles.pillTextSelected]}>{option.label}</Text></Pressable>;
    })}</View>;
  }
  if (field.kind === "list" && field.item.kind === "reference") {
    const current = Array.isArray(value) ? value.map(String) : [];
    const options = referenceOptions(context[field.item.key]);
    return <View style={styles.pills}>{options.map((option) => {
      const selected = current.includes(option.id);
      return <Pressable disabled={disabled} accessibilityRole="checkbox" accessibilityState={{ checked: selected, disabled }} key={option.id} onPress={() => onChange(selected ? current.filter((item) => item !== option.id) : [...current, option.id].slice(0, field.max))} style={[styles.pill, selected && styles.pillSelected, disabled && styles.disabled]}><Text style={[styles.pillText, selected && styles.pillTextSelected]}>{option.label}</Text></Pressable>;
    })}</View>;
  }
  if (field.kind === "list" && field.item.kind === "text") {
    const current = Array.isArray(value) ? value.map(String) : [];
    return <View style={styles.stack}><TextInput editable={!disabled} multiline value={current.join("\n")} placeholder="Um item por linha" placeholderTextColor={colors.textMuted} onChangeText={(text) => onChange(text.split("\n").map((item) => item.trim()).filter(Boolean).slice(0, field.max))} style={[styles.input, styles.multiline, disabled && styles.disabled]} /><Text style={styles.hint}>Até {field.max} itens.</Text></View>;
  }
  if (field.kind === "list" && field.item.kind === "object") {
    const itemFields = field.item.fields;
    const current = Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && !Array.isArray(item)) : [];
    return <View style={styles.stack}>{current.map((item, index) => <View key={String(item.id ?? index)} style={styles.nested}>
      <ToolFieldEditor field={field.item} value={item} onChange={(next) => onChange(current.map((row, rowIndex) => rowIndex === index ? next : row))} emotions={emotions} context={context} disabled={disabled} />
      {!disabled ? <Pressable onPress={() => onChange(current.filter((_, rowIndex) => rowIndex !== index))}><Text style={styles.linkDanger}>Remover item</Text></Pressable> : null}
    </View>)}
    {!disabled && current.length < field.max ? <Pressable onPress={() => {
      const next: Record<string, unknown> = {};
      if (itemFields.some((item) => item.key === "id")) next.id = `item-${Date.now()}-${current.length + 1}`;
      onChange([...current, next]);
    }} style={styles.addButton}><Text style={styles.addButtonText}>+ Adicionar item</Text></Pressable> : null}</View>;
  }
  if (field.kind === "object") {
    const current = objectValue(value);
    return <View style={styles.stack}>{field.fields.filter((item) => item.key !== "id").map((item) => <View key={item.key} style={styles.stack}><Text style={styles.label}>{fieldLabel(item.key)}{item.required ? " *" : ""}</Text><ToolFieldEditor field={item.field} value={current[item.key]} onChange={(next) => onChange({ ...current, [item.key]: next })} emotions={emotions} context={context} disabled={disabled} /></View>)}</View>;
  }
  return <Text style={styles.hint}>Este campo não possui um editor disponível nesta versão.</Text>;
}

export function ToolTimer({ seconds, disabled = false, guidance = "" }: { seconds: number[]; disabled?: boolean; guidance?: string }) {
  const choices = useMemo(() => seconds.filter((item) => item > 0), [seconds]);
  const [duration, setDuration] = useState(choices[0] ?? 60);
  const [remaining, setRemaining] = useState(duration);
  const [running, setRunning] = useState(false);
  const breathScale = useMemo(() => new Animated.Value(0.76), []);
  const isBreathing = /respir|inspir|expir/i.test(guidance);

  useEffect(() => { setRemaining(duration); setRunning(false); }, [duration]);
  useEffect(() => {
    if (!running) return;
    const handle = setInterval(() => setRemaining((old) => {
      if (old <= 1) { setRunning(false); return 0; }
      return old - 1;
    }), 1000);
    return () => clearInterval(handle);
  }, [running]);

  useEffect(() => {
    breathScale.stopAnimation();
    if (!running || !isBreathing) {
      Animated.timing(breathScale, { toValue: 0.76, duration: 220, useNativeDriver: true }).start();
      return;
    }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(breathScale, { toValue: 1, duration: 4000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(breathScale, { toValue: 0.76, duration: 4000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [breathScale, isBreathing, running]);

  const mm = String(Math.floor(remaining / 60)).padStart(2, "0");
  const ss = String(remaining % 60).padStart(2, "0");

  return <View style={styles.timer}>
    {isBreathing ? <View style={styles.breathingArea}>
      <View style={styles.breathingHalo} />
      <Animated.View style={[styles.breathingOrb, { transform: [{ scale: breathScale }] }]}>
        <Text style={styles.breathingGlyph}>∿</Text>
      </Animated.View>
      <Text style={styles.breathingLabel}>{running ? "Acompanhe o movimento" : "Respire no seu ritmo"}</Text>
    </View> : null}
    <Text style={styles.timerValue}>{mm}:{ss}</Text>
    {choices.length > 1 ? <View style={styles.pills}>{choices.map((choice) => <Pressable key={choice} disabled={running || disabled} onPress={() => { setDuration(choice); setRemaining(choice); }} style={[styles.pill, duration === choice && styles.pillSelected]}><Text style={[styles.pillText, duration === choice && styles.pillTextSelected]}>{choice < 60 ? `${choice}s` : `${choice / 60} min`}</Text></Pressable>)}</View> : null}
    <Pressable disabled={disabled} onPress={() => remaining === 0 ? setRemaining(duration) : setRunning((old) => !old)} style={({ pressed }) => [styles.timerControl, pressed && styles.timerControlPressed, disabled && styles.disabled]}><Text style={styles.timerControlText}>{remaining === 0 ? "Reiniciar" : running ? "Pausar" : "Iniciar"}</Text></Pressable>
  </View>;
}

const styles = StyleSheet.create({
  stack: { gap: spacing.sm },
  input: { minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, paddingHorizontal: 13, paddingVertical: 11, color: colors.text, backgroundColor: colors.surface, fontSize: 16 },
  multiline: { minHeight: 108, textAlignVertical: "top" },
  hint: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  pill: { borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 13, paddingVertical: 9, backgroundColor: colors.surface },
  pillSelected: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  pillText: { color: colors.text, fontSize: 14, fontWeight: "600" },
  pillTextSelected: { color: colors.primary },
  disabled: { opacity: 0.5 },
  switchRow: { minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, paddingHorizontal: 13, flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: colors.surface },
  optionText: { color: colors.text, fontSize: 15 },
  nested: { borderLeftWidth: 2, borderLeftColor: colors.primarySoft, paddingLeft: spacing.md, gap: spacing.sm },
  label: { color: colors.text, fontSize: 14, fontWeight: "600" },
  linkDanger: { color: colors.danger, fontWeight: "600", paddingVertical: spacing.xs },
  addButton: { minHeight: 42, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.primary, borderRadius: radius.sm, paddingHorizontal: spacing.md, backgroundColor: colors.surface },
  addButtonText: { color: colors.primary, fontWeight: "700" },
  timer: { alignItems: "center", gap: spacing.md, paddingVertical: spacing.md },
  timerValue: { fontSize: 32, fontWeight: "700", color: colors.text, fontVariant: ["tabular-nums"], letterSpacing: -0.6 },
  breathingArea: { width: 190, height: 190, alignItems: "center", justifyContent: "center", marginBottom: spacing.xs },
  breathingHalo: { position: "absolute", width: 166, height: 166, borderRadius: 999, backgroundColor: colors.primaryFaint },
  breathingOrb: { width: 136, height: 136, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: colors.primarySoft, borderWidth: 1, borderColor: colors.border },
  breathingGlyph: { color: colors.primary, fontSize: 38, fontWeight: "500" },
  breathingLabel: { position: "absolute", bottom: 1, color: colors.textMuted, fontSize: 12, fontWeight: "600" },
  timerControl: { minHeight: 42, minWidth: 132, paddingHorizontal: spacing.lg, alignItems: "center", justifyContent: "center", borderRadius: radius.pill, backgroundColor: colors.primary },
  timerControlPressed: { opacity: 0.8 },
  timerControlText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
});
