import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EmotionFace } from '@/features/emotions/components/EmotionFace';
import { emotionLook } from '@/features/emotions/model/emotion-presentation';
import type { PsychoeducationEntry } from '@/features/emotions/model/psychoeducation';
import { colors, radius, spacing } from '@/theme/tokens';

/** This sheet explains a selection; it never submits or changes the patient's record. */
export function EmotionExplanation({ definition, accent, faceCode }: { definition: PsychoeducationEntry | undefined; accent: string; faceCode: string }) {
  const [visible, setVisible] = useState(false);
  const insets = useSafeAreaInsets();
  if (!definition) return null;
  const look = emotionLook(faceCode);
  return (
    <>
      <View style={styles.preview} accessibilityLabel={`Sobre ${definition.name}`}>
        <View style={[styles.previewFace, { backgroundColor: look.background }]}>
          <EmotionFace code={faceCode} color={look.foreground} size={50} />
        </View>
        <View style={styles.previewBody}>
          <View style={styles.previewHeading}>
            <Text style={styles.previewName}>{definition.name}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`Entender melhor ${definition.name}`} hitSlop={8} onPress={() => setVisible(true)} style={styles.previewLink}>
              <Text style={[styles.previewLinkLabel, { color: accent }]}>Entender melhor</Text>
              <Ionicons name="chevron-forward" size={15} color={accent} />
            </Pressable>
          </View>
          <Text style={styles.previewDescription}>{definition.shortDescription}</Text>
        </View>
      </View>
      <Modal visible={visible} transparent animationType="slide" onRequestClose={() => setVisible(false)} statusBarTranslucent>
        <View style={styles.overlay}>
          <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Fechar explicação" onPress={() => setVisible(false)} />
          <View accessibilityViewIsModal style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 14) }]}>
            <View style={styles.handle} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
            <Pressable onPress={() => setVisible(false)} accessibilityRole="button" accessibilityLabel="Fechar explicação" hitSlop={8} style={styles.close}>
              <Ionicons name="close" size={22} color={colors.text} />
            </Pressable>
            <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetScrollContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={styles.sheetHeading}>
                <View style={[styles.sheetFace, { backgroundColor: look.background }]}>
                  <EmotionFace code={faceCode} color={look.foreground} size={70} />
                </View>
                <View style={styles.sheetHeadingCopy}>
                  <Text style={styles.sheetTitle} accessibilityRole="header">{definition.name}</Text>
                  <Text style={styles.kicker}>Entenda o que você pode estar sentindo</Text>
                </View>
              </View>
              <Text style={styles.sheetDescription}>{definition.expandedDescription || definition.shortDescription}</Text>
              <View style={styles.infoSection}>
                <View style={styles.infoTitle}><Ionicons name="book-outline" size={20} color={colors.text} /><Text style={styles.infoTitleText}>Por exemplo</Text></View>
                <View style={styles.infoBody}><Text style={styles.infoBodyText}>{definition.everydayExample}</Text></View>
              </View>
              <View style={styles.infoSection}>
                <View style={styles.infoTitle}><Ionicons name="bulb-outline" size={20} color={colors.text} /><Text style={styles.infoTitleText}>Para refletir</Text></View>
                <View style={styles.infoBody}><Text style={styles.infoBodyText}>{definition.reflectionPrompt}</Text></View>
              </View>
              {definition.differentiation ? <Text style={styles.distinction}>{definition.differentiation}</Text> : null}
              <Text style={styles.notice}>Essas explicações são gerais e não representam um diagnóstico.</Text>
            </ScrollView>
            <View style={styles.sheetActions}>
              <Pressable accessibilityRole="button" onPress={() => setVisible(false)} style={[styles.confirm, { backgroundColor: accent }]}>
                <Text style={styles.confirmText}>Usar esta emoção</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => setVisible(false)} style={styles.dismiss}>
                <Text style={styles.dismissText}>Fechar</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  preview: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 19, padding: 12, backgroundColor: colors.surface, width: '100%' },
  previewFace: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  previewBody: { flex: 1, minWidth: 0, gap: 5 },
  previewHeading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 7 },
  previewName: { color: colors.text, fontWeight: '700', fontSize: 16, flexShrink: 1 },
  previewLink: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 2, paddingHorizontal: 2 },
  previewLinkLabel: { fontSize: 13, fontWeight: '700' },
  previewDescription: { fontSize: 14, lineHeight: 21, color: colors.textMuted },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(21,26,35,0.46)' },
  backdrop: { ...StyleSheet.absoluteFill },
  sheet: { maxHeight: '92%', borderTopLeftRadius: 26, borderTopRightRadius: 26, backgroundColor: colors.surface, width: '100%', maxWidth: 640, alignSelf: 'center', paddingTop: 12 },
  handle: { width: 42, height: 5, backgroundColor: colors.border, borderRadius: 4, alignSelf: 'center', marginBottom: 10 },
  close: { position: 'absolute', right: 12, top: 13, width: 44, height: 44, alignItems: 'center', justifyContent: 'center', zIndex: 1, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted },
  sheetScroll: { flexGrow: 0, flexShrink: 1 },
  sheetScrollContent: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: spacing.md, gap: 15 },
  sheetHeading: { flexDirection: 'row', gap: 14, alignItems: 'center', paddingRight: 40, marginBottom: 6 },
  sheetFace: { width: 86, height: 86, flexShrink: 0, borderRadius: 43, alignItems: 'center', justifyContent: 'center' },
  sheetHeadingCopy: { flex: 1, gap: 8 },
  sheetTitle: { color: colors.text, fontSize: 25, lineHeight: 30, fontWeight: '700', flexShrink: 1 },
  kicker: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  sheetDescription: { color: colors.text, fontSize: 16, lineHeight: 26 },
  infoSection: { padding: 15, borderRadius: 18, gap: 11, backgroundColor: colors.surface },
  infoTitle: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  infoTitleText: { color: colors.text, fontSize: 16, fontWeight: '700' },
  infoBody: { backgroundColor: colors.surfaceMuted, borderRadius: 14, padding: 14 },
  infoBodyText: { color: colors.textMuted, fontSize: 15, lineHeight: 23 },
  distinction: { color: colors.textMuted, fontSize: 13, lineHeight: 21 },
  notice: { color: colors.textSubtle, fontSize: 12, lineHeight: 19 },
  sheetActions: { paddingHorizontal: 20, paddingTop: 10, gap: 4 },
  confirm: { minHeight: 52, borderRadius: 15, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  confirmText: { color: '#fff', fontSize: 16, fontWeight: '700', textAlign: 'center' },
  dismiss: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  dismissText: { color: colors.textMuted, fontSize: 14 },
});
