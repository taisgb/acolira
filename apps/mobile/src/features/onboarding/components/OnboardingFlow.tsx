import { EmotionFace } from "@/features/emotions/components/EmotionFace";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, useState } from "react";
import { Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { SecureProfessionalLogo } from "@/features/professional-space/components/SecureProfessionalLogo";
import { emotionLook } from "@/features/emotions/model/emotion-presentation";
import type { PatientProfessionalSpace, ProfessionalSpace } from "@/lib/types";
import type { SpacePalette } from "@/features/professional-space/model/professional-space";
import { colors } from "@/theme/tokens";

export type OnboardingRole = "PATIENT" | "PSYCHOLOGIST";
export type OnboardingStage = "intro" | "guidance" | null;
type Icon = keyof typeof Ionicons.glyphMap;
type Step = { title: string; description: string };

const patientSteps: Step[] = [
  { title: "Boas-vindas ao seu espaço", description: "Aqui você pode registrar como está se sentindo, acompanhar seus padrões e levar mais clareza para suas sessões." },
  { title: "Registro emocional", description: "Em poucos toques, registre a emoção mais presente no momento e, se desejar, conte um pouco mais sobre o contexto." },
  { title: "Acompanhe seu histórico", description: "Veja seus registros ao longo do tempo e perceba padrões, mudanças e situações importantes para você." },
  { title: "Para falar na próxima sessão", description: "Anote pensamentos, situações ou assuntos para conversar na terapia. Esses itens são compartilhados com o profissional vinculado." },
  { title: "Ferramentas e conteúdos", description: "Você pode encontrar atividades para apoiar seu processo e recursos indicados pelo profissional, conforme a disponibilidade." },
  { title: "Tudo pronto!", description: "Agora você já conhece os principais recursos. Quando quiser, pode rever esta apresentação no Perfil." },
];

const professionalSteps: Step[] = [
  { title: "Boas-vindas ao Acolira", description: "Seu espaço reúne o acompanhamento emocional de seus pacientes em um ambiente seguro e organizado." },
  { title: "Seu perfil profissional", description: "Confira seus dados e as informações que serão apresentadas às pessoas vinculadas ao seu espaço." },
  { title: "Personalize seu espaço", description: "Escolha sua cor de destaque, adicione sua marca e configure a mensagem que seus pacientes verão." },
  { title: "Convide pacientes", description: "Envie convites para criar vínculos. Você poderá acompanhar apenas os pacientes vinculados à sua conta." },
  { title: "Acompanhamento e ferramentas", description: "Consulte registros, histórico e indicadores, e utilize os recursos terapêuticos disponíveis no seu plano." },
  { title: "Tudo pronto!", description: "Você já pode preparar seu espaço profissional e começar a convidar seus pacientes." },
];

const emotionTiles: { code: string; label: string; icon: Icon }[] = [
  { code: "TRANQUILITY", label: "Tranquilidade", icon: "water-outline" },
  { code: "ANXIETY", label: "Ansiedade", icon: "pulse-outline" },
  { code: "SADNESS", label: "Tristeza", icon: "rainy-outline" },
  { code: "ANGER", label: "Raiva", icon: "flame-outline" },
  { code: "FEAR", label: "Medo", icon: "shield-outline" },
  { code: "GUILT", label: "Culpa", icon: "chatbubble-ellipses-outline" },
  { code: "FRUSTRATION", label: "Frustração", icon: "ban-outline" },
  { code: "SHAME", label: "Vergonha", icon: "eye-off-outline" },
  { code: "LONELINESS", label: "Solidão", icon: "person-outline" },
];

/** Ilustração única e fiel à arte aprovada, independente da cor da profissional. */
const welcomeIllustration = require("../../../../assets/onboarding/hero/welcome-illustration.png");
/** Decoração de fundo compartilhada pelas etapas, sem sobrepor o conteúdo. */
const botanicalTop = require("../../../../assets/onboarding/decoration/botanical-top-reference.png");

function themedLabel(text: string, palette: SpacePalette) {
  return <View style={[styles.pill, { backgroundColor: palette.soft }]}><Text style={[styles.pillText, { color: palette.strong }]}>{text}</Text></View>;
}

function SectionPreview({ role, step, palette, width, illustrationHeight }: { role: OnboardingRole; step: number; palette: SpacePalette; width: number; illustrationHeight: number }) {
  if (step === 0) {
    if (role === "PATIENT") return (
      <Image
        source={welcomeIllustration}
        resizeMode="contain"
        accessible
        accessibilityLabel="Ilustração de uma pessoa acolhendo suas emoções, com as mãos sobre o coração"
        style={[styles.welcomeArt, { height: illustrationHeight }]}
      />
    );
    return (
      <View style={[styles.professionalWelcome, { backgroundColor: palette.faint, borderColor: palette.border, minHeight: illustrationHeight * .78 }]}>
        <View style={[styles.welcomeRing, { backgroundColor: palette.soft }]}><Ionicons name="people-outline" size={54} color={palette.strong} /></View>
        <Text style={styles.professionalWelcomeTitle}>Seu acompanhamento, em um só lugar</Text>
        <Text style={styles.professionalWelcomeSubtitle}>Mais clareza para acompanhar seus pacientes entre as sessões.</Text>
      </View>
    );
  }

  if (role === "PATIENT" && step === 1) return (
    <View style={[styles.previewCard, { borderColor: palette.border }]}>
      <Text style={styles.previewHeading}>Qual emoção está mais presente agora?</Text>
      <View style={styles.emotionGrid}>
        {emotionTiles.map((emotion) => {
          const look = emotionLook(emotion.code);
          return (
            <View key={emotion.code} style={[styles.emotionTile, { backgroundColor: look.background }]}>
              <EmotionFace code={emotion.code} size={24} color={look.foreground} />
              <Text numberOfLines={2} style={[styles.emotionName, { color: look.foreground }]}>{emotion.label}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );

  if (role === "PATIENT" && step === 2) {
    const barData = [
      { code: "TRANQUILITY", height: 65, icon: "water-outline" as Icon },
      { code: "ANXIETY", height: 120, icon: "pulse-outline" as Icon },
      { code: "SADNESS", height: 91, icon: "rainy-outline" as Icon },
      { code: "ANGER", height: 109, icon: "flame-outline" as Icon },
      { code: "FEAR", height: 91, icon: "shield-outline" as Icon },
      { code: "GUILT", height: 55, icon: "chatbubble-ellipses-outline" as Icon },
    ];
    return (
      <View style={[styles.previewCard, { borderColor: palette.border, paddingVertical: 23 }]}>
        <Text style={styles.previewHeading}>Seus registros — exemplo</Text>
        <View style={styles.bars}>
          {barData.map(({ code, height, icon }) => {
            const look = emotionLook(code);
            return (
              <View key={code} style={styles.barColumn}>
                <View style={[styles.bar, { height: Math.round(height * Math.min(1, width / 370)), backgroundColor: look.background, borderBottomColor: look.foreground }]} />
                <EmotionFace code={code} color={look.foreground} size={19} />
              </View>
            );
          })}
        </View>
        <View style={[styles.chartFooter, { backgroundColor: palette.faint, borderColor: palette.border }]}>
          <Ionicons name="stats-chart-outline" size={24} color={palette.strong} />
          <View style={{ flex: 1 }}><Text style={styles.chartFooterOverline}>Exemplo ilustrativo</Text><Text style={styles.chartFooterText}>Acompanhe seus registros ao longo dos dias.</Text></View>
        </View>
      </View>
    );
  }

  if (role === "PATIENT" && step === 3) return (
    <View style={[styles.previewCard, { borderColor: palette.border }]}>
      <View style={styles.previewHeadingRow}>
        <View style={[styles.previewHeadingIcon, { backgroundColor: palette.soft }]}><Ionicons name="document-text-outline" size={25} color={palette.strong} /></View>
        <Text style={[styles.previewHeading, { flex: 1 }]}>Para falar na próxima sessão</Text>
      </View>
      {["Como me senti na reunião de hoje", "Dificuldade para dormir", "Quero conversar sobre meus limites"].map((item) => (
        <View key={item} style={[styles.exampleRow, { backgroundColor: palette.faint }]}>
          <View style={[styles.exampleDot, { backgroundColor: palette.strong }]} />
          <Text style={styles.exampleText}>{item}</Text>
        </View>
      ))}
      <Text style={[styles.sharedFootnote, { color: palette.strong }]}>Exemplos. Seus itens são compartilhados com a psicóloga vinculada.</Text>
    </View>
  );

  if (role === "PATIENT" && step === 4) return (
    <View style={[styles.previewCard, { borderColor: palette.border }]}>
      <View style={styles.previewHeadingRow}><View style={[styles.previewHeadingIcon, { backgroundColor: palette.soft }]}><Ionicons name="sparkles-outline" size={23} color={palette.strong} /></View><Text style={styles.previewHeading}>Ferramentas</Text></View>
      {[
        { icon: "document-text-outline" as Icon, text: "Registro de pensamento", detail: "Reflexão guiada", color: "#2C7863", bg: "#E8F5ED" },
        { icon: "water-outline" as Icon, text: "Respiração consciente", detail: "Exercício guiado", color: "#267885", bg: "#E4F5F5" },
        { icon: "heart-outline" as Icon, text: "Autocuidado", detail: "Práticas de bem-estar", color: "#A83C42", bg: "#FBE7E7" },
      ].map(({ icon, text, detail, color, bg }) => (
        <View key={text} style={styles.toolRow}><View style={[styles.toolIcon, { backgroundColor: bg }]}><Ionicons name={icon} size={23} color={color} /></View><View style={{ flex: 1 }}><Text style={styles.toolText}>{text}</Text><Text style={styles.toolDetail}>{detail}</Text></View></View>
      ))}
      <Text style={styles.previewFootnote}>Disponibilidade conforme os recursos e indicações da profissional.</Text>
    </View>
  );

  if (role === "PSYCHOLOGIST" && step === 1) return (
    <View style={[styles.previewCard, { borderColor: palette.border }]}>
      <View style={styles.previewHeadingRow}><View style={[styles.previewHeadingIcon, { backgroundColor: palette.soft }]}><Ionicons name="id-card-outline" color={palette.strong} size={25} /></View><Text style={styles.previewHeading}>Identidade profissional</Text></View>
      {[["Nome e registro", "Informações profissionais"], ["Apresentação pública", "Seu perfil e sua trajetória"], ["Conta e privacidade", "Configurações de segurança"]].map(([title, desc]) => (
        <View key={title} style={[styles.professionalExample, { backgroundColor: palette.faint }]}><Text style={styles.toolText}>{title}</Text><Text style={styles.toolDetail}>{desc}</Text></View>
      ))}
    </View>
  );

  if (role === "PSYCHOLOGIST" && step === 2) return (
    <View style={[styles.previewCard, { borderColor: palette.border }]}>
      <Text style={styles.previewHeading}>Escolha uma identidade própria</Text>
      <View style={styles.colorsPreview}>{[
        { label: "Sálvia", color: "#365D4C" }, { label: "Verde azulado", color: "#2F6661" }, { label: "Azul sereno", color: "#49677D" },
        { label: "Ameixa", color: "#70566D" }, { label: "Terracota", color: "#8A5D4A" }, { label: "Neutro", color: "#59635E" },
      ].map(({ label, color }) => <View key={label} style={styles.colorOption}><View style={[styles.colorDot, { backgroundColor: color }]} /><Text style={styles.colorLabel}>{label}</Text><Ionicons name="checkmark-circle" size={18} color={color === palette.strong ? color : "#E4E5E5"} /></View>)}</View>
      <Text style={styles.previewFootnote}>A cor selecionada será aplicada ao espaço e à experiência de seus pacientes.</Text>
    </View>
  );

  if (role === "PSYCHOLOGIST" && step === 3) return (
    <View style={[styles.previewCard, { borderColor: palette.border }]}>
      <Text style={styles.previewHeading}>Compartilhe o seu convite</Text>
      <View style={[styles.inviteGraphic, { backgroundColor: palette.faint }]}><Ionicons name="mail-outline" size={54} color={palette.strong} /></View>
      <View style={styles.toolRow}><Ionicons name="person-add-outline" color={palette.strong} size={22} /><Text style={styles.toolText}>Cadastre ou convide pacientes</Text></View>
      <View style={styles.toolRow}><Ionicons name="shield-checkmark-outline" color={palette.strong} size={22} /><Text style={styles.toolText}>Acesso limitado aos seus vínculos</Text></View>
    </View>
  );

  if (role === "PSYCHOLOGIST" && step === 4) return (
    <View style={[styles.previewCard, { borderColor: palette.border }]}>
      <Text style={styles.previewHeading}>Acompanhe o que importa</Text>
      <View style={styles.bars}>{[72, 110, 88, 132, 103, 121].map((height, idx) => (
        <View key={idx} style={[styles.bar, { width: 24, height, backgroundColor: idx % 2 ? palette.strong : palette.soft }]} />
      ))}</View>
      <View style={styles.toolRow}><Ionicons name="analytics-outline" size={22} color={palette.strong} /><Text style={styles.toolText}>Histórico, frequência e indicadores</Text></View>
      <View style={styles.toolRow}><Ionicons name="library-outline" size={22} color={palette.strong} /><Text style={styles.toolText}>Biblioteca e ferramentas terapêuticas</Text></View>
    </View>
  );

  return (
    <View style={[styles.finishedVisual, { backgroundColor: palette.faint }]}>
      <View style={[styles.finishedCircle, { backgroundColor: "#FFFFFF" }]}>
        <Ionicons name="leaf-outline" size={70} color={palette.strong} accessible={false} />
      </View>
    </View>
  );
}

export function OnboardingFlow({ role, stage, userName, palette, space, professionalSpace, onFinishIntro, onCloseGuidance }: {
  role: OnboardingRole;
  stage: OnboardingStage;
  userName: string;
  palette: SpacePalette;
  space?: PatientProfessionalSpace | null;
  professionalSpace?: ProfessionalSpace | null;
  onClose?(): void;
  onFinishIntro(skipFuture: boolean): void;
  onCloseGuidance(skipFuture: boolean): void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [hideIntro, setHideIntro] = useState(true);
  const [hideGuidance, setHideGuidance] = useState(false);
  const steps = role === "PATIENT" ? patientSteps : professionalSteps;
  const step = steps[stepIndex] ?? steps[0]!;
  const linked = role === "PATIENT" && Boolean(space);
  const name = role === "PATIENT" ? space?.professionalName ?? "" : userName;
  const spaceName = role === "PATIENT" ? space?.spaceName ?? "" : professionalSpace?.spaceName ?? "";
  const logoAvailable = role === "PATIENT" ? Boolean(space?.logoAvailable) : Boolean(professionalSpace?.logoAvailable);
  const logoPath = role === "PATIENT" ? "/patient/professional-space/logo" as const : "/me/professional-space/logo" as const;
  const compact = width < 360;
  const pageWidth = Math.min(width, 480);

  useEffect(() => {
    setStepIndex(0);
    setHideIntro(true);
    setHideGuidance(false);
  }, [stage, role]);

  useEffect(() => { scrollRef.current?.scrollTo({ y: 0, animated: false }); }, [stepIndex, stage]);

  if (!stage) return null;
  const isLast = stepIndex === steps.length - 1;
  const orientationText = space?.guidance?.trim() ?? "";
  const illustrationHeight = Math.max(240, Math.min(pageWidth * .95, height * .42, 380));

  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" statusBarTranslucent={false} onRequestClose={() => stage === "intro" ? onFinishIntro(true) : onCloseGuidance(false)}>
      <SafeAreaView style={[styles.safe, { backgroundColor: palette.faint }]}>
        {stage === "intro" && !isLast && (
          <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
            style={[styles.topDecoration, {
              // Reference phone: 326 px wide; ornament x=245..326, y=52..238.
              // Exclude the reference status bar (24 px) from the safe-area offset.
              width: pageWidth * 82 / 326,
              height: pageWidth * 186 / 326,
              top: insets.top + pageWidth * 28 / 326,
              right: (width - pageWidth) / 2,
            }]}>
            <Image source={botanicalTop} resizeMode="contain" accessible={false} style={{ width: "100%", height: "100%" }} />
          </View>
        )}
        {!(stage === "intro" && isLast) && <View style={styles.header}>
          <View style={styles.identity}>
            {linked || role === "PSYCHOLOGIST" ? (
              <SecureProfessionalLogo path={logoPath} name={name || spaceName} available={logoAvailable} accent={palette.strong} border={palette.border} soft={palette.soft} size={compact ? 80 : 92} />
            ) : (
              <View style={[styles.defaultLogo, { backgroundColor: palette.soft }]}><Ionicons name="leaf-outline" size={39} color={palette.strong} accessible={false} /></View>
            )}
            <View style={styles.identityCopy}>
              <Text style={[styles.identityKicker, { color: palette.strong }]}>{role === "PATIENT" ? "SEU ACOMPANHAMENTO" : "ESPAÇO PROFISSIONAL"}</Text>
              <Text numberOfLines={2} style={[styles.identityTitle, { fontSize: compact ? 18 : 20 }]}>{name || (role === "PATIENT" ? "Acolira" : "Seu espaço")}</Text>
              {spaceName ? <Text style={styles.identitySub} numberOfLines={2}>{spaceName}</Text> : <Text style={styles.identitySub}>Acompanhamento emocional</Text>}
            </View>
          </View>
        </View>}

        <View style={styles.contentFrame}>
          <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, stage === "intro" && isLast && styles.completionContent]} showsVerticalScrollIndicator={false}>
            {stage === "intro" ? (
              <>
                {!isLast && themedLabel(`${stepIndex + 1} DE ${steps.length - 1}`, palette)}
                {isLast && <SectionPreview role={role} step={stepIndex} palette={palette} width={pageWidth} illustrationHeight={illustrationHeight} />}
                <Text accessibilityRole="header" style={[styles.title, { color: palette.strong, fontSize: compact ? 32 : 36 }, isLast && styles.centeredText]}>{step.title}</Text>
                <Text style={[styles.description, isLast && styles.centeredText]}>{step.description}</Text>
                {!isLast && <SectionPreview role={role} step={stepIndex} palette={palette} width={pageWidth} illustrationHeight={illustrationHeight} />}
                {isLast ? (
                  <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: hideIntro }} onPress={() => setHideIntro((v) => !v)} style={[styles.checkboxRow, { borderColor: palette.border }]}>
                    <View style={[styles.checkbox, { borderColor: palette.strong, backgroundColor: hideIntro ? palette.strong : "#FFFFFF" }]}>{hideIntro ? <Ionicons name="checkmark" size={17} color="#FFFFFF" /> : null}</View>
                    <Text style={styles.checkboxText}>Não exibir novamente</Text>
                  </Pressable>
                ) : null}
              </>
            ) : (
              <>
                {themedLabel("ORIENTAÇÃO DA PSICÓLOGA", palette)}
                <Text accessibilityRole="header" style={[styles.title, { color: palette.strong, fontSize: compact ? 32 : 36 }]}>Uma orientação para você</Text>
                <Text style={styles.description}>Uma mensagem preparada por {space?.professionalName || "sua psicóloga"} para seu acompanhamento.</Text>
                <View style={[styles.guidanceCard, { borderColor: palette.border }]}><Ionicons name="chatbubble-ellipses-outline" size={26} color={palette.strong} /><Text style={styles.guidanceText}>{orientationText}</Text></View>
                <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: hideGuidance }} onPress={() => setHideGuidance((v) => !v)} style={[styles.checkboxRow, { borderColor: palette.border }]}>
                  <View style={[styles.checkbox, { borderColor: palette.strong, backgroundColor: hideGuidance ? palette.strong : "#FFFFFF" }]}>{hideGuidance ? <Ionicons name="checkmark" size={17} color="#FFFFFF" /> : null}</View>
                  <Text style={styles.checkboxText}>Não exibir novamente</Text>
                </Pressable>
                <Text style={styles.helper}>Você pode consultar esta orientação novamente em Perfil.</Text>
              </>
            )}
          </ScrollView>
        </View>

        <View style={[styles.footer, { borderTopColor: palette.border }]}>
          {stage === "intro" ? (isLast ? (
            <Pressable accessibilityRole="button" onPress={() => onFinishIntro(hideIntro)} style={[styles.wideButton, { backgroundColor: palette.strong }]}><Text style={styles.primaryText}>Começar</Text></Pressable>
          ) : (
            <>
              <Pressable accessibilityRole="button" onPress={() => onFinishIntro(true)} style={styles.skipButton}><Text style={[styles.skipText, { color: palette.strong }]}>Pular</Text></Pressable>
              <View style={styles.dots}>{steps.slice(0, -1).map((_, index) => <View key={index} style={[styles.dot, { backgroundColor: index === stepIndex ? palette.strong : palette.border }]} />)}</View>
              <Pressable accessibilityRole="button" onPress={() => setStepIndex((idx) => idx + 1)} style={[styles.primaryButton, { backgroundColor: palette.strong }]}>
                <Text style={styles.primaryText}>{stepIndex === steps.length - 2 ? "Concluir" : "Avançar"}</Text>
                <Ionicons name="arrow-forward" size={20} color="#FFFFFF" />
              </Pressable>
            </>
          )) : (
            <Pressable accessibilityRole="button" onPress={() => onCloseGuidance(hideGuidance)} style={[styles.wideButton, { backgroundColor: palette.strong }]}><Text style={styles.primaryText}>Entendi</Text></Pressable>
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const serif = Platform.select({ android: "serif", ios: "Georgia", web: "Georgia", default: "serif" });
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#FFFCFB" },
  topDecoration: { position: "absolute", zIndex: 0, opacity: 0.16, overflow: "hidden" },
  completionContent: { justifyContent: "center", alignItems: "stretch", paddingVertical: 36 },
  centeredText: { textAlign: "center", alignSelf: "center" },
  header: { width: "100%", maxWidth: 480, alignSelf: "center", minHeight: 150, backgroundColor: "transparent", paddingHorizontal: 26, paddingTop: 28, paddingBottom: 20, justifyContent: "center", zIndex: 1 },
  identity: { flexDirection: "row", alignItems: "center", gap: 15 },
  identityCopy: { flex: 1, gap: 3 },
  identityKicker: { fontSize: 11, fontWeight: "500", letterSpacing: 0.4 },
  identityTitle: { color: colors.text, fontFamily: serif, fontWeight: "400", lineHeight: 26 },
  identitySub: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  defaultLogo: { height: 70, width: 70, borderRadius: 35, alignItems: "center", justifyContent: "center" },
  defaultLogoImg: { width: 39, height: 39 },
  contentFrame: { flex: 1, zIndex: 1, overflow: "hidden", backgroundColor: "transparent" },
  content: { flexGrow: 1, width: "100%", maxWidth: 480, alignSelf: "center", paddingHorizontal: 24, paddingTop: 14, paddingBottom: 16, gap: 14 },
  pill: { borderRadius: 30, paddingHorizontal: 14, paddingVertical: 6, alignSelf: "flex-start", marginBottom: 2 },
  pillText: { fontWeight: "800", fontSize: 12, letterSpacing: 1.2 },
  title: { fontFamily: serif, fontWeight: "400", lineHeight: 42, letterSpacing: -0.8, maxWidth: "98%" },
  description: { color: "#5F6065", fontSize: 17, lineHeight: 25, maxWidth: 590 },
  welcomeArt: { width: "100%", alignSelf: "center", marginTop: 4 },
  previewCard: { backgroundColor: "rgba(255,255,255,.95)", borderWidth: 1, borderRadius: 24, padding: 16, gap: 14, marginTop: 6 },
  previewHeading: { fontSize: 17, lineHeight: 23, color: colors.text, fontWeight: "700" },
  previewHeadingRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  previewHeadingIcon: { height: 43, width: 43, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  emotionGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 9 },
  emotionTile: { width: "31.4%", minHeight: 84, borderRadius: 17, alignItems: "center", justifyContent: "center", gap: 6, padding: 5 },
  emotionName: { fontSize: 11, fontWeight: "600", textAlign: "center", lineHeight: 15 },
  waveIcon: { fontSize: 36, lineHeight: 28, fontWeight: "600" },
  bars: { height: 151, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-around", paddingVertical: 7, gap: 8 },
  barColumn: { height: 148, minWidth: 0, alignItems: "center", justifyContent: "flex-end", gap: 11, flexGrow: 1, flexBasis: 0 },
  bar: { width: 22, minWidth: 16, maxWidth: 28, borderRadius: 10, borderBottomWidth: 2 },
  chartFooter: { flexDirection: "row", gap: 12, alignItems: "center", padding: 12, borderRadius: 16, borderWidth: 1 },
  chartFooterOverline: { fontSize: 11, fontWeight: "700", color: colors.textMuted },
  chartFooterText: { fontSize: 13, lineHeight: 18, color: colors.text },
  exampleRow: { flexDirection: "row", minHeight: 45, alignItems: "center", paddingHorizontal: 12, borderRadius: 13, gap: 12 },
  exampleDot: { width: 8, height: 8, borderRadius: 4 },
  exampleText: { fontSize: 13, lineHeight: 18, color: colors.textMuted, flex: 1 },
  sharedFootnote: { fontSize: 12, lineHeight: 18, fontWeight: "600" },
  toolRow: { flexDirection: "row", alignItems: "center", gap: 13, minHeight: 55 },
  toolIcon: { width: 46, height: 46, alignItems: "center", justifyContent: "center", borderRadius: 14 },
  toolText: { fontWeight: "700", fontSize: 14, lineHeight: 20, color: colors.text },
  toolDetail: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
  previewFootnote: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
  finishedVisual: { alignItems: "center", justifyContent: "center", minHeight: 180, borderRadius: 120, gap: 20, padding: 22 },
  finishedCircle: { height: 132, width: 132, borderRadius: 66, alignItems: "center", justifyContent: "center" },
  symbolImage: { width: 75, height: 75 },
  finishedTitle: { fontFamily: serif, fontSize: 23, fontWeight: "700", textAlign: "center" },
  professionalWelcome: { alignItems: "center", justifyContent: "center", borderRadius: 24, borderWidth: 1, padding: 18, gap: 15 },
  welcomeRing: { height: 114, width: 114, borderRadius: 57, alignItems: "center", justifyContent: "center" },
  professionalWelcomeTitle: { color: colors.text, textAlign: "center", fontSize: 18, fontWeight: "700" },
  professionalWelcomeSubtitle: { color: colors.textMuted, textAlign: "center", fontSize: 13, lineHeight: 19 },
  professionalExample: { borderRadius: 15, padding: 13, gap: 3 },
  colorsPreview: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 8 },
  colorOption: { width: "48%", flexDirection: "row", gap: 7, alignItems: "center", borderRadius: 12, padding: 9, borderWidth: 1, borderColor: colors.border },
  colorDot: { width: 17, height: 17, borderRadius: 9 },
  colorLabel: { flex: 1, color: colors.text, fontSize: 11 },
  inviteGraphic: { width: "100%", height: 105, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  guidanceCard: { backgroundColor: "#FFFFFF", borderRadius: 24, borderWidth: 1, padding: 21, gap: 17, marginTop: 13 },
  guidanceText: { color: colors.text, fontSize: 17, lineHeight: 27 },
  checkboxRow: { minHeight: 59, flexDirection: "row", alignItems: "center", borderRadius: 19, borderWidth: 1, backgroundColor: "#FFFFFF", paddingHorizontal: 16, gap: 13, marginTop: 8 },
  checkbox: { height: 25, width: 25, borderRadius: 7, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  checkboxText: { flex: 1, color: colors.text, fontSize: 14, lineHeight: 20 },
  helper: { color: colors.textMuted, textAlign: "center", fontSize: 12, lineHeight: 18 },
  footer: { width: "100%", maxWidth: 480, alignSelf: "center", minHeight: 78, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 22, paddingVertical: 12, backgroundColor: "transparent", borderTopWidth: StyleSheet.hairlineWidth },
  skipButton: { minHeight: 46, minWidth: 44, justifyContent: "center" },
  skipText: { fontSize: 14, fontWeight: "600" },
  dots: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  dot: { height: 7, width: 7, borderRadius: 4 },
  primaryButton: { minWidth: 126, minHeight: 49, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9, borderRadius: 19, paddingHorizontal: 14 },
  primaryText: { color: "#FFFFFF", fontWeight: "700", fontSize: 15 },
  wideButton: { flex: 1, minHeight: 50, borderRadius: 18, alignItems: "center", justifyContent: "center" },
});
