import { paletteForTheme } from "@/features/professional-space/model/professional-space";
import { useCallback, useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api, authenticatedAssetSource } from "@/lib/api";
import type { AccentTheme, ProfessionalSpace } from "@/lib/types";
import { Button, Card, ErrorText, Field, Loading, Screen, TextButton, uiStyles } from "@/shared/ui";
import { colors, radius, spacing } from "@/theme/tokens";
import { mobileEnvironment } from "@/lib/environment";

const themes: { id: AccentTheme; label: string; color: string }[] = [
  { id: "SAGE", label: "Sálvia", color: "#365d4c" },
  { id: "TEAL", label: "Verde azulado", color: "#2f6661" },
  { id: "BLUE", label: "Azul sereno", color: "#49677d" },
  { id: "PLUM", label: "Ameixa", color: "#70566d" },
  { id: "TERRACOTTA", label: "Terracota", color: "#8a5d4a" },
  { id: "NEUTRAL", label: "Neutro", color: "#59635e" },
];
const slugPattern = /^[a-z](?![a-z0-9-]*--)[a-z0-9-]{1,38}[a-z0-9]$/;

export default function ProfessionalAddressScreen() {
  const router = useRouter();
  const [data, setData] = useState<ProfessionalSpace | null>(null);
  const [spaceName, setSpaceName] = useState("");
  const [welcomeMessage, setWelcomeMessage] = useState("");
  const [publicBio, setPublicBio] = useState("");
  const [guidance, setGuidance] = useState("");
  const [registration, setRegistration] = useState("");
  const [showCrp, setShowCrp] = useState(false);
  const [showBio, setShowBio] = useState(false);
  const [active, setActive] = useState(false);
  const [siteUrl, setSiteUrl] = useState("");
  const [schedulingUrl, setSchedulingUrl] = useState("");
  const [whatsappUrl, setWhatsappUrl] = useState("");
  const [instagramUrl, setInstagramUrl] = useState("");
  const [accentHex, setAccentHex] = useState("");
  const [accentTheme, setAccentTheme] = useState<AccentTheme>("SAGE");
  const [slug, setSlug] = useState("");
  const [slugStatus, setSlugStatus] = useState<"" | "available" | "unavailable">("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const row = await api<ProfessionalSpace>("/me/professional-space");
      setData(row); setSpaceName(row.spaceName ?? ""); setWelcomeMessage(row.welcomeMessage ?? ""); setAccentTheme(row.accentTheme); setAccentHex(row.accentHex ?? ""); setSlug(row.slug ?? "");
      setPublicBio(row.publicBio ?? ""); setGuidance(row.guidance ?? ""); setRegistration(row.registration ?? ""); setShowCrp(row.showCrp); setShowBio(row.showBio); setActive(row.active);
      setSiteUrl(row.siteUrl ?? ""); setSchedulingUrl(row.schedulingUrl ?? ""); setWhatsappUrl(row.whatsappUrl ?? ""); setInstagramUrl(row.instagramUrl ?? ""); setSlugStatus("");
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar seu espaço profissional."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);
  const optional = (value: string) => value.trim() || null;

  async function verifySlug() {
    const normalized = slug.trim().toLowerCase(); setError(""); setSlugStatus("");
    if (!slugPattern.test(normalized)) { setError("Use de 3 a 40 caracteres, começando por uma letra, terminando em letra ou número e sem hífens duplicados."); return; }
    if (normalized === data?.slug) { setSlugStatus("available"); return; }
    try {
      const result = await api<{ available: boolean }>(`/me/professional-space/slug-availability?slug=${encodeURIComponent(normalized)}`);
      setSlugStatus(result.available ? "available" : "unavailable");
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível verificar o endereço."); }
  }

  async function save() {
    if (!data?.enabled) return;
    if (data.customColorEnabled && accentHex && !/^#[0-9a-f]{6}$/i.test(accentHex)) { setError("Informe uma cor no formato #RRGGBB."); return; }
    const normalized = slug.trim().toLowerCase();
    if (normalized && !slugPattern.test(normalized)) { setError("Use de 3 a 40 caracteres, começando por uma letra, terminando em letra ou número e sem hífens duplicados."); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      await api<ProfessionalSpace>("/me/professional-space", { method: "PUT", body: JSON.stringify({
        spaceName: optional(spaceName), welcomeMessage: optional(welcomeMessage), accentTheme, ...(data.customColorEnabled ? { accentHex: accentHex || null } : {}), active,
        publicBio: optional(publicBio), guidance: optional(guidance), registration: optional(registration), showCrp, showBio,
        siteUrl: optional(siteUrl), schedulingUrl: optional(schedulingUrl), whatsappUrl: optional(whatsappUrl), instagramUrl: optional(instagramUrl),
      }) });
      if (normalized && normalized !== data.slug) await api("/me/professional-slug", { method: "PUT", body: JSON.stringify({ slug: normalized }) });
      else if (!normalized && data.slug) await api("/me/professional-slug", { method: "DELETE" });
      setMessage("Espaço profissional atualizado."); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível salvar seu espaço profissional."); }
    finally { setBusy(false); }
  }

  if (loading) return <Loading />;
  const enabled = data?.enabled === true;
  const selected = { color: paletteForTheme(accentTheme, data?.customColorEnabled ? accentHex : null).strong };
  const logoSource = data?.logoAvailable ? authenticatedAssetSource("/me/professional-space/logo") : null;

  return <Screen>
    <View style={styles.header}>
      <Pressable accessibilityRole="button" hitSlop={10} onPress={() => router.back()} style={styles.backButton}><Ionicons name="chevron-back" size={22} color={colors.primary} /></Pressable>
      <View style={styles.headerCopy}><Text style={styles.eyebrow}>IDENTIDADE PROFISSIONAL</Text><Text style={styles.title}>Seu espaço profissional no Acolira</Text><Text style={styles.subtitle}>Crie um ambiente próprio para seus pacientes dentro do Acolira.</Text></View>
    </View>

    {error ? <ErrorText message={error} /> : null}
    {message ? <View style={styles.message}><Text style={styles.messageText}>{message}</Text></View> : null}
    {!enabled ? <Card muted><View style={styles.locked}><Ionicons name="lock-closed-outline" size={20} color={colors.textMuted} /><View style={styles.flex}><Text style={styles.lockedTitle}>Disponível no Plano Avançado</Text><Text style={uiStyles.muted}>Endereço, identidade e orientações fazem parte do Espaço Profissional.</Text><TextButton onPress={() => router.push("/(psychologist)/account/billing" as never)}>Ver planos</TextButton></View></View></Card> : null}

    <Card>
      <View style={styles.switchRow}><View style={styles.flex}><Text style={uiStyles.cardTitle}>Espaço ativo</Text><Text style={uiStyles.muted}>Desativar preserva todas as configurações.</Text></View><Switch value={active} onValueChange={setActive} disabled={!enabled || busy} /></View>
    </Card>

    <Card>
      <Text style={uiStyles.cardTitle}>Identidade</Text>
      <Field label="Nome do espaço" value={spaceName} maxLength={80} placeholder="Espaço de Marina" onChangeText={setSpaceName} editable={enabled && !busy} />
      <Text style={styles.label}>Cor de destaque</Text>
      <View style={styles.themeGrid}>{themes.map((theme) => <Pressable key={theme.id} accessibilityRole="radio" accessibilityState={{ checked: !accentHex && accentTheme === theme.id, disabled: !enabled || busy }} disabled={!enabled || busy} onPress={() => { setAccentTheme(theme.id); if(data?.customColorEnabled) setAccentHex(""); }} style={[styles.theme, !accentHex && accentTheme === theme.id && styles.themeSelected]}><View style={[styles.swatch, { backgroundColor: theme.color }]} /><Text style={styles.themeText}>{theme.label}</Text></Pressable>)}</View>
      <Field label="Cor personalizada (HEX)" value={accentHex} placeholder="#365D4C" maxLength={7} autoCapitalize="characters" autoCorrect={false} onChangeText={value => setAccentHex(value.toUpperCase())} editable={enabled && data?.customColorEnabled === true && !busy} />
      <View style={[styles.swatch, { backgroundColor: selected.color }]} accessible accessibilityLabel={`Prévia da cor: ${selected.color}`} />
      <Text style={uiStyles.muted}>{data?.customColorEnabled ? "Tons claros são ajustados para manter a leitura. Apague o HEX para usar a paleta pronta." : "Cor personalizada indisponível no plano atual. A cor salva será preservada."}</Text>
      <Text style={uiStyles.muted}>{data?.logoAvailable ? "A imagem configurada está ativa. A troca continua disponível na versão web." : "Você pode adicionar uma imagem pela versão web."}</Text>
    </Card>

    <Card>
      <Text style={uiStyles.cardTitle}>Apresentação</Text>
      <Field label="Mensagem de boas-vindas" value={welcomeMessage} maxLength={240} multiline placeholder="Este é um espaço para acompanhar como você tem se sentido entre nossas sessões." onChangeText={setWelcomeMessage} editable={enabled && !busy} style={styles.multiline} />
      <Field label="Breve apresentação pública" value={publicBio} maxLength={400} multiline placeholder="Uma apresentação breve sobre seu trabalho." onChangeText={setPublicBio} editable={enabled && !busy} style={styles.multiline} />
      <ToggleRow label="Exibir apresentação na página pública" value={showBio} onChange={setShowBio} disabled={!enabled || busy} />
      <Field label="CRP / registro profissional" value={registration} maxLength={40} placeholder="Ex.: CRP 03/12345" onChangeText={setRegistration} editable={enabled && !busy} />
      <ToggleRow label="Exibir registro na página pública" value={showCrp} onChange={setShowCrp} disabled={!enabled || busy || !registration.trim()} />
    </Card>

    <Card>
      <Text style={uiStyles.cardTitle}>Orientação para pacientes</Text><Text style={uiStyles.muted}>Opcional e visível apenas para pacientes vinculados.</Text>
      <Field label="Orientação" value={guidance} maxLength={500} multiline placeholder="Durante esta semana, tente registrar principalmente os momentos em que perceber mudanças mais intensas de humor." onChangeText={setGuidance} editable={enabled && !busy} style={styles.multiline} />
    </Card>

    <Card>
      <Text style={uiStyles.cardTitle}>Endereço</Text>
      <Field label="Identificador" value={slug} autoCapitalize="none" autoCorrect={false} placeholder="seunome" onChangeText={(value) => { setSlug(value.toLowerCase()); setSlugStatus(""); }} editable={enabled && !busy} />
      <Text style={uiStyles.muted}>{slug ? `${slug}.${mobileEnvironment.spaceDomain}` : `seunome.${mobileEnvironment.spaceDomain}`}</Text>
      <Button variant="secondary" disabled={!enabled || busy || !slug.trim()} onPress={() => void verifySlug()}>Verificar disponibilidade</Button>
      {slugStatus === "available" ? <Text style={styles.ok}>Endereço disponível.</Text> : null}
      {slugStatus === "unavailable" ? <Text style={styles.warning}>Esse endereço já está sendo utilizado ou é reservado.</Text> : null}
      <Text style={uiStyles.muted}>Endereços usados anteriormente continuam reservados para sua conta.</Text>
    </Card>

    <Card>
      <Text style={uiStyles.cardTitle}>Links profissionais</Text><Text style={uiStyles.muted}>Opcionais. Use apenas links HTTPS.</Text>
      <Field label="Site" value={siteUrl} autoCapitalize="none" autoCorrect={false} placeholder="https://seusite.com.br" onChangeText={setSiteUrl} editable={enabled && !busy} />
      <Field label="Agendamento" value={schedulingUrl} autoCapitalize="none" autoCorrect={false} placeholder="https://..." onChangeText={setSchedulingUrl} editable={enabled && !busy} />
      <Field label="WhatsApp profissional" value={whatsappUrl} autoCapitalize="none" autoCorrect={false} placeholder="https://wa.me/..." onChangeText={setWhatsappUrl} editable={enabled && !busy} />
      <Field label="Instagram profissional" value={instagramUrl} autoCapitalize="none" autoCorrect={false} placeholder="https://instagram.com/..." onChangeText={setInstagramUrl} editable={enabled && !busy} />
    </Card>

    <Card>
      <Text style={uiStyles.cardTitle}>Prévia no celular do paciente</Text><Text style={uiStyles.muted}>A identidade acompanha a experiência sem substituir o Acolira.</Text>
      <View style={styles.phonePreview}>
        <View style={styles.previewBrandRow}><Text style={[styles.previewAcolira, { color: selected.color }]}>acolira</Text><Text style={styles.previewToday}>HOJE</Text></View>
        <View style={[styles.previewHero, { borderColor: selected.color + "55", backgroundColor: selected.color + "0D" }]}><View style={styles.previewIdentityRow}><View style={[styles.previewMark, { borderColor: selected.color }]}>{logoSource ? <Image source={logoSource} resizeMode="cover" style={styles.previewLogo} /> : <Text style={[styles.previewInitials, { color: selected.color }]}>{(spaceName || "Seu espaço").slice(0, 2).toUpperCase()}</Text>}</View><View style={styles.previewCopy}><Text style={[styles.previewKicker, { color: selected.color }]}>SEU ESPAÇO DE ACOMPANHAMENTO</Text><Text numberOfLines={2} style={styles.previewTitle}>{spaceName.trim() || "Seu espaço profissional"}</Text></View></View><Text style={styles.previewMessage}>{welcomeMessage.trim() || "Um espaço para acompanhar seu cuidado entre as sessões."}</Text></View>
        {guidance.trim() ? <View style={[styles.previewGuidance, { borderColor: selected.color + "44" }]}><Text style={[styles.previewGuidanceLabel, { color: selected.color }]}>ORIENTAÇÃO PARA VOCÊ</Text><Text numberOfLines={3} style={styles.previewMessage}>{guidance.trim()}</Text></View> : null}
        <View style={[styles.previewCheckin, { backgroundColor: selected.color }]}><Text style={styles.previewCheckinKicker}>CHECK-IN EMOCIONAL</Text><Text style={styles.previewCheckinTitle}>Como você está agora?</Text></View>
      </View>
    </Card>

    <Button disabled={!enabled || busy} onPress={() => void save()}>{busy ? "Salvando…" : "Salvar espaço profissional"}</Button>
  </Screen>;
}

function ToggleRow({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  return <View style={styles.switchRow}><Text style={[styles.switchLabel, disabled && styles.disabled]}>{label}</Text><Switch value={value} onValueChange={onChange} disabled={disabled} /></View>;
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm }, backButton: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryFaint, marginTop: 2 }, headerCopy: { flex: 1, gap: 5 }, eyebrow: { color: colors.primary, fontSize: 11, fontWeight: "800", letterSpacing: 1.15 }, title: { color: colors.text, fontSize: 27, lineHeight: 32, fontWeight: "800", letterSpacing: -0.7 }, subtitle: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  message: { backgroundColor: colors.primaryFaint, borderRadius: 12, padding: spacing.sm }, messageText: { color: colors.primary, fontSize: 13, lineHeight: 18, fontWeight: "600" }, locked: { flexDirection: "row", gap: spacing.sm }, lockedTitle: { color: colors.text, fontSize: 13, fontWeight: "700" }, flex: { flex: 1 }, multiline: { minHeight: 96, textAlignVertical: "top" }, label: { color: colors.text, fontSize: 13, fontWeight: "600" },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm }, switchLabel: { flex: 1, color: colors.text, fontSize: 13, lineHeight: 18, fontWeight: "600" }, disabled: { color: colors.textSubtle },
  themeGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }, theme: { width: "48%", minHeight: 44, flexDirection: "row", alignItems: "center", gap: spacing.xs, paddingHorizontal: spacing.sm, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, themeSelected: { borderColor: colors.primary, borderWidth: 2 }, swatch: { width: 18, height: 18, borderRadius: 9 }, themeText: { flex: 1, color: colors.text, fontSize: 12, fontWeight: "600" }, ok: { color: colors.primary, fontSize: 12, fontWeight: "700" }, warning: { color: colors.warning, fontSize: 12, fontWeight: "700" },
  phonePreview: { gap: spacing.sm, padding: spacing.sm, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background }, previewBrandRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, previewAcolira: { fontSize: 16, fontWeight: "800", letterSpacing: -0.6 }, previewToday: { color: colors.textSubtle, fontSize: 8, fontWeight: "800", letterSpacing: 0.8 }, previewHero: { gap: spacing.sm, padding: 12, borderRadius: radius.md, borderWidth: 1 }, previewIdentityRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm }, previewMark: { width: 48, height: 48, borderRadius: 24, borderWidth: 2, alignItems: "center", justifyContent: "center", overflow: "hidden", backgroundColor: colors.surface }, previewLogo: { width: "100%", height: "100%", borderRadius: 24 }, previewInitials: { fontSize: 13, fontWeight: "800" }, previewCopy: { flex: 1, minWidth: 0, gap: 1 }, previewKicker: { fontSize: 7, fontWeight: "900", letterSpacing: 0.65 }, previewTitle: { color: colors.text, fontSize: 15, lineHeight: 19, fontWeight: "800" }, previewMessage: { color: colors.textMuted, fontSize: 10, lineHeight: 15 }, previewGuidance: { gap: 4, padding: 10, borderRadius: radius.sm, borderWidth: 1, backgroundColor: colors.surface }, previewGuidanceLabel: { fontSize: 7, fontWeight: "900", letterSpacing: 0.6 }, previewCheckin: { minHeight: 62, justifyContent: "center", borderRadius: radius.md, paddingHorizontal: 14 }, previewCheckinKicker: { color: "rgba(255,255,255,0.7)", fontSize: 7, fontWeight: "900", letterSpacing: 0.7 }, previewCheckinTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "800", marginTop: 2 },
});
