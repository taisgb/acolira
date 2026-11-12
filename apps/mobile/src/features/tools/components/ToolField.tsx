import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import type { Emotion, ToolField } from "@/lib/types";
import { colors, radius, spacing } from "@/theme/tokens";
import { useProfessionalSpace } from "@/providers/professional-space-provider";
import type { SpacePalette } from "@/features/professional-space/model/professional-space";
import { hapticSelection, hapticSuccess } from "@/lib/haptics";
import { useImmersiveNavigation } from "@/hooks/use-immersive-navigation";
import { fieldLabel, referenceOptions, toggleSelection, bodyRegions, markerLabel, record, type Values } from "@/features/tools/model/tool-runtime";

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/** O tema do espaço define somente a apresentação; não interfere nas respostas ou permissões. */
function selectedPillStyle(palette: SpacePalette) {
  return { backgroundColor: palette.soft, borderColor: palette.strong };
}

/** Acento opcional (tela da psicóloga). Ausente = paleta do espaço, como antes. */
export type ToolFieldAccent = { strong: string; soft: string; pressed?: string; faint?: string; border?: string };

function withAccent(base: SpacePalette, accent?: ToolFieldAccent): SpacePalette {
  if (!accent) return base;
  return { ...base, strong: accent.strong, soft: accent.soft, pressed: accent.pressed ?? accent.strong, faint: accent.faint ?? accent.soft, ...(accent.border ? { border: accent.border } : {}) };
}

function ChoicePills({ options, value, onChange, disabled, accent }: { options: { id: string; label: string }[]; value: unknown; onChange(value: unknown): void; disabled?: boolean; accent?: ToolFieldAccent }) {
  const palette = withAccent(useProfessionalSpace().palette, accent);
  return <View style={styles.pills}>{options.map((option) => {
    const selected = value === option.id;
    return <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled }} disabled={disabled} key={option.id} onPress={() => { hapticSelection(); onChange(option.id); }} style={({ pressed }) => [styles.pill, selected && selectedPillStyle(palette), pressed && !selected && { backgroundColor: palette.faint }, pressed && styles.pressed, disabled && styles.disabled]}>
      <Text style={[styles.pillText, selected && { color: palette.strong }]}>{option.label}</Text>
    </Pressable>;
  })}</View>;
}

function DateTimeField({ value, onChange, disabled }: { value: unknown; onChange(value: unknown): void; disabled?: boolean }) {
  const format = (input: unknown) => {
    if (typeof input !== "string" || !input) return "";
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(input)) return input;
    const date = new Date(input);
    if (Number.isNaN(date.getTime())) return String(input);
    const two = (n: number) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
  };
  const [text, setText] = useState(format(value));
  useEffect(() => setText(format(value)), [value]);
  return <View style={styles.stack}>
    <TextInput editable={!disabled} value={text} placeholder="AAAA-MM-DD HH:mm" placeholderTextColor={colors.textMuted} onChangeText={next => { setText(next); onChange(next || undefined); }} onEndEditing={() => {
      const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(text.trim());
      if (!match) { if (!text.trim()) onChange(undefined); return; }
      const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]));
      if (!Number.isNaN(date.getTime()) && date.getFullYear() === Number(match[1]) && date.getMonth() === Number(match[2])-1 && date.getDate() === Number(match[3]) && date.getHours() === Number(match[4]) && date.getMinutes() === Number(match[5])) onChange(date.toISOString());
    }} style={[styles.input, disabled && styles.disabled]} />
    <Text style={styles.hint}>Formato: ano-mês-dia hora:minuto</Text>
  </View>;
}

