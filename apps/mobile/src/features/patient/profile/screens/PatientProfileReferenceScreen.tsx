
import { useCallback, useEffect, useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Constants from "expo-constants";
import { router, useFocusEffect } from "expo-router";
import * as ImagePicker from "expo-image-picker";

import { Screen } from "@/components/ui";
import { api, apiBinary } from "@/lib/api";
import { PatientPhotoAvatar } from "@/features/patient/profile/components/PatientPhotoAvatar";
import type { User } from "@/lib/types";
import { useAuth } from "@/providers/auth-provider";
import { useProfessionalSpace } from "@/providers/professional-space-provider";
import { useOnboarding } from "@/providers/onboarding-provider";
import { ProductFeedbackSheet } from "@/features/feedback/components/ProductFeedback";
import { PushNotificationSetting } from "@/features/notifications/components/PushNotificationCard";
import { PatientNotificationSettings } from "@/features/notifications/components/PatientNotificationSettings";
import { BiometricSetting } from "@/features/security/components/BiometricSetting";
import { colors } from "@/theme/tokens";
import {
  ProfileAccountCard,
  ProfileActionRow,
  ProfileCareCard,
} from "@/features/patient/profile/components/ProfileVisuals";
import { PatientEditorialSpaceHeader } from "@/features/professional-space/components/PatientEditorialSpaceHeader";
import { ChangePasswordSheet } from "@/features/security/components/ChangePasswordSheet";

type PatientPronouns = "SHE_HER" | "HE_HIM" | "THEY_THEM";
type StoredPatientPronouns = PatientPronouns | "OTHER" | "PREFER_NOT_TO_SAY";
type PatientDetails = {
  firstName: string | null;
  lastName: string | null;
  pronouns: StoredPatientPronouns | null;
  pronounsCustom: string | null;
};
const pronounOptions:ReadonlyArray<{value:PatientPronouns|null;label:string}>=[
 {value:null,label:"Não informar"},
 {value:"SHE_HER",label:"Ela/dela"},
 {value:"HE_HIM",label:"Ele/dele"},
 {value:"THEY_THEM",label:"Elu/delu"},
];

type Panel =
  | "edit"
  | "details"
  | "name"
  | "notifications"
  | "preferences"
  | "security"
  | "about"
  | "accessibility"
  | null;

function SheetHeading({
  title,
  onClose,
  onBack,
}: {
  title: string;
  onClose: () => void;
  onBack?: () => void;
}) {
  return (
    <View style={styles.sheetHead}>
      {onBack ? (
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Voltar"
          style={styles.sheetBack}
        >
          <Ionicons name="chevron-back" size={21} color={colors.text} />
        </Pressable>
      ) : null}

      <Text accessibilityRole="header" style={styles.sheetTitle}>
        {title}
      </Text>

      <Pressable
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Fechar"
        style={styles.closeButton}
      >
        <Ionicons name="close" size={21} color={colors.text} />
      </Pressable>
    </View>
  );
}

function SheetText({ children }: { children: string }) {
  return <Text style={styles.sheetDescription}>{children}</Text>;
}

export default function PatientProfileReferenceScreen() {
  const { user, reloadUser, logout, logoutAll } = useAuth();
  const { openIntro, openGuidance, hasGuidance } = useOnboarding();
  const { space, palette, reload } = useProfessionalSpace();

  const [panel, setPanel] = useState<Panel>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [openingProfessionalPage, setOpeningProfessionalPage] =
    useState(false);
  const [editedName, setEditedName] = useState("");
  const [photoAvailable,setPhotoAvailable] = useState(false);
  const [photoRevision,setPhotoRevision] = useState(0);
  const [photoBusy,setPhotoBusy] = useState(false);
  const [firstName,setFirstName]=useState("");
  const [lastName,setLastName]=useState("");
  const [pronouns, setPronouns] = useState<PatientPronouns | null>(null);
  const [storedPronouns, setStoredPronouns] = useState<{
    pronouns: StoredPatientPronouns | null;
    pronounsCustom: string | null;
  } | null>(null);
  const [pronounsChanged, setPronounsChanged] = useState(false);
  const [loadingDetails,setLoadingDetails]=useState(false);
  const [detailsReady,setDetailsReady]=useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);

  const name = user?.displayName?.trim() || "Paciente";

  const loadPhotoStatus = useCallback(async()=>{
    try {
      const status=await api<{available:boolean;version:number}>("/me/patient-photo/status");
      setPhotoAvailable(status.available);
      setPhotoRevision(status.version);
    }catch{
      setPhotoAvailable(false);
    }
  },[]);
  useFocusEffect(
    useCallback(() => {
      void reload();
      void loadPhotoStatus();
    }, [reload,loadPhotoStatus])
  );

  useEffect(() => {
    setPanel(null);
    setSaveError("");
    setEditedName(user?.displayName ?? "");
  }, [user?.id]);

  const close = useCallback(() => {
    if (saving) return;

    setPanel(null);
    setSaveError("");
  }, [saving]);

  const openNameEditor = (next: "name" | "details") => {
    setSaveError("");
    if(next==="name"){
      setEditedName(user?.displayName ?? "");
      setPanel("name");
      return;
    }
    setPanel("details");
    setDetailsReady(false);
    setLoadingDetails(true);
    void api<PatientDetails>("/me/patient-details")
      .then(details=>{
        setFirstName(details.firstName ?? "");
        setLastName(details.lastName ?? "");
        setPronouns(
          details.pronouns === "SHE_HER" ||
          details.pronouns === "HE_HIM" ||
          details.pronouns === "THEY_THEM"
            ? details.pronouns
            : null
        );
        setStoredPronouns({
          pronouns: details.pronouns,
          pronounsCustom: details.pronounsCustom,
        });
        setPronounsChanged(false);
        setDetailsReady(true);
      })
      .catch(()=>setSaveError("Não foi possível carregar os dados pessoais. Tente novamente."))
      .finally(()=>setLoadingDetails(false));
  };

  const saveDetails=async()=>{
    if(saving||loadingDetails||!detailsReady)return;
    const first = firstName.trim();
    const last = lastName.trim();
    if(first.length>100||last.length>100){
      setSaveError("Nome e sobrenome devem ter no máximo 100 caracteres.");return;
    }

    setSaving(true);setSaveError("");
    try{
      await api<PatientDetails>("/me/patient-details",{
        method:"PUT",body:JSON.stringify({
          firstName: first || null,
          lastName: last || null,
          pronouns: pronounsChanged ? pronouns : storedPronouns?.pronouns ?? null,
          pronounsCustom: pronounsChanged ? null : storedPronouns?.pronounsCustom ?? null,
        }),
      });
      setPanel(null);
    }catch{setSaveError("Não foi possível salvar os dados pessoais. Tente novamente.");}
    finally{setSaving(false);}
  };

  const choosePatientPhoto = async () => {
    if(photoBusy||saving)return;
    try {
      const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();
      if(!permission.granted){
        Alert.alert("Acesso às fotos", "Autorize o acesso à galeria para selecionar sua foto.");
        return;
      }
      const selected=await ImagePicker.launchImageLibraryAsync({
        mediaTypes:["images"],allowsEditing:true,aspect:[1,1],quality:0.85,base64:true,
      });
      if(selected.canceled||!selected.assets[0]?.base64)return;
      const encoded=selected.assets[0].base64;
      if(encoded.length>7_100_000){Alert.alert("Imagem muito grande","Selecione uma imagem menor.");return;}
      const data=atob(encoded);
      const buffer=new ArrayBuffer(data.length);
      const bytes=new Uint8Array(buffer);
      for(let i=0;i<data.length;i++)bytes[i]=data.charCodeAt(i);
      setPhotoBusy(true);
      const status=await apiBinary<{available:true;version:number}>(
        "/me/patient-photo",buffer,"application/octet-stream");
      setPhotoAvailable(true);
      setPhotoRevision(status.version);
    }catch{
      Alert.alert("Não foi possível atualizar a foto", "Confira a imagem e tente novamente.");
    }finally{setPhotoBusy(false);}
  };

  const removePatientPhoto = () => {
    if(photoBusy||!photoAvailable)return;
    Alert.alert("Remover foto?", "Seu avatar voltará a mostrar as iniciais.",[
      {text:"Cancelar",style:"cancel"},
      {text:"Remover",style:"destructive",onPress:()=>{void (async()=>{
        setPhotoBusy(true);
        try{
          await api("/me/patient-photo",{method:"DELETE"});
          setPhotoAvailable(false);setPhotoRevision(0);
        }catch{Alert.alert("Não foi possível remover a foto", "Tente novamente.");}
        finally{setPhotoBusy(false);}
      })();}},
    ]);
  };

  const saveName = async () => {
    if (saving) return;

    const value = editedName.trim();

    if (!value || value.length > 100) {
      setSaveError("Informe um nome de 1 a 100 caracteres.");
      return;
    }

    setSaving(true);
    setSaveError("");

    try {
      if (value !== user?.displayName) {
        await api<User>("/me", {
          method: "PATCH",
          body: JSON.stringify({ displayName: value }),
        });

        await reloadUser();
      }

      setPanel(null);
    } catch {
      setSaveError(
        "Não foi possível salvar o nome. Verifique a conexão e tente novamente."
      );
    } finally {
      setSaving(false);
    }
  };

  const confirmLogout = (all: boolean) => {
    setPanel(null);

    Alert.alert(
      all ? "Sair de todos os dispositivos?" : "Sair da conta?",
      all
        ? "Todas as sessões ativas serão revogadas."
        : "Sua sessão neste aparelho será encerrada.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Sair",
          style: "destructive",
          onPress: () =>
            void (all ? logoutAll() : logout()).catch(() =>
              Alert.alert(
                "Não foi possível concluir",
                "Tente novamente. Suas credenciais e dados permanecem protegidos."
              )
            ),
        },
      ]
    );
  };

  const showFeedback = () => {
    setPanel(null);
    requestAnimationFrame(() => setFeedbackOpen(true));
  };

  const showIntro = () => {
    setPanel(null);
    requestAnimationFrame(openIntro);
  };

  const showGuidance = () => {
    setPanel(null);
    requestAnimationFrame(openGuidance);
  };

  const showRelationships = () => {
    setPanel(null);
    router.push("/(patient)/relationships");
  };

  // -------------------------------------------------
  // PÁGINA PÚBLICA DA PROFISSIONAL — V9
  // -------------------------------------------------
  // A API pode retornar "taisgb.localhost" no ambiente local.
  // A URL exibida deve apontar para o domínio público do Acolira.
  // Não utilizar siteUrl, pois representa o site externo.
  // O slug sempre vem do espaço autorizado pela API.

  const sourceHostname =
    space?.hostname?.trim().toLowerCase() ?? "";

  const hostnameMatch =
    /^([a-z](?:[a-z0-9-]{0,38}[a-z0-9])?)\.(?:localhost|acolira\.com\.br)$/.exec(
      sourceHostname
    );

  const professionalSlug = hostnameMatch?.[1] ?? "";

  const professionalPageHostValid =
    professionalSlug.length > 0 &&
    !professionalSlug.includes("--");

  const professionalPageHost = professionalPageHostValid
    ? `${professionalSlug}.acolira.com.br`
    : "";

  const professionalPageUrl = professionalPageHostValid
    ? `https://${professionalPageHost}/`
    : null;

  const openProfessionalPage = async () => {
    if (!professionalPageUrl || openingProfessionalPage) return;

    setOpeningProfessionalPage(true);

    try {
      await Linking.openURL(professionalPageUrl);
    } catch {
      Alert.alert(
        "Não foi possível abrir a página",
        "Confira sua conexão e tente novamente."
      );
    } finally {
      setOpeningProfessionalPage(false);
    }
  };

  const title: Record<Exclude<Panel, null>, string> = {
    edit: "Editar perfil",
    details: "Dados pessoais",
    name: "Nome de preferência",
    notifications: "Notificações",
    preferences: "Preferências de uso",
    security: "Privacidade e segurança",
    about: "Sobre o Acolira",
    accessibility: "Acessibilidade",
  };

  const rootPanel =
    panel === "edit" ||
    panel === "notifications" ||
    panel === "preferences" ||
    panel === "security" ||
    panel === "about";

  return (
    <>
      <Screen edges={["top", "left", "right"]}>
        <View style={styles.page}>
          <PatientEditorialSpaceHeader />

          <View style={styles.intro}>
            <Text style={styles.heading} accessibilityRole="header">
              Meu perfil
            </Text>
            <Text style={styles.introText}>
              Gerencie suas informações, preferências e cuidados no Acolira.
            </Text>
          </View>

          <ProfileAccountCard
            displayName={name}
            email={user?.email ?? ""}
            verified={user?.emailVerified === true}
            palette={palette}
            onEdit={() => setPanel("edit")}
            photoAvailable={photoAvailable}
            photoRevision={photoRevision}
            photoIdentityKey={user?.id ?? ""}
          />

          <View style={styles.careSection}>
            <ProfileCareCard
              professionalName={space?.professionalName ?? null}
              palette={palette}
              onPress={showRelationships}
              onOpenProfessionalPage={
                professionalPageUrl
                  ? () => void openProfessionalPage()
                  : undefined
              }
              professionalPageHost={
                professionalPageUrl
                  ? professionalPageHost
                  : undefined
              }
              showProfessionalMark={Boolean(space?.professionalName)}
              openingProfessionalPage={openingProfessionalPage}
            />
          </View>

          <View style={styles.menuSection}>
            <Text style={styles.menuHeading} accessibilityRole="header">
              Meus cuidados
            </Text>

            <View style={styles.menuList}>
              <ProfileActionRow
                testID="profile-notifications"
                icon="notifications-outline"
                title="Notificações"
                description="Escolha quais avisos deseja receber"
                color={palette.strong}
                onPress={() => setPanel("notifications")}
              />
              <ProfileActionRow
                icon="options-outline"
                title="Preferências de uso"
                description="Apresentação, orientações e acessibilidade"
                color={palette.strong}
                onPress={() => setPanel("preferences")}
              />
              <ProfileActionRow
                icon="shield-checkmark-outline"
                title="Privacidade e segurança"
                description="Alterar senha, biometria, sessões e consentimentos"
                color={palette.strong}
                onPress={() => setPanel("security")}
              />
              <ProfileActionRow
                icon="information-circle-outline"
                title="Sobre o Acolira"
                description="Versão do aplicativo e ajuda"
                color={palette.strong}
                onPress={() => setPanel("about")}
              />
            </View>
          </View>

          <Pressable
            testID="profile-logout"
            accessibilityRole="button"
            accessibilityLabel="Sair da conta neste dispositivo"
            onPress={() => confirmLogout(false)}
            style={({ pressed }) => [
              styles.logout,
              pressed && styles.logoutPressed,
            ]}
          >
            <Ionicons
              name="log-out-outline"
              size={19}
              color={colors.danger}
            />
            <Text style={styles.logoutText}>Sair da conta</Text>
          </Pressable>
        </View>
      </Screen>

      <Modal
        visible={panel !== null}
        transparent
        animationType="slide"
        onRequestClose={close}
        statusBarTranslucent
      >
        <KeyboardAvoidingView
          style={styles.modalRoot}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <Pressable
            style={styles.scrim}
            onPress={close}
            accessibilityLabel="Fechar janela"
            accessibilityRole="button"
          />

          <SafeAreaView
            edges={["bottom"]}
            style={styles.sheet}
            accessibilityViewIsModal
          >
            <View style={styles.handle} />

            {panel ? (
              <>
                <SheetHeading
                  title={title[panel]}
                  onClose={close}
                  onBack={
                    rootPanel
                      ? undefined
                      : () =>
                          setPanel(
                            panel === "accessibility"
                              ? "preferences"
                              : "edit"
                          )
                  }
                />

                <ScrollView
                  style={styles.sheetScroll}
                  contentContainerStyle={styles.sheetContent}
                  keyboardShouldPersistTaps="handled"
                >
                  {panel === "edit" ? (
                    <View style={styles.sheetGroup}>
                      <ProfileActionRow
                        icon="person-outline"
                        title="Dados pessoais"
                        description="Foto, nome, sobrenome, pronomes e e-mail"
                        color={palette.strong}
                        onPress={() => openNameEditor("details")}
                      />
                      <ProfileActionRow
                        icon="pencil-outline"
                        title="Nome de preferência"
                        description="Nome que será exibido no Acolira"
                        color={palette.strong}
                        onPress={() => openNameEditor("name")}
                      />
                      <ProfileActionRow
                        icon="accessibility-outline"
                        title="Acessibilidade"
                        description="Informações sobre os ajustes do dispositivo"
                        color={palette.strong}
                        onPress={() => setPanel("accessibility")}
                      />
                      <ProfileActionRow
                        icon="key-outline"
                        title="Alterar senha"
                        description="Atualize sua senha de acesso"
                        color={palette.strong}
                        onPress={() => {
                          setPanel(null);
                          requestAnimationFrame(() => setChangePasswordOpen(true));
                        }}
                      />
                    </View>
                  ) : null}

                  {panel === "details" ? (
                    <View style={styles.form}>
                      <SheetText>Atualize seus dados cadastrais. O e-mail de acesso permanece protegido.</SheetText>
                      <View style={styles.photoEditor}>
                        <PatientPhotoAvatar displayName={name} path="/me/patient-photo"
                          available={photoAvailable} revision={photoRevision} identityKey={user?.id ?? ""} size={80} tint={palette.strong}/>
                        <View style={{flex:1,gap:7}}>
                          <Text style={styles.fieldLabel}>Foto de perfil</Text>
                          <Pressable accessibilityRole="button" disabled={photoBusy}
                            onPress={()=>void choosePatientPhoto()} style={styles.photoButton}>
                            <Ionicons name="camera-outline" size={18} color={palette.strong}/>
                            <Text style={{color:palette.strong,fontWeight:"700"}}>{photoBusy?"Atualizando...":photoAvailable?"Trocar foto":"Adicionar foto"}</Text>
                          </Pressable>
                          {photoAvailable?<Pressable accessibilityRole="button" disabled={photoBusy}
                            onPress={removePatientPhoto}>
                            <Text style={{color:colors.danger}}>Remover foto</Text>
                          </Pressable>:null}
                          <Text style={styles.hint}>A foto fica visível apenas para você e a psicóloga com vínculo ativo.</Text>
                        </View>
                      </View>
                      {loadingDetails ? (
                        <Text style={styles.hint}>Carregando dados...</Text>
                      ) : (
                        <>
                          <Text style={styles.fieldLabel}>Nome</Text>
                          <TextInput testID="profile-first-name-input" style={[styles.input,{borderColor:palette.border}]}
                            value={firstName} onChangeText={setFirstName} autoCapitalize="words"
                            autoCorrect={false} maxLength={100} placeholder="Seu nome"
                            placeholderTextColor={colors.textSubtle} editable={!saving&&!loadingDetails}
                            accessibilityLabel="Nome" />
                          <Text style={styles.fieldLabel}>Sobrenome</Text>
                          <TextInput testID="profile-last-name-input" style={[styles.input,{borderColor:palette.border}]}
                            value={lastName} onChangeText={setLastName} autoCapitalize="words"
                            autoCorrect={false} maxLength={100} placeholder="Seu sobrenome"
                            placeholderTextColor={colors.textSubtle} editable={!saving&&!loadingDetails}
                            accessibilityLabel="Sobrenome" />
                          <Text style={styles.fieldLabel}>Pronomes (opcional)</Text>
                          <View style={styles.chips}>
                            {pronounOptions.map(option=>(
                              <Pressable key={option.value??"none"} accessibilityRole="radio"
                                accessibilityState={{checked:pronouns===option.value,disabled:saving}}
                                disabled={saving} onPress={() => {
                                  setPronouns(option.value);
                                  setPronounsChanged(true);
                                }}
                                style={[styles.chip,{borderColor:pronouns===option.value?palette.strong:colors.border},
                                  pronouns===option.value&&{backgroundColor:palette.soft}]}>
                                <Text style={[styles.chipText,pronouns===option.value&&{color:palette.strong}]}>{option.label}</Text>
                              </Pressable>
                            ))}
                          </View>

                          <Text style={styles.fieldLabel}>E-mail de acesso</Text>
                          <View style={styles.readOnly}>
                            <Text style={styles.readOnlyText}>{user?.email??""}</Text>
                          </View>
                          <Text style={styles.hint}>
                            {user?.emailVerified?"E-mail verificado. ":"E-mail não verificado. "}
                            Para alterar o endereço, entre pelo navegador.
                          </Text>
                        </>
                      )}
                      {saveError?<Text accessibilityRole="alert" style={styles.error}>{saveError}</Text>:null}
                      <Pressable testID="profile-save-details" onPress={()=>void saveDetails()}
                        accessibilityRole="button" accessibilityState={{disabled:saving||loadingDetails||!detailsReady}}
                        disabled={saving||loadingDetails||!detailsReady}
                        style={({pressed})=>[styles.primaryButton,{backgroundColor:palette.strong},
                          pressed&&styles.buttonPressed,(saving||loadingDetails||!detailsReady)&&styles.buttonDisabled]}>
                        <Text style={styles.primaryText}>{saving?"Salvando...":"Salvar dados pessoais"}</Text>
                      </Pressable>
                    </View>
                  ) : null}

                  {panel === "name" ? (
                    <View style={styles.form}>
                      <SheetText>O nome de preferência aparece no Acolira sem substituir seu nome cadastral.</SheetText>
                      <Text style={styles.fieldLabel}>Nome de preferência</Text>
                      <TextInput testID="profile-display-name-input" style={[styles.input,{borderColor:palette.border}]}
                        value={editedName} onChangeText={setEditedName} autoCapitalize="words"
                        maxLength={100} autoCorrect={false} placeholder="Como deseja que seu nome apareça"
                        placeholderTextColor={colors.textSubtle} editable={!saving}
                        accessibilityLabel="Nome de preferência" />
                      <Text style={styles.hint}>O nome de exibição atual é obrigatório na API. Uma versão futura poderá permitir apagá-lo.</Text>
                      {saveError?<Text accessibilityRole="alert" style={styles.error}>{saveError}</Text>:null}
                      <Pressable testID="profile-save-name" onPress={()=>void saveName()}
                        accessibilityRole="button" accessibilityState={{disabled:saving}} disabled={saving}
                        style={({pressed})=>[styles.primaryButton,{backgroundColor:palette.strong},
                          pressed&&styles.buttonPressed,saving&&styles.buttonDisabled]}>
                        <Text style={styles.primaryText}>{saving?"Salvando...":"Salvar nome"}</Text>
                      </Pressable>
                    </View>
                  ) : null}

                  {panel === "notifications" ? (
                    <View style={styles.sheetGroup}>
                      <SheetText>
                        Escolha se deseja receber avisos de metas,
                        atividades e convites. Os avisos não incluem
                        conteúdo clínico.
                      </SheetText>
                      <View style={styles.existingSetting}>
                        <PushNotificationSetting last />
                      </View>
                      <PatientNotificationSettings accentColor={palette.strong} />
                    </View>
                  ) : null}

                  {panel === "preferences" ? (
                    <View style={styles.sheetGroup}>
                      <ProfileActionRow
                        icon="book-outline"
                        title="Como usar o Acolira"
                        description="Rever a apresentação do aplicativo"
                        color={palette.strong}
                        onPress={showIntro}
                      />
                      {hasGuidance ? (
                        <ProfileActionRow
                          icon="chatbubble-ellipses-outline"
                          title="Orientação da psicóloga"
                          description="Rever a mensagem do espaço profissional"
                          color={palette.strong}
                          onPress={showGuidance}
                        />
                      ) : null}
                      <ProfileActionRow
                        icon="accessibility-outline"
                        title="Acessibilidade"
                        description="Opções disponíveis no dispositivo"
                        color={palette.strong}
                        onPress={() => setPanel("accessibility")}
                      />
                    </View>
                  ) : null}

                  {panel === "security" ? (
                    <View style={styles.sheetGroup}>
                      <ProfileActionRow
                        icon="people-outline"
                        title="Meu acompanhamento"
                        description="Vínculos, histórico compartilhado e consentimentos"
                        color={palette.strong}
                        onPress={showRelationships}
                      />
                      <View style={styles.existingSetting}>
                        <BiometricSetting
                          last
                          accentColor={palette.strong}
                        />
                      </View>
                      <ProfileActionRow
                        icon="key-outline"
                        title="Alterar senha"
                        description="Atualize sua senha de acesso"
                        color={palette.strong}
                        onPress={() => {
                          setPanel(null);
                          requestAnimationFrame(() => setChangePasswordOpen(true));
                        }}
                      />
                      <ProfileActionRow
                        testID="profile-change-email"
                        icon="mail-outline"
                        title="Alterar e-mail"
                        description="Troque o endereço de acesso com confirmação por e-mail"
                        color={palette.strong}
                        onPress={() => {
                          setPanel(null);
                          setTimeout(() => router.push("/(patient)/email-change" as never), 320);
                        }}
                      />
                      <ProfileActionRow
                        icon="log-out-outline"
                        title="Sair deste dispositivo"
                        description="Encerra somente esta sessão"
                        color={colors.danger}
                        onPress={() => confirmLogout(false)}
                      />
                      <ProfileActionRow
                        icon="shield-outline"
                        title="Sair de todos os dispositivos"
                        description="Revoga todas as sessões ativas"
                        color={colors.danger}
                        onPress={() => confirmLogout(true)}
                      />
                    </View>
                  ) : null}

                  {panel === "about" ? (
                    <View style={styles.sheetGroup}>
                      <Text style={styles.appBrand}>acolira</Text>
                      <Text style={styles.aboutVersion}>
                        Versão{" "}
                        {Constants.expoConfig?.version ?? "não informada"}
                      </Text>
                      <ProfileActionRow
                        icon="help-circle-outline"
                        title="Central de Ajuda"
                        description="Perguntas frequentes e suporte"
                        color={palette.strong}
                        onPress={() => {
                          setPanel(null);
                          setTimeout(() => router.push("/(patient)/help" as never), 320);
                        }}
                      />
                      <ProfileActionRow
                        icon="book-outline"
                        title="Como usar o Acolira"
                        description="Rever apresentação"
                        color={palette.strong}
                        onPress={showIntro}
                      />
                      <ProfileActionRow
                        icon="chatbubble-ellipses-outline"
                        title="Enviar feedback do beta"
                        description="Conte o que podemos melhorar"
                        color={palette.strong}
                        onPress={showFeedback}
                      />
                    </View>
                  ) : null}

                  {panel === "accessibility" ? (
                    <View style={styles.accessibilityBox}>
                      <Ionicons
                        name="accessibility-outline"
                        size={25}
                        color={palette.strong}
                      />
                      <Text style={styles.accessibilityTitle}>
                        Acessibilidade no Acolira
                      </Text>
                      <SheetText>
                        O aplicativo respeita os ajustes de tamanho de texto
                        e acessibilidade disponíveis no Android e iOS.
                        Você pode alterá-los nas configurações do aparelho.
                      </SheetText>
                    </View>
                  ) : null}
                </ScrollView>
              </>
            ) : null}
          </SafeAreaView>
        </KeyboardAvoidingView>
      </Modal>
          <ChangePasswordSheet
            visible={changePasswordOpen}
            onClose={() => setChangePasswordOpen(false)}
            accentColor={palette.strong}
          />

      <ProductFeedbackSheet
        visible={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
        route="/(patient)/(tabs)/profile"
        accentColor={palette.strong}
      />
    </>
  );
}

