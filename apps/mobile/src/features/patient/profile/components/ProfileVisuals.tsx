import type { ComponentProps, ReactNode } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ProfessionalSpaceMark } from "@/components/professional-space-brand";
import { PatientPhotoAvatar } from "./PatientPhotoAvatar";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { SpacePalette } from "@/features/professional-space/model/professional-space";
import { colors } from "@/theme/tokens";

export type ProfileIconName = ComponentProps<typeof Ionicons>["name"];

/** Ações em linhas independentes como no mockup; um único alvo acessível por linha. */
export function ProfileActionRow({
  icon, title, description, onPress, color = colors.primary, disabled = false,
  trailing, testID,
}: {
  icon: ProfileIconName;
  title: string;
  description?: string;
  onPress?: () => void;
  color?: string;
  disabled?: boolean;
  trailing?: ReactNode;
  testID?: string;
}) {
  const content = (
    <>
      <View style={styles.icon} importantForAccessibility="no">
        <Ionicons name={icon} size={23} color={disabled ? colors.textSubtle : color} />
      </View>
      <View style={styles.copy}>
        <Text style={[styles.title, disabled && styles.disabledText]}>{title}</Text>
        {description ? <Text style={styles.description}>{description}</Text> : null}
      </View>
      {trailing ?? <Ionicons name="chevron-forward" size={20} color={disabled ? colors.border : colors.textMuted} importantForAccessibility="no" />}
    </>
  );
  if (!onPress || disabled) {
    return <View style={[styles.row, disabled && styles.disabled]} testID={testID}>{content}</View>;
  }
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={description ? `${title}. ${description}` : title}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {content}
    </Pressable>
  );
}

export function ProfileAccountCard({
  displayName, email, verified, palette, onEdit, photoAvailable=false, photoRevision=0, photoIdentityKey="",
}: {
  displayName: string;
  email: string;
  verified: boolean;
  palette: SpacePalette;
  onEdit: () => void;
  photoAvailable?:boolean;
  photoRevision?:number;
  photoIdentityKey?:string;
}) {
  return (
    <Pressable
      testID="profile-edit-open"
      accessibilityRole="button"
      accessibilityLabel={`Editar perfil. ${displayName}. ${email}. ${verified ? "E-mail verificado" : "E-mail não verificado"}`}
      onPress={onEdit}
      style={({ pressed }) => [styles.account, pressed && styles.pressed]}
    >
      <View style={[styles.avatar, { backgroundColor: palette.soft }]} importantForAccessibility="no">
        <PatientPhotoAvatar displayName={displayName} path="/me/patient-photo"
          available={photoAvailable} revision={photoRevision} identityKey={photoIdentityKey} size={66} tint={palette.strong}/>

        <View style={[styles.avatarEdit, { backgroundColor: palette.strong }]}>
          <Ionicons name="pencil" size={10} color={colors.textOnAction} />
        </View>
      </View>
      <View style={styles.copy}>
        <Text style={styles.accountName} numberOfLines={2}>{displayName}</Text>
        <Text style={styles.accountEmail} numberOfLines={2}>{email}</Text>
        <View style={styles.verificationRow}>
          <Ionicons name={verified ? "checkmark-circle" : "alert-circle-outline"} size={14} color={verified ? colors.positive : colors.warning} />
          <Text style={[styles.verificationLabel, { color: verified ? colors.positive : colors.warning }]}>
            {verified ? "E-mail verificado" : "E-mail não verificado"}
          </Text>
        </View>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.textMuted} importantForAccessibility="no" />
    </Pressable>
  );
}

