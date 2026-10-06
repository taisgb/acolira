import { Alert, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Card, Screen, SectionHeader, Subtitle, TextButton, Title, uiStyles } from "@/components/ui";
import { PushNotificationCard } from "@/components/push-notification-card";
import { useAuth } from "@/providers/auth-provider";
import { colors, spacing } from "@/theme/tokens";

export default function ProfileScreen() {
  const { user, logout, logoutAll } = useAuth();
  return <Screen>
    <Title>Perfil</Title><Subtitle>Conta, acompanhamento e segurança.</Subtitle>
    <Card><View style={styles.identity}><View style={styles.avatar}><Text style={styles.avatarText}>{user?.displayName?.slice(0,1).toUpperCase()}</Text></View><View style={{flex:1}}><Text style={uiStyles.cardTitle}>{user?.displayName}</Text><Text style={uiStyles.muted}>{user?.email}</Text></View></View><Text style={styles.verified}>{user?.emailVerified?"E-mail verificado":"E-mail ainda não verificado"}</Text></Card>
    <SectionHeader title="Acompanhamento"/><TextButton onPress={()=>router.push("/(patient)/relationships")}>Meu acompanhamento e consentimentos →</TextButton>
    <SectionHeader title="Notificações"/><PushNotificationCard/>
    <SectionHeader title="Segurança"/><View style={styles.security}><TextButton onPress={()=>void logout()}>Sair deste dispositivo</TextButton><TextButton danger onPress={()=>void logoutAll().catch(()=>Alert.alert("Outras sessões não encerradas","Não foi possível confirmar a revogação. Tente novamente. Você também pode sair apenas deste dispositivo."))}>Sair de todos os dispositivos</TextButton></View>
  </Screen>;
}
const styles=StyleSheet.create({identity:{flexDirection:"row",alignItems:"center",gap:spacing.sm},avatar:{width:44,height:44,borderRadius:22,backgroundColor:colors.primaryFaint,alignItems:"center",justifyContent:"center"},avatarText:{color:colors.primary,fontWeight:"800"},verified:{color:colors.positive,fontSize:12,fontWeight:"700"},security:{gap:spacing.xs}});
