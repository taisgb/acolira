import { Pressable, Text, View } from "react-native";
import { styles } from "./styles";

export function SectionHeader({ title, action, onAction, accentColor }: { title: string; action?: string; onAction?: () => void; accentColor?: string }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action && onAction ? (
        <Pressable accessibilityRole="button" hitSlop={8} onPress={onAction}>
          <Text style={[styles.sectionAction, accentColor ? { color: accentColor } : null]}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