/** O vínculo não implica habilitação de personalização: identidade vem do provider autorizado. */
export function ProfileCareCard({
  professionalName, palette, onPress, onOpenProfessionalPage, openingProfessionalPage = false,
  professionalPageHost, showProfessionalMark = false,
}: {
  professionalName?: string | null;
  palette: SpacePalette;
  onPress: () => void;
  onOpenProfessionalPage?: () => void;
  openingProfessionalPage?: boolean;
  professionalPageHost?: string;
  showProfessionalMark?: boolean;
}) {
  return (
    <View style={styles.careGroup}>
    <Pressable
      testID="profile-relationship-open"
      accessibilityRole="button"
      accessibilityLabel={professionalName ? `Meu acompanhamento com Psicóloga ${professionalName}` : "Meu acompanhamento. Vínculo e consentimentos"}
      onPress={onPress}
      style={({ pressed }) => [styles.careCard, styles.careCardGrouped, pressed && styles.pressed]}
    >
      {/* acolira-professional-page-v8: same protected image (logo or photo) as the patient header. */}
      {showProfessionalMark && professionalName ? (
        <ProfessionalSpaceMark size={47} />
      ) : (
        <View style={[styles.careIcon, { backgroundColor: palette.soft }]} importantForAccessibility="no">
          <Ionicons name="people-outline" size={22} color={palette.strong} />
        </View>
      )}
      <View style={styles.copy}>
        <Text style={styles.careEyebrow}>{professionalName ? "Em acompanhamento com" : "Acompanhamento"}</Text>
        <Text style={styles.careName} numberOfLines={2}>
          {professionalName ? `Psicóloga(o) ${professionalName}` : "Meu acompanhamento"}
        </Text>
        <Text style={[styles.careLink, { color: palette.strong }]}>
          {professionalName ? "Consultar vínculo e consentimentos" : "Vínculos, histórico e consentimentos"}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.textMuted} importantForAccessibility="no" />
    </Pressable>
    {onOpenProfessionalPage && professionalName ? (
      <Pressable
        testID="profile-professional-page-open"
        accessibilityRole="link"
        accessibilityLabel={`Abrir página da Psicóloga ${professionalName} em navegador externo`}
        accessibilityState={{ disabled: openingProfessionalPage, busy: openingProfessionalPage }}
        disabled={openingProfessionalPage}
        onPress={onOpenProfessionalPage}
        style={({ pressed }) => [styles.professionalPageLink, { borderTopColor: palette.border }, pressed && styles.pressed]}
      >
        <View style={styles.professionalPageCopy}>
          <Text style={[styles.professionalPageText, { color: palette.strong }]}>
            {openingProfessionalPage ? "Abrindo página..." : "Acessar página da profissional"}
          </Text>
          {professionalPageHost ? (
            <Text numberOfLines={1} style={styles.professionalPageHost}>{professionalPageHost}</Text>
          ) : null}
        </View>
        <Ionicons name="open-outline" size={17} color={palette.strong} importantForAccessibility="no" />
      </Pressable>
    ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border,
    borderRadius: 18,
    minHeight: 70,
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 16, paddingVertical: 12, gap: 12,
    shadowColor: "#2C4136", shadowOpacity: 0.025, shadowRadius: 9,
    shadowOffset: { width: 0, height: 3 }, elevation: 1,
  },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.7 },
  disabledText: { color: colors.textMuted },
  icon: { width: 29, alignItems: "center", justifyContent: "center" },
  copy: { flex: 1, minWidth: 0, gap: 3 },
  title: { color: colors.text, fontSize: 14.5, fontWeight: "700", lineHeight: 20 },
  description: { color: colors.textMuted, fontSize: 11.5, lineHeight: 17 },
  account: {
    minHeight: 100, paddingHorizontal: 15, paddingVertical: 14,
    flexDirection: "row", alignItems: "center", gap: 13,
    borderRadius: 22, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface,
    shadowColor: "#2C4136", shadowOpacity: 0.035, shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 }, elevation: 1,
  },
  avatar: { width: 66, height: 66, borderRadius: 33, justifyContent: "center", alignItems: "center", position: "relative" },
  initials: { fontWeight: "700", fontSize: 23, lineHeight: 30 },
  avatarEdit: { position: "absolute", bottom: 0, right: 0, width: 21, height: 21, borderRadius: 11, alignItems: "center", justifyContent: "center", borderColor: colors.surface, borderWidth: 2 },
  accountName: { fontSize: 17.5, lineHeight: 24, fontWeight: "800", color: colors.text, letterSpacing: -0.2 },
  accountEmail: { fontSize: 12.5, lineHeight: 18, color: colors.textMuted },
  verificationRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 2 },
  verificationLabel: { fontSize: 11.5, fontWeight: "700", lineHeight: 17 },
  careCard: {
    minHeight: 94, flexDirection: "row", alignItems: "center", gap: 13,
    backgroundColor: colors.surface, borderWidth: 1,
    borderColor: colors.border, borderRadius: 19,
    paddingVertical: 13, paddingHorizontal: 13,
    shadowColor: "#2C4136", shadowOpacity: 0.03, shadowRadius: 9,
    shadowOffset: { width: 0, height: 3 }, elevation: 1,
  },
  careIcon: { width: 47, height: 47, borderRadius: 15, justifyContent: "center", alignItems: "center" },
  careEyebrow: { color: colors.textMuted, fontSize: 11.5, lineHeight: 17 },
  careName: { color: colors.text, fontSize: 15.5, lineHeight: 21, fontWeight: "800" },
  careLink: { fontSize: 11.5, fontWeight: "700", lineHeight: 17 },
  careGroup: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 19,
    overflow: "hidden",
    shadowColor: "#2C4136",
    shadowOpacity: 0.03,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  careCardGrouped: {
    borderWidth: 0,
    borderLeftWidth: 0,
    borderRadius: 0,
    shadowOpacity: 0,
    elevation: 0,
  },
  professionalPageLink: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 12,
    paddingLeft: 73,
    paddingRight: 15,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  professionalPageCopy: { flex: 1, minWidth: 0, gap: 2 },
  professionalPageHost: { color: colors.textMuted, fontSize: 11, lineHeight: 16 },
  professionalPageText: {
    fontSize: 12.5,
    lineHeight: 19,
    fontWeight: "700",
  },
});
