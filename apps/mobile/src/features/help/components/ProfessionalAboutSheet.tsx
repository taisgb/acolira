import Constants from "expo-constants";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { SettingsList, SettingsRow } from "@/features/profile/components/ProfileSettings";
import { colors, radius, spacing } from "@/theme/tokens";

type Props = { visible: boolean; onClose(): void; onHelp(): void; onIntro(): void; onFeedback(): void };
export function ProfessionalAboutSheet({ visible, onClose, onHelp, onIntro, onFeedback }: Props) {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Fechar Sobre o Acolira" onPress={onClose} />
        <View style={styles.sheet} accessibilityViewIsModal>
          <View style={styles.handle} />
          <View style={styles.heading}>
            <Text style={styles.title} accessibilityRole="header">Sobre o Acolira</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Fechar" onPress={onClose} style={styles.close}><Ionicons name="close" size={22} color={colors.text} /></Pressable>
          </View>
          <Text style={styles.logo}>acolira</Text>
          <Text style={styles.version}>Versão {Constants.expoConfig?.version ?? "não informada"}</Text>
          <SettingsList>
            <SettingsRow icon="help-circle-outline" title="Central de Ajuda" description="Perguntas frequentes e suporte" onPress={onHelp} />
            <SettingsRow icon="book-outline" title="Como usar o Acolira" description="Rever a apresentação do aplicativo" onPress={onIntro} />
            <SettingsRow icon="chatbubble-ellipses-outline" title="Enviar feedback do beta" description="Conte o que podemos melhorar" last onPress={onFeedback} />
          </SettingsList>
        </View>
      </View>
    </Modal>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(18,31,27,.42)" },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingHorizontal: spacing.lg, paddingTop: 12, paddingBottom: 38, gap: 15 },
  handle: { alignSelf: "center", width: 38, height: 5, borderRadius: 3, backgroundColor: colors.border },
  heading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontSize: 21, fontWeight: "800", color: colors.text },
  close: { width: 42, height: 42, backgroundColor: colors.surfaceMuted, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  logo: { textAlign: "center", fontSize: 29, fontWeight: "800", color: colors.primary, letterSpacing: -1 },
  version: { textAlign: "center", fontSize: 12, color: colors.textMuted },
});