const styles = StyleSheet.create({
  page: {
    gap: 0,
    paddingBottom: 12,
  },
  intro: {
    marginTop: 19,
    gap: 4,
    marginBottom: 19,
  },
  heading: {
    color: colors.text,
    fontSize: 29,
    lineHeight: 36,
    fontWeight: "800",
    letterSpacing: -0.65,
  },
  introText: {
    color: colors.textMuted,
    fontSize: 13.5,
    lineHeight: 20,
    maxWidth: 320,
  },
  careSection: {
    marginTop: 14,
  },
  menuSection: {
    marginTop: 23,
    gap: 10,
  },
  menuHeading: {
    color: colors.text,
    fontSize: 19,
    fontWeight: "800",
    lineHeight: 26,
    letterSpacing: -0.4,
  },
  menuList: {
    gap: 6,
  },
  logout: {
    marginTop: 26,
    borderWidth: 1,
    borderColor: "#DCB9B9",
    backgroundColor: colors.surface,
    minHeight: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
    flexDirection: "row",
  },
  logoutPressed: {
    opacity: 0.7,
  },
  logoutText: {
    color: colors.danger,
    fontSize: 14.5,
    fontWeight: "700",
  },
  modalRoot: {
    flex: 1,
    justifyContent: "flex-end",
  },
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0, 0, 0, 0.50)",
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 27,
    borderTopRightRadius: 27,
    maxHeight: "86%",
    minHeight: 300,
    paddingTop: 10,
  },
  handle: {
    width: 38,
    height: 5,
    backgroundColor: colors.border,
    borderRadius: 4,
    alignSelf: "center",
    marginBottom: 12,
  },
  sheetHead: {
    paddingHorizontal: 22,
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  sheetTitle: {
    flex: 1,
    color: colors.text,
    fontSize: 21,
    fontWeight: "800",
    letterSpacing: -0.4,
  },
  closeButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surfaceMuted,
    justifyContent: "center",
    alignItems: "center",
  },
  sheetBack: {
    width: 28,
    height: 40,
    alignItems: "flex-start",
    justifyContent: "center",
  },
  sheetScroll: {
    flexShrink: 1,
  },
  sheetContent: {
    paddingHorizontal: 20,
    paddingTop: 9,
    paddingBottom: 26,
  },
  sheetGroup: {
    gap: 7,
  },
  sheetDescription: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 6,
  },
  form: { gap: 10 },
  photoEditor:{flexDirection:"row",alignItems:"center",gap:16,marginBottom:10},
  photoButton:{flexDirection:"row",alignItems:"center",gap:8,alignSelf:"flex-start",paddingVertical:7},
  chips: { flexDirection:"row",flexWrap:"wrap",gap:8 },
  chip: { borderWidth:1,borderRadius:18,paddingHorizontal:12,paddingVertical:9,minHeight:40,justifyContent:"center" },
  chipText: {fontSize:13,color:colors.text},
  fieldLabel: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
    marginTop: 3,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    minHeight: 50,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: colors.text,
    backgroundColor: colors.surface,
    fontSize: 16,
  },
  readOnly: {
    borderColor: colors.border,
    borderWidth: 1,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 12,
  },
  readOnlyText: {
    color: colors.textMuted,
    fontSize: 14,
  },
  hint: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: -5,
  },
  error: {
    color: colors.danger,
    fontSize: 12,
    lineHeight: 18,
  },
  primaryButton: {
    minHeight: 48,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  primaryText: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.textOnAction,
  },
  buttonPressed: {
    opacity: 0.82,
  },
  buttonDisabled: {
    opacity: 0.52,
  },
  existingSetting: {
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    backgroundColor: colors.surface,
  },
  appBrand: {
    textAlign: "center",
    fontSize: 29,
    fontWeight: "800",
    letterSpacing: -1,
    color: colors.primary,
  },
  aboutVersion: {
    color: colors.textMuted,
    fontSize: 12,
    textAlign: "center",
    marginBottom: 10,
  },
  accessibilityBox: {
    paddingHorizontal: 9,
    paddingVertical: 12,
    gap: 10,
  },
  accessibilityTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: colors.text,
  },
});
