
import Ionicons from "@expo/vector-icons/Ionicons";
import { useMemo } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { useProfessionalSpace } from "@/providers/professional-space-provider";
import { colors } from "@/theme/tokens";


type Props = {
  count: number | null;
  loading: boolean;
  linked: boolean;
  onPress: () => void;
};

function countLabel(
  count: number | null,
  loading: boolean
): string {
  if (loading) {
    return "Carregando assuntos...";
  }

  if (count === null) {
    return "Ver meus assuntos";
  }

  if (count === 0) {
    return "Nenhum assunto para conversar";
  }

  return `${count} ${
    count === 1 ? "assunto" : "assuntos"
  } para conversar`;
}

type RGB = [number, number, number];

function parseHex(value: string): RGB | null {
  const raw = value.trim().replace(/^#/, "");

  const hex = /^[0-9a-f]{3}$/i.test(raw)
    ? raw
        .split("")
        .map((part) => part + part)
        .join("")
    : raw;

  if (!/^[0-9a-f]{6}$/i.test(hex)) {
    return null;
  }

  return [0, 2, 4].map((index) =>
    Number.parseInt(hex.slice(index, index + 2), 16)
  ) as RGB;
}

function luminance(channels: RGB): number {
  const [red, green, blue] = channels.map((value) => {
    const c = value / 255;

    return c <= 0.04045
      ? c / 12.92
      : ((c + 0.055) / 1.055) ** 2.4;
  });

  return (
    0.2126 * red! +
    0.7152 * green! +
    0.0722 * blue!
  );
}

function readableAccent(
  accent: string,
  backgrounds: string[]
): string {
  const base = parseHex(accent);
  const layers = backgrounds.map(parseHex);

  if (!base || layers.some((layer) => layer === null)) {
    return colors.text;
  }

  const backgroundLuminances = layers.map((layer) =>
    luminance(layer!)
  );

  const minimumContrast = (candidate: RGB): number => {
    const front = luminance(candidate);

    return Math.min(
      ...backgroundLuminances.map(
        (back) =>
          (Math.max(front, back) + 0.05) /
          (Math.min(front, back) + 0.05)
      )
    );
  };

  const format = (channels: RGB) =>
    `#${channels
      .map((channel) =>
        Math.round(channel)
          .toString(16)
          .padStart(2, "0")
      )
      .join("")
      .toUpperCase()}`;

  if (minimumContrast(base) >= 4.5) {
    return format(base);
  }

  const target: RGB =
    Math.min(...backgroundLuminances) > 0.25
      ? [21, 28, 25]
      : [255, 255, 255];

  for (let step = 1; step <= 20; step++) {
    const amount = step / 20;

    const candidate = base.map((channel, index) =>
      Math.round(
        channel * (1 - amount) +
          target[index]! * amount
      )
    ) as RGB;

    if (minimumContrast(candidate) >= 4.5) {
      return format(candidate);
    }
  }

  return minimumContrast(target) >= 4.5
    ? format(target)
    : colors.text;
}

export function PatientHomeSessionCard({
  count,
  loading,
  linked,
  onPress,
}: Props) {
  const { palette, space } = useProfessionalSpace();

  const professionalName = linked
    ? space?.professionalName?.trim()
    : null;

  const accent = useMemo(
    () =>
      readableAccent(palette.strong, [
        palette.faint,
        palette.soft,
      ]),
    [
      palette.strong,
      palette.faint,
      palette.soft,
    ]
  );

  // O nome é exibido somente quando estiver disponível
  // por meio da identidade autorizada.
  // A autorização real permanece sob responsabilidade da API.
  const sharingMessage = !linked
    ? "Sem vínculo ativo. O acesso profissional está desativado."
    : professionalName
      ? `Acesso de ${professionalName} condicionado ao vínculo e à autorização.`
      : "Acesso profissional condicionado ao vínculo e à autorização.";

  const summary = countLabel(count, loading);

  return (
    <Pressable
      testID="patient-home-session-card"
      accessibilityRole="button"
      accessibilityLabel={`Para falar na próxima sessão. ${summary}.`}
      accessibilityHint="Abre os assuntos da próxima sessão"
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: palette.faint,
          borderColor: palette.border,
        },
        pressed && styles.pressed,
      ]}
    >
      {/* Cabeçalho */}
      <View style={styles.header}>
        <View
          style={[
            styles.iconBox,
            { backgroundColor: palette.soft },
          ]}
        >
          <Ionicons
            name="document-text-outline"
            size={22}
            color={accent}
          />
        </View>

        <View style={styles.headerContent}>
          <Text
            style={[
              styles.eyebrow,
              { color: accent },
            ]}
          >
            PRÓXIMA SESSÃO
          </Text>

          <Text style={styles.title}>
            Para falar na próxima sessão
          </Text>
        </View>

        <View
          style={[
            styles.arrowCircle,
            { backgroundColor: palette.soft },
          ]}
        >
          <Ionicons
            name="arrow-forward"
            size={17}
            color={accent}
          />
        </View>
      </View>

      {/* Quantidade real de assuntos pendentes */}
      <View style={styles.countSection}>
        <View
          style={[
            styles.countPill,
            { backgroundColor: palette.soft },
          ]}
        >
          <Ionicons
            name={
              count === 0 && !loading
                ? "checkmark-circle-outline"
                : "chatbubble-ellipses-outline"
            }
            size={14}
            color={accent}
          />

          <Text
            style={[
              styles.countText,
              { color: accent },
            ]}
          >
            {summary}
          </Text>
        </View>
      </View>

      {/* Informação de compartilhamento */}
      <View
        style={[
          styles.privacyRow,
          { borderTopColor: palette.border },
        ]}
      >
        <Ionicons
          name={
            linked
              ? "shield-checkmark-outline"
              : "shield-outline"
          }
          size={15}
          color={accent}
          style={styles.privacyIcon}
        />

        <Text style={styles.privacyText}>
          {sharingMessage}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 20,
    marginTop: 14,
    paddingHorizontal: 15,
    paddingTop: 15,
    paddingBottom: 12,
    overflow: "hidden",
  },

  pressed: {
    opacity: 0.92,
    transform: [{ scale: 0.995 }],
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },

  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },

  headerContent: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },

  eyebrow: {
    fontSize: 9,
    lineHeight: 12,
    fontWeight: "800",
    letterSpacing: 1.05,
  },

  title: {
    color: colors.text,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "800",
    letterSpacing: -0.3,
  },

  arrowCircle: {
    width: 31,
    height: 31,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    marginLeft: 2,
  },

  countSection: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
  },

  countPill: {
    maxWidth: "100%",
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },

  countText: {
    flexShrink: 1,
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: "700",
  },

  privacyRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
  },

  privacyIcon: {
    marginTop: 1,
    flexShrink: 0,
  },

  privacyText: {
    flex: 1,
    minWidth: 0,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "400",
    color: colors.textMuted,
  },
});
