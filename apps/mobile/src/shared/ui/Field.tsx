import { Text, TextInput, View, type TextInputProps } from "react-native";
import { colors } from "@/theme/tokens";
import { styles } from "./styles";

export function Field(props: TextInputProps & { label: string }) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput placeholderTextColor={colors.textMuted} {...props} style={[styles.input, props.style]} />
    </View>
  );
}
