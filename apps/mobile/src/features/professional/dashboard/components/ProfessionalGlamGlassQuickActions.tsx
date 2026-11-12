import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

type IconName = ComponentProps<typeof Ionicons>['name'];
type ActionId = 'invite' | 'goal' | 'activity';
type Action = {
  id: ActionId;
  label: string;
  icon: IconName;
  /** `undefined` = permissões ainda em validação (sem bloqueio visual nem ação). */
  enabled: boolean | undefined;
  onPress: () => void;
};

type Props = {
  /** Tema já validado pela API e compartilhado com a Home (sem flash institucional). */
  accent: string;
  softAccent: string;
  /** true = tema de personalização ativa; false = visual institucional (não comparar cores). */
  personalized: boolean;
  canCreateGoal: boolean | undefined;
  canIndicateActivity: boolean | undefined;
  onInvite: () => void;
  onCreateGoal: () => void;
  onIndicateActivity: () => void;
};

type CardColors = {
  ink: string;
  start: string;
  mid: string;
  end: string;
  tile: string;
  wave: string;
  frame: string;
};

/** Clareia uma cor HEX para criar o efeito pastel sem ocultar a personalização. */
function lightenHex(hex: string, whiteAmount: number): string {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return '#F3F7F3';
  const color = hex.slice(1);
  const channels = [0, 2, 4].map(index => parseInt(color.slice(index, index + 2), 16));
  return `#${channels.map(value => Math.round(value + (255 - value) * whiteAmount).toString(16).padStart(2, '0')).join('')}`;
}

function cardColors(id: ActionId, accent: string, softAccent: string, personalized: boolean): CardColors {
  // Identidade institucional preserva os três matizes discretos da referência GlamGlass.
  if (!personalized) {
    if (id === 'goal') {
      return { ink: '#745836', start: '#FDF1E6', mid: '#F8E0CB', end: '#EFCBAA', tile: '#FFF6EE', wave: '#E2BC96', frame: '#E9D3BE' };
    }
    if (id === 'activity') {
      return { ink: '#62546C', start: '#F6F0F9', mid: '#EADDF0', end: '#D8C5E3', tile: '#FAF5FC', wave: '#CDB8D8', frame: '#DED0E6' };
    }
    return { ink: '#205D48', start: '#EEF6F0', mid: '#DCECE0', end: '#C5DFCC', tile: '#F3F9F4', wave: '#AFD0BB', frame: '#CFE3D4' };
  }

  // Para espaços personalizados, a identidade autorizada colore todos os cards.
  // Três variações tonais da mesma cor, sem voltar ao verde institucional.
  const [start, mid, end] = id === 'invite' ? [0.90, 0.80, 0.68] : id === 'goal' ? [0.93, 0.85, 0.74] : [0.91, 0.82, 0.71];
  return {
    ink: accent,
    start: lightenHex(accent, start),
    mid: lightenHex(accent, mid),
    end: lightenHex(accent, end),
    tile: /^#[0-9a-fA-F]{6}$/.test(softAccent) ? lightenHex(softAccent, 0.45) : lightenHex(accent, 0.92),
    wave: accent,
    frame: lightenHex(accent, 0.72),
  };
}

function GlassCard({ action, accent, softAccent, personalized }: { action: Action; accent: string; softAccent: string; personalized: boolean }) {
  const colors = cardColors(action.id, accent, softAccent, personalized);
  const surfaceId = `gg-surface-${action.id}`;
  // Dimensões medidas: percentuais no Svg absoluto não cobrem o card de forma confiável.
  const [size, setSize] = useState({ width: 0, height: 0 });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={action.enabled === false ? `${action.label}, recurso não disponível neste plano` : action.label}
      accessibilityState={{ disabled: action.enabled !== true }}
      accessibilityHint={action.enabled ? `Iniciar ${action.label.toLowerCase()}` : undefined}
      disabled={action.enabled !== true}
      onPress={action.onPress}
      onLayout={({ nativeEvent: { layout } }) => {
        if (layout.width !== size.width || layout.height !== size.height) setSize({ width: layout.width, height: layout.height });
      }}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: colors.mid, borderColor: `${colors.frame}CC`, shadowColor: colors.ink },
        action.enabled === false && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      {size.width > 2 && size.height > 2 && <Svg
        pointerEvents="none"
        accessible={false}
        style={styles.backgroundArt}
        width={size.width - 2 * styles.card.borderWidth}
        height={size.height - 2 * styles.card.borderWidth}
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
      >
        <Defs>
          <LinearGradient id={surfaceId} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor={colors.start} />
            <Stop offset="50%" stopColor={colors.mid} />
            <Stop offset="100%" stopColor={colors.end} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill={`url(#${surfaceId})`} />
        <Path d="M3 17 C5 6 15 3 34 2" fill="none" stroke="#FFFFFF" strokeOpacity="0.95" strokeWidth="1.3" />
      </Svg>}

      <View pointerEvents="none" style={styles.topHighlight} />
      <View style={[styles.iconTile, { backgroundColor: `${colors.tile}D9`, borderColor: '#FFFFFFB3', shadowColor: colors.ink }]}>
        <Ionicons name={action.icon} size={21} color={colors.ink} />
      </View>
      <Text style={styles.label} numberOfLines={2}>{action.label}</Text>
    </Pressable>
  );
}

/** Três ações, três frações iguais da largura disponível, sem tamanho fixo dos cards. */
export function ProfessionalGlamGlassQuickActions({
  accent,
  softAccent,
  personalized,
  canCreateGoal,
  canIndicateActivity,
  onInvite,
  onCreateGoal,
  onIndicateActivity,
}: Props) {
  const actions: Action[] = [
    { id: 'invite', label: 'Convidar paciente', icon: 'person-add-outline', enabled: true, onPress: onInvite },
    { id: 'goal', label: 'Criar meta', icon: 'flag-outline', enabled: canCreateGoal, onPress: onCreateGoal },
    { id: 'activity', label: 'Indicar atividade', icon: 'layers-outline', enabled: canIndicateActivity, onPress: onIndicateActivity },
  ];

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Ações rápidas</Text>
      <View style={styles.row}>
        {actions.map(action => (
          <GlassCard key={action.id} action={action} accent={accent} softAccent={softAccent} personalized={personalized} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12, marginTop: 3 },
  title: { color: '#213530', fontSize: 19, lineHeight: 25, fontWeight: '800', letterSpacing: -0.35 },
  row: { flexDirection: 'row', alignItems: 'stretch', gap: 8, width: '100%' },
  card: {
    flex: 1,
    minWidth: 0,
    borderRadius: 19,
    borderWidth: 1,
    overflow: 'hidden',
    paddingHorizontal: 5,
    paddingTop: 10,
    paddingBottom: 10,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.07,
    shadowRadius: 10,
    elevation: 2,
  },
  backgroundArt: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  topHighlight: {
    position: 'absolute', left: 2, right: 2, top: 1,
    borderTopLeftRadius: 18, borderTopRightRadius: 18,
    borderTopWidth: 1, borderTopColor: '#FFFFFF',
  },
  iconTile: {
    width: 36, height: 36, borderRadius: 13, borderWidth: 1.2,
    alignItems: 'center', justifyContent: 'center',
    shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.10, shadowRadius: 4, elevation: 1,
  },
  label: { color: '#203A32', textAlign: 'center', fontSize: 10.8, lineHeight: 14.3, fontWeight: '800', letterSpacing: -0.1 },
  disabled: { opacity: 0.65 },
  pressed: { opacity: 0.86, transform: [{ scale: 0.985 }] },
});
