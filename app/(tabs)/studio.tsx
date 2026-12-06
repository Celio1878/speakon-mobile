import { Ionicons } from "@expo/vector-icons";
import { setAudioModeAsync } from "expo-audio";
import { router, useLocalSearchParams } from "expo-router";
import { type ComponentProps, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { FoundationsView } from "@/components/studio/FoundationsView";
import { LabView } from "@/components/studio/LabView";
import { ReadView } from "@/components/studio/ReadView";
import { ReviewView } from "@/components/studio/ReviewView";
import { WriteView } from "@/components/studio/WriteView";
import { AppKeyboardToolbar, Badge, Button, Card, Chip, ScreenHeader } from "@/components/ui";
import { useApp } from "@/context/AppContext";
import { nextPinyinFadeMode, type StudioPinyinFadeMode } from "@/lib/pinyinFade";
import { useTheme } from "@/theme/ThemeContext";
import { RADII, SPACING, TYPOGRAPHY } from "@/theme/tokens";

type StudioSubTab = "foundations" | "write" | "read" | "lab" | "review";

const VALID_TABS: StudioSubTab[] = ["foundations", "write", "read", "lab", "review"];

const TAB_ICONS: Record<StudioSubTab, ComponentProps<typeof Ionicons>["name"]> = {
  foundations: "layers-outline",
  write: "brush-outline",
  read: "book-outline",
  lab: "flask-outline",
  review: "albums-outline",
};

export default function MandarinStudioScreen() {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const c = theme.colors;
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
  const [readInitialText, setReadInitialText] = useState<string | undefined>(undefined);
  const [isDrawing, setIsDrawing] = useState(false);
  const [downloadingTier, setDownloadingTier] = useState<"starter" | "full" | null>(null);
  const [packDrawerOpen, setPackDrawerOpen] = useState(false);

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
      if (params.tab === "read") {
        setReadInitialText(params.text);
      } else {
        setLabInitialText(params.text);
        if (!params.tab) setActiveTab("lab");
      }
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

  const showPackDrawer = packDrawerOpen || downloadingTier !== null;

  return (
    <View style={[styles.container, { backgroundColor: c.bgCanvas }]}>
      {/* Pinned Safe-Area Studio Header & Sub-Tab Controls */}
      <ScreenHeader
        title={t("studio.title")}
        subtitle={t("studio.subtitle")}
        bordered={false}
        rightSlot={
          <Badge
            dot
            tone={packInfo ? "success" : "warning"}
            label={
              packInfo
                ? t("studio.packPillInstalled", { tier: packInfo.tier })
                : t("studio.packPillBuiltin")
            }
            onPress={() => setPackDrawerOpen((prev) => !prev)}
          />
        }
      />

      <View
        style={[
          styles.pinnedToolbar,
          { backgroundColor: c.bgCanvas, borderBottomColor: c.borderSubtle },
        ]}
      >
        {/* Global Script & Pinyin Fade Pills */}
        <View style={styles.toggleRow}>
          <Chip
            compact
            icon="swap-horizontal-outline"
            label={`${t("studio.scriptToggle")}: ${
              scriptMode === "simplified" ? t("settings.simplified") : t("settings.traditional")
            }`}
            onPress={() =>
              setScriptMode((prev) => (prev === "simplified" ? "traditional" : "simplified"))
            }
          />
          <Chip
            compact
            icon="eye-outline"
            label={`${t("studio.fadeLabel")}: ${fadeLabel}`}
            onPress={() => setFadeMode((prev) => nextPinyinFadeMode(prev))}
          />
        </View>

        {/* 5-Tab Studio Navigation Strip */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.subTabRow}
        >
          {VALID_TABS.map((tab) => {
            const active = activeTab === tab;
            return (
              <Pressable
                key={tab}
                onPress={() => setActiveTab(tab)}
                style={[
                  styles.subTabPill,
                  active
                    ? { backgroundColor: c.accentSoft, borderColor: c.accentBorder }
                    : { backgroundColor: c.bgSurface, borderColor: c.borderSubtle },
                ]}
              >
                <Ionicons
                  name={TAB_ICONS[tab]}
                  size={15}
                  color={active ? c.accentText : c.textSecondary}
                />
                <Text
                  style={[
                    styles.subTabText,
                    { color: active ? c.accentText : c.textSecondary },
                  ]}
                >
                  {t(`studio.subTabs.${tab}`)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Scrollable Studio Workspace (Scroll locked during Skia calligraphy drawing) */}
      <KeyboardAwareScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        scrollEnabled={!isDrawing}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
        bottomOffset={64}
        extraKeyboardSpace={44}
      >
        {showPackDrawer ? (
          <Card variant={packInfo ? "default" : "subtle"}>
            <View style={styles.rowBetween}>
              <Text style={[TYPOGRAPHY.section, { color: c.textPrimary }]}>
                {t("studio.packCardTitle")}
              </Text>
              {downloadingTier === null ? (
                <Pressable hitSlop={8} onPress={() => setPackDrawerOpen(false)}>
                  <Ionicons name="chevron-up" size={18} color={c.textMuted} />
                </Pressable>
              ) : null}
            </View>
            <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary }]}>
              {packInfo
                ? t("studio.packInstalled", { tier: packInfo.tier, version: packInfo.version })
                : t("studio.packNotInstalled")}
            </Text>
            {downloadingTier ? (
              <View style={styles.row}>
                <ActivityIndicator color={c.accentPrimary} size="small" />
                <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary }]}>
                  {t("studio.downloadingPack")}
                </Text>
              </View>
            ) : (
              <View style={styles.row}>
                <Button
                  size="sm"
                  icon="cloud-download-outline"
                  label={t("studio.downloadStarterBtn")}
                  onPress={() => void handleDownloadPack("starter")}
                />
                <Button
                  size="sm"
                  variant="secondary"
                  icon="layers-outline"
                  label={t("studio.downloadFullBtn")}
                  onPress={() => void handleDownloadPack("full")}
                />
                <Button
                  size="sm"
                  variant="secondary"
                  icon="folder-open-outline"
                  label={t("studio.importPackBtn")}
                  onPress={() => void handleImportPack()}
                />
              </View>
            )}
          </Card>
        ) : null}

        {activeTab === "foundations" ? (
          <FoundationsView
            store={mandarinStore}
            isPt={isPt}
            onOpenCharWrite={(ch) => {
              setSelectedChar(ch);
              setActiveTab("write");
            }}
            onSpeakText={handleSpeakText}
            onPracticeTalk={handlePracticeTalk}
          />
        ) : null}

        {activeTab === "write" ? (
          <WriteView
            store={mandarinStore}
            initialChar={selectedChar}
            scriptMode={scriptMode}
            onAttemptRecorded={refreshMandarinState}
            onSpeakText={handleSpeakText}
            onPracticeTalk={handlePracticeTalk}
            onDrawStateChange={setIsDrawing}
          />
        ) : null}

        {activeTab === "read" ? (
          <ReadView
            store={mandarinStore}
            orchestrator={orchestrator}
            hasActiveLlm={hasActiveLlm}
            isPt={isPt}
            nativeLang={nativeLang}
            scriptMode={scriptMode}
            fadeMode={fadeMode}
            initialText={readInitialText}
            onOpenModels={() => router.push("/models")}
            onOpenCharWrite={(ch) => {
              setSelectedChar(ch);
              setActiveTab("write");
            }}
            onOpenDissect={(txt) => {
              setLabInitialText(txt);
              setActiveTab("lab");
            }}
            onReviewAdded={refreshMandarinState}
            onSpeakText={handleSpeakText}
            onPracticeTalk={handlePracticeTalk}
          />
        ) : null}

        {activeTab === "lab" ? (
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
        ) : null}

        {activeTab === "review" ? (
          <ReviewView
            store={mandarinStore}
            onReviewRecorded={refreshMandarinState}
            onOpenCharWrite={(ch) => {
              setSelectedChar(ch);
              setActiveTab("write");
            }}
            onSpeakText={handleSpeakText}
          />
        ) : null}
      </KeyboardAwareScrollView>
      <AppKeyboardToolbar />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  pinnedToolbar: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
    gap: SPACING.sm,
  },
  toggleRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
  subTabRow: {
    flexDirection: "row",
    gap: SPACING.sm,
  },
  subTabPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: RADII.full,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  subTabText: {
    fontSize: 12,
    fontWeight: "700",
  },
  scroll: { flex: 1 },
  content: {
    padding: SPACING.lg,
    gap: SPACING.md + 2,
    paddingBottom: SPACING.xxxl,
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.sm,
    alignItems: "center",
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
});