export function ToolFieldEditor({ field, value, onChange, emotions = [], context = {}, disabled = false, accent }: { field: ToolField; value: unknown; onChange(value: unknown): void; emotions?: Emotion[]; context?: Record<string, unknown>; disabled?: boolean; accent?: ToolFieldAccent }) {
  const palette = withAccent(useProfessionalSpace().palette, accent);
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
    return <View style={styles.switchRow}><Text style={styles.optionText}>{value === true ? "Sim" : "Não"}</Text><Switch disabled={disabled} value={value === true} onValueChange={onChange} trackColor={{ false: colors.border, true: palette.soft }} thumbColor={value === true ? palette.strong : colors.surface} /></View>;
  }
  if (field.kind === "choice") return <ChoicePills options={field.options} value={value} onChange={onChange} disabled={disabled} accent={accent} />;
  if (field.kind === "emotion") return <ChoicePills options={emotions.map((emotion) => ({ id: emotion.id, label: emotion.name }))} value={value} onChange={onChange} disabled={disabled} accent={accent} />;
  if (field.kind === "date_time") return <DateTimeField value={value} onChange={onChange} disabled={disabled} />;
  if (field.kind === "reference") {
    return <ChoicePills options={referenceOptions(context[field.key])} value={value} onChange={onChange} disabled={disabled} accent={accent} />;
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
      }} style={({ pressed }) => [styles.pill, selected && selectedPillStyle(palette), pressed && !selected && { backgroundColor: palette.faint }, pressed && styles.pressed, disabled && styles.disabled]}><Text style={[styles.pillText, selected && { color: palette.strong }]}>{option.label}</Text></Pressable>;
    })}</View>;
  }
  if (field.kind === "list" && field.item.kind === "emotion") {
    const current = Array.isArray(value) ? value.map(String) : [];
    return <View style={styles.pills}>{emotions.map(e => <Pressable key={e.id} disabled={disabled || (!current.includes(e.id) && current.length >= field.max)} accessibilityRole="checkbox" accessibilityState={{ checked: current.includes(e.id), disabled }} onPress={() => onChange(toggleSelection(current, e.id, field))} style={({ pressed }) => [styles.pill, current.includes(e.id) && selectedPillStyle(palette), pressed && !current.includes(e.id) && { backgroundColor: palette.faint }, pressed && styles.pressed, (disabled || (!current.includes(e.id) && current.length >= field.max)) && styles.disabled]}><Text style={[styles.pillText, current.includes(e.id) && { color: palette.strong }]}>{e.name}</Text></Pressable>)}</View>;
  }
  if (field.kind === "list" && field.item.kind === "reference") {
    const current = Array.isArray(value) ? value.map(String) : [];
    const options = referenceOptions(context[field.item.key]);
    return <View style={styles.pills}>{options.map((option) => {
      const selected = current.includes(option.id);
      return <Pressable disabled={disabled} accessibilityRole="checkbox" accessibilityState={{ checked: selected, disabled }} key={option.id} onPress={() => onChange(toggleSelection(current, option.id, field))} style={({ pressed }) => [styles.pill, selected && selectedPillStyle(palette), pressed && !selected && { backgroundColor: palette.faint }, pressed && styles.pressed, disabled && styles.disabled]}><Text style={[styles.pillText, selected && { color: palette.strong }]}>{option.label}</Text></Pressable>;
    })}</View>;
  }
  if (field.kind === "list" && field.item.kind === "text") {
    const current = Array.isArray(value) ? value.map(String) : [];
    return <View style={styles.stack}><TextInput editable={!disabled} multiline value={current.join("\n")} placeholder="Um item por linha" placeholderTextColor={colors.textMuted} onChangeText={(text) => onChange(text.split("\n").slice(0, field.max))} style={[styles.input, styles.multiline, disabled && styles.disabled]} /><Text style={styles.hint}>Até {field.max} itens.</Text></View>;
  }
  if (field.kind === "list" && field.item.kind === "object") {
    const itemFields = field.item.fields;
    const current = Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && !Array.isArray(item)) : [];
    return <View style={styles.stack}>{current.map((item, index) => <View key={String(item.id ?? index)} style={[styles.nested, { borderLeftColor: palette.soft }]}>
      <ToolFieldEditor field={field.item} value={item} onChange={(next) => onChange(current.map((row, rowIndex) => rowIndex === index ? next : row))} emotions={emotions} context={context} disabled={disabled} accent={accent} />
      {!disabled ? <Pressable onPress={() => onChange(current.filter((_, rowIndex) => rowIndex !== index))}><Text style={styles.linkDanger}>Remover item</Text></Pressable> : null}
    </View>)}
    {!disabled && current.length < field.max ? <Pressable onPress={() => {
      const next: Record<string, unknown> = {};
      if (itemFields.some((item) => item.key === "id")) next.id = `item-${Date.now()}-${current.length + 1}`;
      onChange([...current, next]);
    }} style={[styles.addButton, { borderColor: palette.strong }]}><Text style={[styles.addButtonText, { color: palette.strong }]}>+ Adicionar item</Text></Pressable> : null}</View>;
  }
  if (field.kind === "object") {
    const current = objectValue(value);
    return <View style={styles.stack}>{field.fields.filter((item) => item.key !== "id").map((item) => <View key={item.key} style={styles.stack}><Text style={styles.label}>{((item.key === "partA" || item.key === "partB") ? String(context[item.key] || fieldLabel(item.key)) : fieldLabel(item.key))}{item.required ? " *" : ""}</Text><ToolFieldEditor field={item.field} value={current[item.key]} onChange={(next) => { const result = { ...current, [item.key]: next }; if (next === undefined || (!item.required && next === "")) delete result[item.key]; if (item.key === "primary" && Array.isArray(result.secondary)) result.secondary = result.secondary.filter(v => v !== next); onChange(result); }} emotions={item.key === "secondary" ? emotions.filter(e => e.id !== current.primary) : emotions} context={context} disabled={disabled} accent={accent} /></View>)}</View>;
  }
  return <Text style={styles.hint}>Este campo não possui um editor disponível nesta versão.</Text>;
}

