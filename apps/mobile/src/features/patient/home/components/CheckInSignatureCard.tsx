
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import Svg, {
  Defs,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";
import { hapticSelection } from "@/lib/haptics";

type Props = {
  backgroundColor: string;
  onPress: () => void;
  haptics?: boolean;
};

const FALLBACK = "#365E52";

function normalizeHex(value: unknown): string {
  if (typeof value !== "string") return FALLBACK;

  const raw = value.trim().replace(/^#/, "");

  if (/^[0-9a-f]{3}$/i.test(raw)) {
    return `#${raw
      .split("")
      .map((part) => part + part)
      .join("")
      .toUpperCase()}`;
  }

  return /^[0-9a-f]{6}$/i.test(raw)
    ? `#${raw.toUpperCase()}`
    : FALLBACK;
}

function rgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((at) =>
    Number.parseInt(hex.slice(at, at + 2), 16)
  ) as [number, number, number];
}

function mix(
  a: string,
  b: string,
  amount: number
): string {
  const left = rgb(a);
  const right = rgb(b);

  return `#${left
    .map((c, i) =>
      Math.round(c * (1 - amount) + right[i]! * amount)
        .toString(16)
        .padStart(2, "0")
    )
    .join("")
    .toUpperCase()}`;
}

function luminance(hex: string): number {
  const channels = rgb(hex).map((channel) => {
    const x = channel / 255;

    return x <= 0.04045
      ? x / 12.92
      : ((x + 0.055) / 1.055) ** 2.4;
  });

  return (
    channels[0]! * 0.2126 +
    channels[1]! * 0.7152 +
    channels[2]! * 0.0722
  );
}

function contrast(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);

  return (
    (Math.max(x, y) + 0.05) /
    (Math.min(x, y) + 0.05)
  );
}

/**
 * Cores derivadas exclusivamente da identidade autorizada.
 * A elegibilidade do Espaço Profissional pertence ao provider/API.
 */
function createTheme(inputColor: string) {
  const base = normalizeHex(inputColor);

  let start = mix(base, "#000000", 0.08);
  let middle = mix(base, "#000000", 0.38);
  let end = mix(base, "#000000", 0.22);

  // Reserva de contraste para textos brancos.
  for (
    let i = 0;
    i < 32 &&
    Math.min(
      contrast(start, "#FFFFFF"),
      contrast(middle, "#FFFFFF"),
      contrast(end, "#FFFFFF")
    ) < 6.5;
    i++
  ) {
    start = mix(start, "#000000", 0.05);
    middle = mix(middle, "#000000", 0.05);
    end = mix(end, "#000000", 0.05);
  }

  let actionInk = mix(base, "#000000", 0.30);

  for (
    let i = 0;
    i < 24 &&
    contrast(actionInk, "#FFFFFF") < 7;
    i++
  ) {
    actionInk = mix(actionInk, "#000000", 0.09);
  }

  return {
    start,
    middle,
    end,

    deep: mix(start, "#000000", 0.45),
    light: mix(start, "#FFFFFF", 0.50),
    glow: mix(start, "#FFFFFF", 0.68),
    sheen: mix(start, "#FFFFFF", 0.82),

    ink: "#FFFFFF",
    muted: mix(middle, "#FFFFFF", 0.95),
    eyebrow: mix(middle, "#FFFFFF", 0.95),

    iconFill: "rgba(255,255,255,0.15)",
    iconStroke: "rgba(255,255,255,0.28)",
    divider: "rgba(255,255,255,0.24)",

    actionInk,
  };
}

