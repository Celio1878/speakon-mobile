import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useApp } from "@/context/AppContext";
import type { VoiceReadinessEntry } from "@/engine/ttsService";
import {
  MODEL_TIERS,
  formatBytesCompact,
  getArtifactsForTier,
} from "@/models/catalog";
import { getAvailableStorageBytes } from "@/models/modelManager";
import type { ModelTierId } from "@/types/domain";

const TIER_ORDER: ModelTierId[] = ["lite", "balanced", "pro"];

const VOICE_SAMPLES: Record<string, string> = {
  en: "Hello! Ready to practice English offline.",
  es: "¡Hola! Listos para practicar español.",
  zh: "你好！我们开始练习中文吧。",
  pt: "Olá! Vamos praticar português juntos.",
  de: "Hallo! Bereit für Deutsch.",
  it: "Ciao! Pronti per praticare italiano.",
  fr: "Bonjour ! Prêt pour pratiquer le français.",
};

export default function ModelsManagerScreen() {
  const { t } = useTranslation();
  const {
    deviceRamBytes,
    recommendedTier,
    settings,
    installedModels,
    downloadProgress,
    downloadTier,
    pauseDownload,
    resumeDownload,
    cancelDownload,
    importLocalModel,
    scanPreloadedModels,
    deleteModelTier,
    activateTier,
    setMemoryMode,
    tts,
  } = useApp();

  const [voices, setVoices] = useState<VoiceReadinessEntry[]>([]);
  const [checkingVoices, setCheckingVoices] = useState(false);

  const checkVoices = async () => {
    setCheckingVoices(true);
    try {
      const list = await tts.checkVoiceReadiness();
      setVoices(list);
    } finally {
      setCheckingVoices(false);
    }
  };

  useEffect(() => {
    void checkVoices();
  }, []);

  const installedIds = new Set(installedModels.map((m) => m.id));
  const ramLabel = deviceRamBytes ? formatBytesCompact(deviceRamBytes) : "Unknown";
  const freeLabel = formatBytesCompact(getAvailableStorageBytes());
  const isDownloading =
    downloadProgress.phase === "downloading" ||
    downloadProgress.phase === "verifying" ||
    downloadProgress.phase === "paused";
  const pct =
    downloadProgress.overallBytesTotal > 0
      ? Math.min(
          100,
          Math.round((downloadProgress.overallBytesWritten / downloadProgress.overallBytesTotal) * 100),
        )
      : 0;

  const handleDownloadTier = async (tier: ModelTierId) => {
    try {
      await downloadTier(tier);
    } catch (err) {
      Alert.alert(t("models.title"), err instanceof Error ? err.message : "Download error");
    }
  };

  const handleImportFile = async () => {
    try {
      const res = await importLocalModel();
      if (res) {
        Alert.alert(t("models.title"), t("models.importSuccessAlert", { file: res.filename }));
      }
    } catch (err) {
      Alert.alert(t("models.title"), err instanceof Error ? err.message : "Import failed");
    }
  };

  const handleScanPreloaded = async () => {
    const count = await scanPreloadedModels();
    Alert.alert(t("models.title"), t("models.scanResultAlert", { count }));
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{t("models.title")}</Text>
      <Text style={styles.subtitle}>{t("models.subtitle")}</Text>

      {/* Device Capabilities Summary */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{t("models.deviceCardTitle")}</Text>
        <Text style={styles.mono}>
          {t("models.deviceSpecs", {
            ram: ramLabel,
            free: freeLabel,
            tier: recommendedTier.toUpperCase(),
          })}
        </Text>
        <Text style={styles.muted}>
          {t("models.activeConfig", {
            tier: settings.active_tier.toUpperCase(),
            mode: settings.memory_mode,
          })}
        </Text>
      </View>

      {/* Active Download Banner */}
      {isDownloading && (
        <View style={styles.progressCard}>
          <Text style={styles.sectionTitle}>
            {downloadProgress.phase === "verifying"
              ? t("models.verifyingLabel", { file: downloadProgress.currentFilename ?? "" })
              : downloadProgress.phase === "paused"
                ? t("models.pausedLabel")
                : t("models.downloadingLabel", {
                    file: downloadProgress.currentFilename ?? "",
                    done: formatBytesCompact(downloadProgress.overallBytesWritten),
                    total: formatBytesCompact(downloadProgress.overallBytesTotal),
                    pct,
                  })}
          </Text>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${pct}%` }]} />
          </View>
          <View style={styles.row}>
            {downloadProgress.phase === "paused" ? (
              <Pressable style={styles.primaryBtn} onPress={() => void resumeDownload()}>
                <Text style={styles.btnText}>{t("models.resumeBtn")}</Text>
              </Pressable>
            ) : downloadProgress.phase === "downloading" ? (
              <Pressable style={styles.secondaryBtn} onPress={() => void pauseDownload()}>
                <Text style={styles.secText}>{t("models.pauseBtn")}</Text>
              </Pressable>
            ) : null}
            <Pressable style={styles.dangerBtn} onPress={cancelDownload}>
              <Text style={styles.dangerText}>{t("models.cancelBtn")}</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* Tier Cards */}
      {TIER_ORDER.map((tierId) => {
        const tier = MODEL_TIERS[tierId];
        const artifacts = getArtifactsForTier(tierId);
        const allInstalled = artifacts.every((a) => installedIds.has(a.id));
        const isActive = settings.active_tier === tierId && allInstalled;

        return (
          <View key={tierId} style={[styles.card, isActive && styles.cardActive]}>
            <View style={styles.rowBetween}>
              <Text style={styles.sectionTitle}>{t(tier.titleKey)}</Text>
              <Text style={allInstalled ? styles.badgeOk : styles.badgeWarn}>
                {allInstalled ? t("models.installedBadge") : t("models.missingBadge")}
              </Text>
            </View>
            <Text style={styles.muted}>{t(tier.descKey)}</Text>

            <View style={{ gap: 3 }}>
              {artifacts.map((art) => (
                <Text key={art.id} style={styles.monoSmall}>
                  {`${installedIds.has(art.id) ? "✓" : "○"} ${art.label} (${formatBytesCompact(art.sizeBytes)} · ${art.license})`}
                </Text>
              ))}
            </View>

            <View style={styles.row}>
              {!allInstalled ? (
                <Pressable
                  style={[styles.primaryBtn, isDownloading && { opacity: 0.5 }]}
                  disabled={isDownloading}
                  onPress={() => void handleDownloadTier(tierId)}
                >
                  <Text style={styles.btnText}>
                    {t("models.downloadTierBtn", { size: formatBytesCompact(tier.totalBytes) })}
                  </Text>
                </Pressable>
              ) : (
                <>
                  {!isActive && (
                    <Pressable style={styles.primaryBtn} onPress={() => activateTier(tierId)}>
                      <Text style={styles.btnText}>{t("models.activateTierBtn")}</Text>
                    </Pressable>
                  )}
                  <Pressable
                    style={styles.dangerBtn}
                    onPress={() => void deleteModelTier(tierId)}
                  >
                    <Text style={styles.dangerText}>{t("models.deleteTierBtn")}</Text>
                  </Pressable>
                </>
              )}
            </View>
          </View>
        );
      })}

      {/* Memory Mode */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{t("models.memoryModeTitle")}</Text>
        <View style={{ gap: 8 }}>
          <Pressable
            style={[styles.choiceBtn, settings.memory_mode === "resident" && styles.choiceActive]}
            onPress={() => setMemoryMode("resident")}
          >
            <Text style={styles.secText}>{t("models.memoryResident")}</Text>
          </Pressable>
          <Pressable
            style={[styles.choiceBtn, settings.memory_mode === "sequential" && styles.choiceActive]}
            onPress={() => setMemoryMode("sequential")}
          >
            <Text style={styles.secText}>{t("models.memorySequential")}</Text>
          </Pressable>
        </View>
      </View>

      {/* Local Import / Emulator Fast Path */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{t("models.importTitle")}</Text>
        <Text style={styles.muted}>{t("models.importDesc")}</Text>
        <View style={styles.row}>
          <Pressable style={styles.secondaryBtn} onPress={() => void handleImportFile()}>
            <Text style={styles.secText}>{t("models.importFileBtn")}</Text>
          </Pressable>
          <Pressable style={styles.secondaryBtn} onPress={() => void handleScanPreloaded()}>
            <Text style={styles.secText}>{t("models.scanPreloadedBtn")}</Text>
          </Pressable>
        </View>
      </View>

      {/* OS Voice Pack Readiness */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.sectionTitle}>{t("models.voicesTitle")}</Text>
          <Pressable
            style={styles.secondaryBtn}
            disabled={checkingVoices}
            onPress={() => void checkVoices()}
          >
            <Text style={styles.secText}>{t("models.checkVoicesBtn")}</Text>
          </Pressable>
        </View>
        <Text style={styles.muted}>{t("models.voicesDesc")}</Text>
        <View style={{ gap: 6 }}>
          {voices.map((v) => (
            <View key={v.code} style={styles.rowBetween}>
              <Text style={v.available ? styles.monoSmall : styles.warnSmall}>
                {v.available
                  ? t("models.voiceOk", { code: v.bcp47, count: v.voiceCount })
                  : t("models.voiceMissing", { code: v.bcp47 })}
              </Text>
              <Pressable
                style={styles.testBtn}
                onPress={() =>
                  tts.speak(VOICE_SAMPLES[v.code] ?? "Hello", {
                    language: v.code,
                    rate: settings.tts_speed,
                    interrupt: true,
                  })
                }
              >
                <Text style={styles.secText}>{t("models.testVoiceBtn")}</Text>
              </Pressable>
            </View>
          ))}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#050814" },
  content: { padding: 16, gap: 14, paddingBottom: 36 },
  title: { color: "#FFFFFF", fontSize: 22, fontWeight: "800" },
  subtitle: { color: "#94A3B8", fontSize: 13, lineHeight: 18 },
  card: {
    backgroundColor: "#090F22",
    borderColor: "#1E293B",
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  cardActive: { borderColor: "#6366F1" },
  progressCard: {
    backgroundColor: "#1E1B4B",
    borderColor: "#6366F1",
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  progressTrack: {
    height: 8,
    backgroundColor: "#0F172A",
    borderRadius: 999,
    overflow: "hidden",
  },
  progressFill: { height: "100%", backgroundColor: "#818CF8" },
  sectionTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  muted: { color: "#94A3B8", fontSize: 12, lineHeight: 17 },
  mono: { color: "#A5B4FC", fontSize: 12, fontFamily: "monospace" },
  monoSmall: { color: "#CBD5E1", fontSize: 11, fontFamily: "monospace" },
  warnSmall: { color: "#FDE68A", fontSize: 11, fontFamily: "monospace" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  badgeOk: { color: "#34D399", fontSize: 11, fontWeight: "700" },
  badgeWarn: { color: "#FBBF24", fontSize: 11, fontWeight: "700" },
  primaryBtn: { backgroundColor: "#6366F1", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
  secondaryBtn: {
    backgroundColor: "#0F172A",
    borderColor: "#334155",
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  dangerBtn: { backgroundColor: "#2D0F16", paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10 },
  btnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  secText: { color: "#E2E8F0", fontSize: 12, fontWeight: "600" },
  dangerText: { color: "#FDA4AF", fontSize: 12, fontWeight: "700" },
  choiceBtn: {
    backgroundColor: "#050814",
    borderColor: "#334155",
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  choiceActive: { borderColor: "#818CF8", backgroundColor: "#312E81" },
  testBtn: {
    backgroundColor: "#0F172A",
    borderColor: "#334155",
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
});
