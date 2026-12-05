import { setAudioModeAsync } from "expo-audio";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { FoundationsView } from "@/components/studio/FoundationsView";
import { LabView } from "@/components/studio/LabView";
import { ReadView } from "@/components/studio/ReadView";
import { ReviewView } from "@/components/studio/ReviewView";
import { studioStyles as s } from "@/components/studio/studioStyles";
import { WriteView } from "@/components/studio/WriteView";
import { useApp } from "@/context/AppContext";
import { nextPinyinFadeMode, type StudioPinyinFadeMode } from "@/lib/pinyinFade";

type StudioSubTab = "foundations" | "write" | "read" | "lab" | "review";

const VALID_TABS: StudioSubTab[] = ["foundations", "write", "read", "lab", "review"];

export default function MandarinStudioScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ tab?: string; char?: string; text?: string }>();
  const {
    settings,
    hasActiveLlm,
    orchestrator,
    tts,
    appLanguage,
    useEarpiece,
    mandarinStore,
    packInfo,
    refreshMandarinState,
    downloadMandarinPack,
    importMandarinPackFile,
  } = useApp();

  const [activeTab, setActiveTab] = useState<StudioSubTab>("foundations");
  const [scriptMode, setScriptMode] = useState<"simplified" | "traditional">(
    settings.script === "traditional" ? "traditional" : "simplified",
  );
  const [fadeMode, setFadeMode] = useState<StudioPinyinFadeMode>("full");
  const [selectedChar, setSelectedChar] = useState<string>("十");
  const [labInitialText, setLabInitialText] = useState<string | undefined>(undefined);
  const [isDrawing, setIsDrawing] = useState(false);
  const [downloadingTier, setDownloadingTier] = useState<"starter" | "full" | null>(null);

  useEffect(() => {
    void setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: false,
      interruptionMode: "doNotMix",
      shouldPlayInBackground: false,
      shouldRouteThroughEarpiece: useEarpiece,
    }).catch(() => undefined);
  }, [useEarpiece]);

  useEffect(() => {
    if (params.tab && (VALID_TABS as string[]).includes(params.tab)) {
      setActiveTab(params.tab as StudioSubTab);
    }
    if (params.char) {
      setSelectedChar(params.char.trim().slice(0, 1));
      if (!params.tab) setActiveTab("write");
    }
    if (params.text) {
      setLabInitialText(params.text);
      if (!params.tab) setActiveTab("lab");
    }
  }, [params.char, params.tab, params.text]);

  const isPt = appLanguage === "pt" || settings.native_lang.startsWith("pt");
  const nativeLang = settings.native_lang ?? (appLanguage === "pt" ? "pt-BR" : "en");

  const handleDownloadPack = async (tier: "starter" | "full") => {
    setDownloadingTier(tier);
    try {
      await downloadMandarinPack(tier);
      Alert.alert(t("studio.title"), t("studio.packReadyAlert"));
    } catch (err) {
      Alert.alert(t("studio.title"), err instanceof Error ? err.message : "Download failed");
    } finally {
      setDownloadingTier(null);
    }
  };

  const handleImportPack = async () => {
    try {
      const info = await importMandarinPackFile();
      if (info) {
        Alert.alert(t("studio.title"), t("studio.packReadyAlert"));
      }
    } catch (err) {
      Alert.alert(t("studio.title"), err instanceof Error ? err.message : "Import failed");
    }
  };

  const handleSpeakText = (zh: string) => {
    const clean = zh.trim();
    if (!clean) return;
    tts.speak(clean, {
      language: "zh",
      rate: settings.tts_speed,
      interrupt: true,
    });
  };

  const handlePracticeTalk = (zh: string) => {
    const clean = zh.trim();
    if (!clean) return;
    router.push({ pathname: "/", params: { practice: clean } });
  };

  const fadeLabel =
    fadeMode === "full"
      ? t("studio.fadeFull")
      : fadeMode === "hover"
        ? t("studio.fadeHover")
        : t("studio.fadeHanzi");

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      scrollEnabled={!isDrawing}
      keyboardShouldPersistTaps="handled"
    >
      <View style={{ gap: 4 }}>
        <Text style={styles.title}>{t("studio.title")}</Text>
        <Text style={s.muted}>{t("studio.subtitle")}</Text>
      </View>

      {/* Offline Pack Card */}
      <View style={s.card}>
        <Text style={s.cardTitle}>{t("studio.packCardTitle")}</Text>
        <Text style={s.muted}>
          {packInfo
            ? t("studio.packInstalled", { tier: packInfo.tier, version: packInfo.version })
            : t("studio.packNotInstalled")}
        </Text>
        {downloadingTier ? (
          <View style={s.row}>
            <ActivityIndicator color="#818CF8" size="small" />
            <Text style={s.muted}>{t("studio.downloadingPack")}</Text>
          </View>
        ) : (
          <View style={s.row}>
            <Pressable style={s.primaryBtn} onPress={() => void handleDownloadPack("starter")}>
              <Text style={s.btnText}>{t("studio.downloadStarterBtn")}</Text>
            </Pressable>
            <Pressable style={s.secondaryBtn} onPress={() => void handleDownloadPack("full")}>
              <Text style={s.chipText}>{t("studio.downloadFullBtn")}</Text>
            </Pressable>
            <Pressable style={s.secondaryBtn} onPress={() => void handleImportPack()}>
              <Text style={s.chipText}>{t("studio.importPackBtn")}</Text>
            </Pressable>
          </View>
        )}
      </View>

      {/* Global Script & Pinyin Fade Controls */}
      <View style={s.row}>
        <Pressable
          style={s.chip}
          onPress={() => setScriptMode((prev) => (prev === "simplified" ? "traditional" : "simplified"))}
        >
          <Text style={s.chipText}>
            {`${t("studio.scriptToggle")}: ${scriptMode === "simplified" ? t("settings.simplified") : t("settings.traditional")}`}
          </Text>
        </Pressable>
        <Pressable style={s.chip} onPress={() => setFadeMode((prev) => nextPinyinFadeMode(prev))}>
          <Text style={s.chipText}>{`${t("studio.fadeLabel")}: ${fadeLabel}`}</Text>
        </Pressable>
      </View>

      {/* Studio Sub-tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row}>
        {VALID_TABS.map((tab) => (
          <Pressable
            key={tab}
            style={[s.chip, activeTab === tab && s.chipActive]}
            onPress={() => setActiveTab(tab)}
          >
            <Text style={s.chipText}>{t(`studio.subTabs.${tab}`)}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {activeTab === "foundations" && (
        <FoundationsView
          store={mandarinStore}
          isPt={isPt}
          onSpeakText={handleSpeakText}
          onPracticeTalk={handlePracticeTalk}
        />
      )}

      {activeTab === "write" && (
        <WriteView
          store={mandarinStore}
          initialChar={selectedChar}
          scriptMode={scriptMode}
          onAttemptRecorded={refreshMandarinState}
          onSpeakText={handleSpeakText}
          onPracticeTalk={handlePracticeTalk}
          onDrawStateChange={setIsDrawing}
        />
      )}

      {activeTab === "read" && (
        <ReadView
          store={mandarinStore}
          orchestrator={orchestrator}
          hasActiveLlm={hasActiveLlm}
          isPt={isPt}
          nativeLang={nativeLang}
          scriptMode={scriptMode}
          fadeMode={fadeMode}
          onOpenModels={() => router.push("/models")}
          onOpenCharWrite={(ch) => {
            setSelectedChar(ch);
            setActiveTab("write");
          }}
          onSpeakText={handleSpeakText}
          onPracticeTalk={handlePracticeTalk}
        />
      )}

      {activeTab === "lab" && (
        <LabView
          store={mandarinStore}
          orchestrator={orchestrator}
          hasActiveLlm={hasActiveLlm}
          isPt={isPt}
          nativeLang={nativeLang}
          initialText={labInitialText}
          onOpenModels={() => router.push("/models")}
          onOpenCharWrite={(ch) => {
            setSelectedChar(ch);
            setActiveTab("write");
          }}
          onSpeakText={handleSpeakText}
          onPracticeTalk={handlePracticeTalk}
        />
      )}

      {activeTab === "review" && (
        <ReviewView
          store={mandarinStore}
          onReviewRecorded={refreshMandarinState}
          onOpenCharWrite={(ch) => {
            setSelectedChar(ch);
            setActiveTab("write");
          }}
          onSpeakText={handleSpeakText}
        />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#050814" },
  content: { padding: 14, gap: 12, paddingBottom: 32 },
  title: { color: "#FFFFFF", fontSize: 20, fontWeight: "800" },
});