export function CheckInSignatureCard({
  backgroundColor,
  onPress,
  haptics = true,
}: Props) {
  const { fontScale } = useWindowDimensions();

  // Dimensões reais, incluindo as bordas da superfície.
  const [cardWidth, setCardWidth] = useState(0);
  const [cardHeight, setCardHeight] = useState(0);

  const horizontal =
    cardWidth >= 620 && fontScale <= 1.15;

  const compact =
    (cardWidth > 0 && cardWidth < 330) ||
    fontScale > 1.3;

  const theme = useMemo(
    () => createTheme(backgroundColor),
    [backgroundColor]
  );

  const [reduceMotion, setReduceMotion] =
    useState<boolean | null>(null);

  const entryOpacity = useRef(
    new Animated.Value(1)
  ).current;

  const entryY = useRef(
    new Animated.Value(0)
  ).current;

  const pressScale = useRef(
    new Animated.Value(1)
  ).current;

  const iconScale = useRef(
    new Animated.Value(1)
  ).current;

  useEffect(() => {
    let alive = true;

    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (alive) setReduceMotion(value);
      })
      .catch(() => {
        if (alive) setReduceMotion(true);
      });

    const listener = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduceMotion
    );

    return () => {
      alive = false;
      listener.remove();
    };
  }, []);

  useEffect(() => {
    if (reduceMotion === null) return;

    if (reduceMotion) {
      entryOpacity.setValue(1);
      entryY.setValue(0);
      pressScale.setValue(1);
      iconScale.setValue(1);
      return;
    }

    entryOpacity.setValue(0);
    entryY.setValue(6);

    const entrance = Animated.parallel([
      Animated.timing(entryOpacity, {
        toValue: 1,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(entryY, {
        toValue: 0,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);

    const heartbeat = Animated.sequence([
      Animated.delay(210),
      Animated.timing(iconScale, {
        toValue: 1.035,
        duration: 110,
        useNativeDriver: true,
      }),
      Animated.timing(iconScale, {
        toValue: 1,
        duration: 170,
        useNativeDriver: true,
      }),
    ]);

    entrance.start();
    heartbeat.start();

    return () => {
      entrance.stop();
      heartbeat.stop();
    };
  }, [
    reduceMotion,
    entryOpacity,
    entryY,
    pressScale,
    iconScale,
  ]);

  function animatePress(toValue: number) {
    if (reduceMotion !== false) return;

    Animated.timing(pressScale, {
      toValue,
      duration: toValue === 1 ? 155 : 95,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }

  return (
    <Animated.View
      style={{
        opacity: entryOpacity,
        transform: [{ translateY: entryY }],
      }}
    >
      <Animated.View
        style={[
          styles.shadow,
          { transform: [{ scale: pressScale }] },
        ]}
      >
        <Pressable
          testID="patient-emotional-checkin-card"
          accessibilityRole="button"
          accessibilityLabel="Como você está agora? Registrar emoção"
          accessibilityHint="Abre a tela de registro emocional"
          onPressIn={() => animatePress(0.985)}
          onPressOut={() => animatePress(1)}
          onPress={() => {
            if (haptics) void hapticSelection();
            onPress();
          }}
          onLayout={(event) => {
            const { width, height } =
              event.nativeEvent.layout;

            setCardWidth((oldWidth) =>
              Math.abs(oldWidth - width) > 1
                ? width
                : oldWidth
            );

            setCardHeight((oldHeight) =>
              Math.abs(oldHeight - height) > 1
                ? height
                : oldHeight
            );
          }}
          style={[
            styles.surface,
            { backgroundColor: theme.middle },
          ]}
        >
          {/* Fundo SVG independente do padding do conteúdo */}
          <Svg
            pointerEvents="none"
            accessible={false}
            style={StyleSheet.absoluteFill}
            width={cardWidth || "100%"}
            height={cardHeight || "100%"}
            viewBox="0 0 400 160"
            preserveAspectRatio="none"
          >
            <Defs>
              <LinearGradient
                id="ckBase"
                x1="0%"
                y1="0%"
                x2="100%"
                y2="100%"
              >
                <Stop
                  offset="0%"
                  stopColor={theme.start}
                />
                <Stop
                  offset="50%"
                  stopColor={theme.middle}
                />
                <Stop
                  offset="100%"
                  stopColor={theme.end}
                />
              </LinearGradient>

              <RadialGradient
                id="ckGlow"
                cx="90"
                cy="120"
                r="230"
                gradientUnits="userSpaceOnUse"
              >
                <Stop
                  offset="0%"
                  stopColor={theme.glow}
                  stopOpacity={0.32}
                />
                <Stop
                  offset="55%"
                  stopColor={theme.light}
                  stopOpacity={0.09}
                />
                <Stop
                  offset="100%"
                  stopColor={theme.light}
                  stopOpacity={0}
                />
              </RadialGradient>

              {/* Camada superior */}
              <LinearGradient
                id="ckL1"
                x1="0%"
                y1="0%"
                x2="0%"
                y2="100%"
              >
                <Stop
                  offset="0%"
                  stopColor={theme.deep}
                  stopOpacity={0.55}
                />
                <Stop
                  offset="100%"
                  stopColor={theme.light}
                  stopOpacity={0.26}
                />
              </LinearGradient>

              {/* Camada intermediária */}
              <LinearGradient
                id="ckL2"
                x1="0%"
                y1="0%"
                x2="0%"
                y2="100%"
              >
                <Stop
                  offset="0%"
                  stopColor={theme.glow}
                  stopOpacity={0.26}
                />
                <Stop
                  offset="100%"
                  stopColor={theme.light}
                  stopOpacity={0.02}
                />
              </LinearGradient>

              {/* Camada frontal */}
              <LinearGradient
                id="ckL3"
                x1="0%"
                y1="0%"
                x2="0%"
                y2="100%"
              >
                <Stop
                  offset="0%"
                  stopColor={theme.glow}
                  stopOpacity={0.30}
                />
                <Stop
                  offset="100%"
                  stopColor={theme.deep}
                  stopOpacity={0.30}
                />
              </LinearGradient>

              {/* Camada profunda */}
              <LinearGradient
                id="ckL4"
                x1="0%"
                y1="0%"
                x2="0%"
                y2="100%"
              >
                <Stop
                  offset="0%"
                  stopColor={theme.light}
                  stopOpacity={0.28}
                />
                <Stop
                  offset="100%"
                  stopColor={theme.deep}
                  stopOpacity={0.50}
                />
              </LinearGradient>

              {/* Fita diagonal */}
              <LinearGradient
                id="ckDiag"
                x1="0%"
                y1="100%"
                x2="100%"
                y2="0%"
              >
                <Stop
                  offset="0%"
                  stopColor={theme.light}
                  stopOpacity={0.05}
                />
                <Stop
                  offset="55%"
                  stopColor={theme.glow}
                  stopOpacity={0.24}
                />
                <Stop
                  offset="100%"
                  stopColor={theme.glow}
                  stopOpacity={0.34}
                />
              </LinearGradient>

              {/* Brilho nas bordas */}
              <LinearGradient
                id="ckRimA"
                x1="0%"
                y1="0%"
                x2="100%"
                y2="0%"
              >
                <Stop
                  offset="0%"
                  stopColor={theme.sheen}
                  stopOpacity={0.10}
                />
                <Stop
                  offset="40%"
                  stopColor={theme.sheen}
                  stopOpacity={0.45}
                />
                <Stop
                  offset="72%"
                  stopColor={theme.sheen}
                  stopOpacity={0.90}
                />
                <Stop
                  offset="100%"
                  stopColor={theme.sheen}
                  stopOpacity={0.20}
                />
              </LinearGradient>

              <LinearGradient
                id="ckRimB"
                x1="0%"
                y1="0%"
                x2="100%"
                y2="0%"
              >
                <Stop
                  offset="0%"
                  stopColor={theme.sheen}
                  stopOpacity={0.20}
                />
                <Stop
                  offset="30%"
                  stopColor={theme.sheen}
                  stopOpacity={0.85}
                />
                <Stop
                  offset="75%"
                  stopColor={theme.sheen}
                  stopOpacity={0.30}
                />
                <Stop
                  offset="100%"
                  stopColor={theme.sheen}
                  stopOpacity={0.10}
                />
              </LinearGradient>
            </Defs>

            {/* Fundo integral */}
            <Rect
              x={0}
              y={0}
              width={400}
              height={160}
              fill="url(#ckBase)"
            />
            <Rect
              x={0}
              y={0}
              width={400}
              height={160}
              fill="url(#ckGlow)"
            />

            {/* 1. Onda superior */}
            <Path
              d="M-24 -24 L424 -24 L424 52 C350 96 290 70 215 44 C135 16 60 18 -24 62 Z"
              fill="url(#ckL1)"
            />

            {/* 2. Onda profunda */}
            <Path
              d="M-24 128 C58 100 140 160 222 148 C302 136 360 104 424 118 L424 184 L-24 184 Z"
              fill="url(#ckL4)"
            />

            {/* 3. Onda intermediária */}
            <Path
              d="M-24 78 C50 50 130 108 210 96 C290 84 350 40 424 52 L424 184 L-24 184 Z"
              fill="url(#ckL2)"
            />



            {/* 5. Onda frontal */}
            <Path
              d="M-24 112 C56 86 130 150 212 134 C292 118 350 78 424 96 L424 184 L-24 184 Z"
              fill="url(#ckL3)"
            />


            <Path
              d="M-24 112 C56 86 130 150 212 134 C292 118 350 78 424 96"
              fill="none"
              stroke="url(#ckRimA)"
              strokeWidth={1.2}
            />

            <Path
              d="M-24 128 C58 100 140 160 222 148 C302 136 360 104 424 118"
              fill="none"
              stroke="url(#ckRimB)"
              strokeOpacity={0.70}
              strokeWidth={1}
            />
          </Svg>

          {/* Conteúdo acima do fundo */}
          <View
            style={[
              styles.content,
              horizontal && styles.contentHorizontal,
            ]}
          >
            <View
              style={[
                styles.header,
                horizontal && styles.headerHorizontal,
              ]}
            >
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.icon,
                  {
                    backgroundColor: theme.iconFill,
                    borderColor: theme.iconStroke,
                    transform: [{ scale: iconScale }],
                  },
                ]}
              >
                <Svg
                  width={36}
                  height={36}
                  viewBox="0 0 64 64"
                  pointerEvents="none"
                >
                  <Path
                    d="M11 12 7 8 M22 6 22 2"
                    fill="none"
                    stroke={theme.ink}
                    opacity={0.56}
                    strokeWidth={2.5}
                    strokeLinecap="round"
                  />

                  <Path
                    d="M32 52 13.5 34.2C4.6 25.6 9.7 12 21.2 12c4.5 0 8.4 2.2 10.8 5.8C34.4 14.2 38.3 12 42.8 12c11.5 0 16.6 13.6 7.7 22.2L32 52Z"
                    fill="none"
                    stroke={theme.ink}
                    strokeWidth={3.4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />

                  <Path
                    d="M19 33.5h8l3.4-5.4 4.1 10.5 3.3-5.1h7"
                    fill="none"
                    stroke={theme.ink}
                    strokeWidth={2.7}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              </Animated.View>

              <View
                pointerEvents="none"
                style={[
                  styles.divider,
                  { backgroundColor: theme.divider },
                ]}
              />

              <View
                style={styles.texts}
                pointerEvents="none"
              >
                <Text
                  style={[
                    styles.eyebrow,
                    { color: theme.eyebrow },
                  ]}
                >
                  REGISTRO EMOCIONAL
                </Text>

                <Text
                  style={[
                    styles.title,
                    compact && styles.titleCompact,
                    { color: theme.ink },
                  ]}
                >
                  Como você está agora?
                </Text>

                <Text
                  style={[
                    styles.subtitle,
                    { color: theme.muted },
                  ]}
                >
                  Um momento para você.
                </Text>
              </View>
            </View>

            <View
              pointerEvents="none"
              style={[
                styles.actionRow,
                compact && styles.actionRowCompact,
                horizontal && styles.actionRowHorizontal,
              ]}
            >
              <View
                style={[
                  styles.action,
                  horizontal && styles.actionHorizontal,
                ]}
              >
                <Text
                  style={[
                    styles.actionLabel,
                    { color: theme.actionInk },
                  ]}
                >
                  Registrar emoção
                </Text>

                <Ionicons
                  name="arrow-forward"
                  size={18}
                  color={theme.actionInk}
                  style={styles.actionArrow}
                />
              </View>
            </View>
          </View>
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  shadow: {
    borderRadius: 22,
    shadowColor: "#1C302D",
    shadowOpacity: 0.10,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },

  // Sem padding: o SVG cobre toda a superfície.
  surface: {
    position: "relative",
    borderRadius: 22,
    overflow: "hidden",
    width: "100%",
  },

  // O padding pertence somente ao conteúdo.
  content: {
    gap: 12,
    paddingTop: 15,
    paddingBottom: 14,
    paddingHorizontal: 15,
  },

  contentHorizontal: {
    flexDirection: "row",
    alignItems: "center",
    gap: 20,
    paddingHorizontal: 22,
    paddingVertical: 19,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    minWidth: 0,
  },

  headerHorizontal: {
    flex: 1,
  },

  icon: {
    width: 54,
    height: 54,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },

  divider: {
    height: 54,
    width: 1,
    flexShrink: 0,
  },

  texts: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },

  eyebrow: {
    fontSize: 9,
    lineHeight: 13,
    fontWeight: "800",
    letterSpacing: 1.05,
  },

  title: {
    fontSize: 18,
    lineHeight: 22,
    fontWeight: "800",
    letterSpacing: -0.43,
  },

  titleCompact: {
    fontSize: 16.5,
    lineHeight: 20,
  },

  subtitle: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "500",
  },

  actionRow: {
    paddingLeft: 77,
    width: "100%",
  },

  actionRowCompact: {
    paddingLeft: 0,
  },

  actionRowHorizontal: {
    paddingLeft: 0,
    width: "auto",
    flexShrink: 0,
  },

  action: {
    minHeight: 44,
    width: "100%",
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 35,
    paddingVertical: 10,
    shadowColor: "#142221",
    shadowOpacity: 0.055,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },

  actionHorizontal: {
    width: 220,
  },

  actionLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "800",
    textAlign: "center",
  },

  actionArrow: {
    position: "absolute",
    right: 15,
  },
});