export function ToolTimer({ seconds, disabled = false, breathing = false }: { seconds: number[]; disabled?: boolean; breathing?: boolean }) {
  const { palette } = useProfessionalSpace();
  const choices = useMemo(() => seconds.filter((item) => item >= 0), [seconds]);
  const [duration, setDuration] = useState(choices[0] ?? 60);
  const [remaining, setRemaining] = useState(duration);
  const [running, setRunning] = useState(false);
  const [breathPhase, setBreathPhase] = useState<"INHALE" | "EXHALE">("INHALE");
  const breathScale = useRef(new Animated.Value(0.72)).current;
  const haloOpacity = useRef(new Animated.Value(0.2)).current;
  const [natural, setNatural] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const deadline = useRef(0);
  const isBreathing = breathing && !natural;
  useEffect(() => { let active = true; void AccessibilityInfo.isReduceMotionEnabled().then(v => { if (active) setReducedMotion(v); }); const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReducedMotion); return () => { active = false; sub.remove(); }; }, []);
  useImmersiveNavigation(isBreathing && running);

  useEffect(() => {
    setRemaining(duration);
    setRunning(false);
    setBreathPhase("INHALE");
  }, [duration]);

  useEffect(() => {
    if (!running) return;
    const handle = setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000));
      setRemaining(left); setBreathPhase(Math.floor((duration - left) / 4) % 2 === 0 ? "INHALE" : "EXHALE");
      if (!left) { setRunning(false); hapticSuccess(); }
    }, 200);
    return () => clearInterval(handle);
  }, [running, duration]);

  useEffect(() => {
    breathScale.stopAnimation();
    haloOpacity.stopAnimation();
    if (!running || !isBreathing || reducedMotion) {
      Animated.parallel([
        Animated.timing(breathScale, { toValue: 0.72, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(haloOpacity, { toValue: 0.2, duration: 260, useNativeDriver: true }),
      ]).start();
      return;
    }
    const inhale = breathPhase === "INHALE";
    Animated.parallel([
      Animated.timing(breathScale, { toValue: inhale ? 1 : 0.72, duration: 4000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(haloOpacity, { toValue: inhale ? 0.68 : 0.2, duration: 4000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]).start();
  }, [breathPhase, breathScale, haloOpacity, isBreathing, running, reducedMotion]);

  const mm = String(Math.floor(remaining / 60)).padStart(2, "0");
  const ss = String(remaining % 60).padStart(2, "0");
  const elapsed = duration > 0 ? Math.min(1, Math.max(0, (duration - remaining) / duration)) : 0;

  function toggleTimer() {
    if (disabled) return;
    hapticSelection();
    if (remaining === 0) {
      setRemaining(duration);
      setBreathPhase("INHALE"); deadline.current = Date.now() + duration * 1000; setRunning(true);
      return;
    }
    if (!running) deadline.current = Date.now() + remaining * 1000;
    setRunning((old) => !old);
  }

  if (duration === 0) return <View style={styles.timer}><Text style={styles.optionText}>Sem cronômetro. Siga no seu ritmo.</Text></View>;
  return <View style={[styles.timer, isBreathing && styles.timerImmersive, isBreathing && { backgroundColor: palette.faint }]}>
    {isBreathing ? <View style={styles.breathingArea}>
      <Animated.View style={[styles.breathingHalo, { backgroundColor: palette.soft, opacity: haloOpacity, transform: [{ scale: breathScale }] }]} />
      <Animated.View style={[styles.breathingOrb, { transform: [{ scale: breathScale }] }]}>
        <Text style={[styles.breathingPhase, { color: palette.strong }]}>{running ? breathPhase === "INHALE" ? "Inspire" : "Expire" : "Respire"}</Text>
        <Text style={styles.breathingPhaseHint}>{running ? "acompanhe o ritmo" : "no seu tempo"}</Text>
      </Animated.View>
    </View> : null}

    <Text accessibilityLiveRegion="polite" style={styles.timerValue}>{mm}:{ss}</Text>
    <View style={styles.timerProgressTrack}><View style={[styles.timerProgressFill, { width: `${elapsed * 100}%` as `${number}%`, backgroundColor: palette.strong }]} /></View>

    {choices.length > 1 ? <View style={styles.pills}>{choices.map((choice) => <Pressable key={choice} disabled={running || disabled} onPress={() => { hapticSelection(); setDuration(choice); setRemaining(choice); }} style={({ pressed }) => [styles.pill, duration === choice && selectedPillStyle(palette), pressed && duration !== choice && { backgroundColor: palette.faint }, pressed && styles.pressed, (running || disabled) && styles.disabled]}><Text style={[styles.pillText, duration === choice && { color: palette.strong }]}>{choice < 60 ? `${choice}s` : `${choice / 60} min`}</Text></Pressable>)}</View> : null}

    <Pressable disabled={disabled} onPress={toggleTimer} style={({ pressed }) => [styles.timerControl, { backgroundColor: pressed ? palette.pressed : palette.strong }, pressed && styles.timerControlPressed, disabled && styles.disabled]}>
      <Text style={styles.timerControlText}>{remaining === 0 ? "Recomeçar" : running ? "Pausar" : "Começar / retomar"}</Text>
    </Pressable>
    <Pressable disabled={disabled} onPress={() => setRunning(false)} accessibilityRole="button"><Text style={[styles.addButtonText, { color: palette.strong }]}>Interromper prática</Text></Pressable>
    {breathing && <View style={styles.switchRow}><Text style={styles.optionText}>Respirar naturalmente, sem animação</Text><Switch value={natural} onValueChange={setNatural} /></View>}
    <Text style={styles.hint}>{remaining === 0 ? "Tempo sugerido encerrado. " : ""}O tempo é orientador. Você pode pular esta etapa ou encerrar sem concluir.</Text>
  </View>;
}

export function BodyMap({ value, config, disabled, onChange }: { value: unknown; config: Values; disabled: boolean; onChange(value: unknown): void }) {
  const { palette } = useProfessionalSpace();
  const views = Array.isArray(config.views) ? config.views.map(String).filter(v => ["front", "back"].includes(v)) : ["front", "back"];
  const [view, setView] = useState(views[0] || "front");
  const selected = Array.isArray(value) ? value.filter(record) : [];
  const regions = bodyRegions.filter(r => view === "back" ? !["torax", "abdomen"].includes(r.id) : r.id !== "costas");
  function toggle(id: string) { const old = selected.find(s => s.bodyRegionId === id && s.view === view); if (old) onChange(selected.filter(s => s.id !== old.id)); else if (selected.length < 8) onChange([...selected, { id: `marker-${Date.now()}-${id}-${view}`, bodyRegionId: id, view }]); }
  return <View style={styles.stack}>
    <ChoicePills options={views.map(v => ({ id:v, label:fieldLabel(v) }))} value={view} onChange={v => setView(String(v))} />
    <View style={{ width:220, height:396, alignSelf:"center" }}>
      <View pointerEvents="none" style={{ position:"absolute", top:8, left:87, width:46, height:46, borderRadius:23, backgroundColor:palette.soft }} />
      <View pointerEvents="none" style={{ position:"absolute", top:50, left:98, width:24, height:25, backgroundColor:palette.soft }} />
      <View pointerEvents="none" style={{ position:"absolute", top:73, left:70, width:80, height:144, borderRadius:25, backgroundColor:palette.soft }} />
      {[{left:49,rotate:"18deg"},{left:146,rotate:"-18deg"}].map((a,i) => <View pointerEvents="none" key={i} style={{ position:"absolute", top:86, left:a.left, width:25, height:126, borderRadius:15, backgroundColor:palette.soft, transform:[{rotate:a.rotate}] }} />)}
      {[79,116].map(left => <View pointerEvents="none" key={left} style={{ position:"absolute", top:196, left, width:26, height:174, borderRadius:15, backgroundColor:palette.soft }} />)}
      {regions.map(r => { const checked = selected.some(s => s.bodyRegionId === r.id && s.view === view); return <Pressable key={r.id} accessibilityRole="checkbox" accessibilityLabel={`${fieldLabel(r.id)} · ${fieldLabel(view)}`} accessibilityState={{ checked, disabled }} disabled={disabled || (!checked && selected.length >= 8)} onPress={() => toggle(r.id)} style={{ position:"absolute", left:(view === "back" ? 100-r.x : r.x)*2.2-16, top:r.y*3.96-16, width:32, height:32, borderRadius:16, alignItems:"center", justifyContent:"center", backgroundColor:checked ? palette.strong : colors.surface, borderWidth:1, borderColor:palette.strong }}><Text style={{ color:checked ? colors.textOnAction : palette.strong }}>{checked ? "●" : "+"}</Text></Pressable>; })}
    </View>
    <Text style={styles.label}>Seleção por texto — até 8 regiões</Text>
    {regions.map(r => { const checked = selected.some(s => s.bodyRegionId === r.id && s.view === view); return <Pressable key={r.id} accessibilityRole="checkbox" accessibilityState={{ checked, disabled }} disabled={disabled || (!checked && selected.length >= 8)} onPress={() => toggle(r.id)} style={[styles.pill, checked && selectedPillStyle(palette), {minHeight:44}]}><Text style={[styles.pillText, checked && { color: palette.strong }]}>{checked ? "✓ " : ""}{fieldLabel(r.id)}</Text></Pressable>; })}
    {selected.map((m,i) => <View style={styles.stack} key={String(m.id)}><Text style={styles.label}>{markerLabel(m,i)}</Text>{!disabled && <Pressable accessibilityRole="button" onPress={() => onChange(selected.filter(s => s.id !== m.id))}><Text style={styles.linkDanger}>Remover</Text></Pressable>}</View>)}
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
  timerImmersive: { paddingVertical: spacing.lg, paddingHorizontal: spacing.sm, borderRadius: radius.lg, backgroundColor: colors.primaryFaint },
  timerValue: { fontSize: 32, fontWeight: "700", color: colors.text, fontVariant: ["tabular-nums"], letterSpacing: -0.6 },
  breathingArea: { width: 220, height: 220, alignItems: "center", justifyContent: "center", marginBottom: spacing.xs },
  breathingHalo: { position: "absolute", width: 176, height: 176, borderRadius: 999, backgroundColor: colors.primarySoft },
  breathingOrb: { width: 150, height: 150, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  breathingPhase: { color: colors.primary, fontSize: 22, lineHeight: 28, fontWeight: "800", letterSpacing: -0.35 },
  breathingPhaseHint: { color: colors.textMuted, fontSize: 12, marginTop: 3 },
  timerProgressTrack: { width: "78%", height: 4, overflow: "hidden", borderRadius: radius.pill, backgroundColor: colors.border },
  timerProgressFill: { height: "100%", borderRadius: radius.pill, backgroundColor: colors.primary },
  timerControl: { minHeight: 42, minWidth: 132, paddingHorizontal: spacing.lg, alignItems: "center", justifyContent: "center", borderRadius: radius.pill, backgroundColor: colors.primary },
  timerControlPressed: { opacity: 0.8, transform: [{ scale: 0.985 }] },
  pressed: { opacity: 0.8, transform: [{ scale: 0.985 }] },
  timerControlText: { color: colors.textOnAction, fontSize: 14, fontWeight: "700" },
});
