import { View, StyleSheet } from "react-native";
import { Empty, ErrorText, TextButton } from "@/shared/ui";
import { spacing } from "@/theme/tokens";

/** Uniformiza estados de falha e ausência de dados sem inferir informação clínica. */
export function ProfessionalFeedbackState({ title, description, error, onRetry }: {
  title: string;
  description: string;
  error?: string;
  onRetry?: () => void;
}) {
  if (error) return <View style={styles.container}>
    <ErrorText message={error} />
    {onRetry ? <TextButton onPress={onRetry}>Tentar novamente</TextButton> : null}
  </View>;
  return <Empty title={title} description={description} />;
}
const styles = StyleSheet.create({ container: { gap: spacing.sm } });
