import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Badge, Button, Card, SegmentedControl, SheetHeader } from "@/components/ui";
import { useApp } from "@/context/AppContext";
import type { VoiceReadinessEntry } from "@/engine/ttsService";
import {
  MODEL_TIERS,
  TIER_ORDER,
  formatBytesCompact,
  getArtifactsForTier,
  getTierInstallSummary,
} from "@/models/catalog";
import { getAvailableStorageBytes } from "@/models/modelManager";
import { VOICE_PACKS, VOICE_PACK_ORDER } from "@/models/voiceCatalog";
import { useTheme } from "@/theme/ThemeContext";
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY } from "@/theme/tokens";
import type { ModelTierId } from "@/types/domain";

const TIER_SHORT_KEYS: Record<ModelTierId, string> = {
  lite: "models.tierShortLite",
  balanced: "models.tierShortBalanced",
  pro: "models.tierShortPro",
};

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
  const { theme } = useTheme();
  const c = theme.colors;
  const {
    deviceRamBytes,
    recommendedTier,
    settings,
    installedModels,
    downloadProgress,
    downloadTier,
    reinstallTier,
    pauseDownload,
    resumeDownload,
    cancelDownload,
    importLocalModel,
    scanPreloadedModels,
    deleteModelTier,
    activateTier,
    setMemoryMode,
    neuralTtsSupported,
    installedVoicePacks,
    voiceDownloadProgress,
    downloadVoicePack,
    deleteVoicePack,
    cancelVoiceDownload,
    setVoicePreference,
    tts,
  } = useApp();

  const [voices, setVoices] = useState<VoiceReadinessEntry[]>([]);
  const [checkingVoices, setCheckingVoices] = useState(false);

  const checkVoices = async () => {
    setCheckingVoices(true);
    try {
      const list = await tts.checkVoiceReadiness();
      setVoices(list);
    } catch {
      setVoices([]);
    } finally {
      setCheckingVoices(false);
    }
  };

  useEffect(() => {
    void checkVoices();
  }, []);

  const installedIds = new Set(installedModels.map((m) => m.id));
  const ramLabel = deviceRamBytes ? formatBytesCompact(deviceRamBytes) : "—";
  const freeLabel = formatBytesCompact(getAvailableStorageBytes());
  const isDownloading =
    downloadProgress.phase === "downloading" ||
    downloadProgress.phase === "verifying" ||
    downloadProgress.phase === "paused";
  const pct =
    downloadProgress.overallBytesTotal > 0
      ? Math.min(
          100,
          Math.round(
            (downloadProgress.overallBytesWritten / downloadProgress.overallBytesTotal) * 100,
          ),
        )
      : 0;

  const handleDownloadTier = async (tier: ModelTierId) => {
    try {
      await downloadTier(tier);
    } catch (err) {
      Alert.alert(t("models.title"), err instanceof Error ? err.message : "Download error");
    }
  };

  const handleActivateTier = async (tier: ModelTierId) => {
    try {
      await activateTier(tier);
    } catch (err) {
      Alert.alert(t("models.title"), err instanceof Error ? err.message : "Failed to switch tier");
    }
  };

  const confirmDeleteTier = (tier: ModelTierId) => {
    const label = t(TIER_SHORT_KEYS[tier]);
    Alert.alert(
      t("models.confirmDeleteTitle", { tier: label }),
      t("models.confirmDeleteBody", { tier: label }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("models.deleteTierBtn"),
          style: "destructive",
          onPress: () => void deleteModelTier(tier),
        },
      ],
    );
  };

  const confirmReinstallTier = (tier: ModelTierId) => {
    const label = t(TIER_SHORT_KEYS[tier]);
    Alert.alert(
      t("models.confirmReinstallTitle", { tier: label }),
      t("models.confirmReinstallBody", { tier: label }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("models.reinstallTierBtn"),
          onPress: () => {
            void reinstallTier(tier).catch((err) => {
              Alert.alert(
                t("models.title"),
                err instanceof Error ? err.message : "Reinstall failed",
              );
            });
          },
        },
      ],
    );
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

  const handleDownloadVoicePack = async (packId: string) => {
    try {
      await downloadVoicePack(packId);
    } catch (err) {
      Alert.alert(t("models.title"), err instanceof Error ? err.message : "Voice download error");
    }
  };

  const installedVoiceSet = new Set(installedVoicePacks.map((p) => p.id));
  const isDownloadingVoice =
    voiceDownloadProgress.phase === "downloading" ||
    voiceDownloadProgress.phase === "verifying" ||
    voiceDownloadProgress.phase === "extracting";
  const voicePct =
    voiceDownloadProgress.phase === "extracting"
      ? voiceDownloadProgress.extractPercent
      : voiceDownloadProgress.bytesTotal > 0
        ? Math.min(
            100,
            Math.round((voiceDownloadProgress.bytesWritten / voiceDownloadProgress.bytesTotal) * 100),
          )
        : 0;

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: c.bgSurfaceElevated }]}
      contentContainerStyle={styles.content}
    >
      <SheetHeader title={t("models.title")} subtitle={t("models.subtitle")} />

      {/* Device Capabilities Summary */}
      <Card>
        <Text style={[TYPOGRAPHY.section, { color: c.textPrimary }]}>
          {t("models.deviceCardTitle")}
        </Text>
        <View style={styles.budgetGrid}>
          <View style={[styles.budgetTile, { backgroundColor: c.bgSurfaceSubtle, borderColor: c.borderSubtle }]}>
            <Text style={[TYPOGRAPHY.micro, { color: c.textMuted }]}>RAM</Text>
            <Text style={[TYPOGRAPHY.bodyMedium, TABULAR_NUMS, { color: c.textPrimary }]}>
              {ramLabel}
            </Text>
          </View>
          <View style={[styles.budgetTile, { backgroundColor: c.bgSurfaceSubtle, borderColor: c.borderSubtle }]}>
            <Text style={[TYPOGRAPHY.micro, { color: c.textMuted }]}>FREE</Text>
            <Text style={[TYPOGRAPHY.bodyMedium, TABULAR_NUMS, { color: c.textPrimary }]}>
              {freeLabel}
            </Text>
          </View>
          <View style={[styles.budgetTile, { backgroundColor: c.accentSoft, borderColor: c.accentBorder }]}>
            <Text style={[TYPOGRAPHY.micro, { color: c.accentText }]}>REC</Text>
            <Text style={[TYPOGRAPHY.bodyMedium, { color: c.accentText }]}>
              {recommendedTier.toUpperCase()}
            </Text>
          </View>
        </View>

        <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary }]}>
          {t("models.activeConfig", {
            tier: settings.active_tier.toUpperCase(),
            mode: settings.memory_mode,
          })}
        </Text>

        <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary, fontWeight: "700" }]}>
          {t("models.tierSelectorLabel")}
        </Text>
        <SegmentedControl
          value={settings.active_tier}
          onChange={(tierId) => {
            if (isDownloading) return;
            const summary = getTierInstallSummary(tierId, installedModels, settings);
            const isComplete = summary.status === "active" || summary.status === "installed";
            if (isComplete) {
              void handleActivateTier(tierId);
            } else {
              void handleDownloadTier(tierId);
            }
          }}
          options={TIER_ORDER.map((tierId) => {
            const summary = getTierInstallSummary(tierId, installedModels, settings);
            const isComplete = summary.status === "active" || summary.status === "installed";
            return {
              value: tierId,
              label: `${isComplete ? "✓ " : ""}${t(TIER_SHORT_KEYS[tierId])}`,
            };
          })}
        />
      </Card>

      {/* Active Download Banner */}
      {isDownloading ? (
        <Card variant="accent">
          <View style={styles.rowBetween}>
            <Text style={[TYPOGRAPHY.bodyMedium, TABULAR_NUMS, { color: c.accentText, flex: 1 }]}>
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
            <Badge tone="accent" label={`${pct}%`} />
          </View>
          <View style={[styles.progressTrack, { backgroundColor: c.bgSurface }]}>
            <View
              style={[
                styles.progressFill,
                { width: `${pct}%`, backgroundColor: c.accentPrimary },
              ]}
            />
          </View>
          <View style={styles.row}>
            {downloadProgress.phase === "paused" ? (
              <Button
                size="sm"
                icon="play"
                label={t("models.resumeBtn")}
                onPress={() => void resumeDownload()}
              />
            ) : downloadProgress.phase === "downloading" ? (
              <Button
                size="sm"
                variant="secondary"
                icon="pause"
                label={t("models.pauseBtn")}
                onPress={() => void pauseDownload()}
              />
            ) : null}
            <Button
              size="sm"
              variant="danger"
              icon="close"
              label={t("models.cancelBtn")}
              onPress={cancelDownload}
            />
          </View>
        </Card>
      ) : null}

      {/* Tier Cards */}
      {TIER_ORDER.map((tierId) => {
        const tier = MODEL_TIERS[tierId];
        const artifacts = getArtifactsForTier(tierId);
        const summary = getTierInstallSummary(tierId, installedModels, settings);
        const badgeTone =
          summary.status === "active"
            ? "accent"
            : summary.status === "installed"
              ? "success"
              : summary.status === "partial"
                ? "warning"
                : "neutral";
        const badgeLabel =
          summary.status === "active"
            ? t("models.activeBadge")
            : summary.status === "installed"
              ? t("models.installedBadge")
              : summary.status === "partial"
                ? t("models.partialBadge", {
                    installed: summary.installedCount,
                    total: summary.totalCount,
                  })
                : t("models.missingBadge");

        return (
          <Card
            key={tierId}
            style={summary.isActive ? { borderColor: c.accentBorder, borderWidth: 1.5 } : undefined}
          >
            <View style={styles.rowBetween}>
              <Text style={[TYPOGRAPHY.section, { color: c.textPrimary, flex: 1 }]}>
                {t(tier.titleKey)}
              </Text>
              <Badge dot tone={badgeTone} label={badgeLabel} />
            </View>
            <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary }]}>{t(tier.descKey)}</Text>

            <View style={[styles.artifactBox, { backgroundColor: c.bgSurfaceSubtle, borderColor: c.borderSubtle }]}>
              {artifacts.map((art) => {
                const isPresent = installedIds.has(art.id);
                return (
                  <View key={art.id} style={styles.artifactRow}>
                    <Ionicons
                      name={isPresent ? "checkmark-circle" : "ellipse-outline"}
                      size={15}
                      color={isPresent ? c.success : c.textMuted}
                    />
                    <Text
                      style={[
                        TYPOGRAPHY.mono,
                        { color: isPresent ? c.textPrimary : c.textSecondary, flex: 1, fontSize: 11 },
                      ]}
                      numberOfLines={1}
                    >
                      {`${art.label} (${formatBytesCompact(art.sizeBytes)} · ${art.license})`}
                    </Text>
                  </View>
                );
              })}
            </View>

            <View style={styles.row}>
              {summary.status === "missing" ? (
                <Button
                  size="sm"
                  icon="cloud-download-outline"
                  disabled={isDownloading}
                  label={t("models.downloadTierBtn", {
                    size: formatBytesCompact(tier.totalBytes),
                  })}
                  onPress={() => void handleDownloadTier(tierId)}
                />
              ) : summary.status === "partial" ? (
                <>
                  <Button
                    size="sm"
                    icon="cloud-download-outline"
                    disabled={isDownloading}
                    label={t("models.completePartialBtn", {
                      size: formatBytesCompact(summary.missingBytes),
                    })}
                    onPress={() => void handleDownloadTier(tierId)}
                  />
                  <Button
                    size="sm"
                    variant="danger"
                    icon="trash-outline"
                    disabled={isDownloading}
                    label={t("models.removePartialBtn")}
                    onPress={() => confirmDeleteTier(tierId)}
                  />
                </>
              ) : (
                <>
                  {!summary.isActive ? (
                    <Button
                      size="sm"
                      icon="checkmark-outline"
                      disabled={isDownloading}
                      label={t("models.activateTierBtn")}
                      onPress={() => void handleActivateTier(tierId)}
                    />
                  ) : null}
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="refresh-outline"
                    disabled={isDownloading}
                    label={t("models.reinstallTierBtn")}
                    onPress={() => confirmReinstallTier(tierId)}
                  />
                  <Button
                    size="sm"
                    variant="danger"
                    icon="trash-outline"
                    disabled={isDownloading}
                    label={t("models.deleteTierBtn")}
                    onPress={() => confirmDeleteTier(tierId)}
                  />
                </>
              )}
            </View>
          </Card>
        );
      })}

      {/* Memory Mode */}
      <Card>
        <Text style={[TYPOGRAPHY.section, { color: c.textPrimary }]}>
          {t("models.memoryModeTitle")}
        </Text>
        <View style={{ gap: SPACING.sm }}>
          {(["resident", "sequential"] as const).map((mode) => {
            const active = settings.memory_mode === mode;
            return (
              <Pressable
                key={mode}
                onPress={() => setMemoryMode(mode)}
                style={[
                  styles.radioRow,
                  active
                    ? { backgroundColor: c.accentSoft, borderColor: c.accentBorder }
                    : { backgroundColor: c.bgSurfaceSubtle, borderColor: c.borderStrong },
                ]}
              >
                <Ionicons
                  name={active ? "radio-button-on" : "radio-button-off"}
                  size={18}
                  color={active ? c.accentText : c.textMuted}
                />
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    { color: active ? c.accentText : c.textPrimary, fontWeight: "600", flex: 1 },
                  ]}
                >
                  {mode === "resident" ? t("models.memoryResident") : t("models.memorySequential")}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      {/* Local Import / Emulator Fast Path */}
      <Card>
        <Text style={[TYPOGRAPHY.section, { color: c.textPrimary }]}>
          {t("models.importTitle")}
        </Text>
        <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary }]}>
          {t("models.importDesc")}
        </Text>
        <View style={styles.row}>
          <Button
            size="sm"
            variant="secondary"
            icon="folder-open-outline"
            label={t("models.importFileBtn")}
            onPress={() => void handleImportFile()}
          />
          <Button
            size="sm"
            variant="secondary"
            icon="scan-outline"
            label={t("models.scanPreloadedBtn")}
            onPress={() => void handleScanPreloaded()}
          />
        </View>
      </Card>

      {/* Natural Offline Voices (Sherpa-ONNX Neural Packs + Ranked OS Fallback) */}
      <Card>
        <View style={styles.rowBetween}>
          <Text style={[TYPOGRAPHY.section, { color: c.textPrimary, flex: 1 }]}>
            {t("models.neuralVoicesTitle")}
          </Text>
          <Badge
            tone={installedVoiceSet.size > 0 ? "success" : "neutral"}
            label={`${installedVoiceSet.size}/${VOICE_PACK_ORDER.length}`}
          />
        </View>
        <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary }]}>
          {t("models.neuralVoicesDesc")}
        </Text>

        {!neuralTtsSupported ? (
          <View
            style={[
              styles.artifactBox,
              { backgroundColor: c.warmSoft, borderColor: c.warmBorder },
            ]}
          >
            <Text style={[TYPOGRAPHY.caption, { color: c.warmText }]}>
              {t("models.neuralNeedsBuildNote")}
            </Text>
          </View>
        ) : null}

        {isDownloadingVoice ? (
          <View
            style={[
              styles.artifactBox,
              { backgroundColor: c.accentSoft, borderColor: c.accentBorder },
            ]}
          >
            <View style={styles.rowBetween}>
              <Text style={[TYPOGRAPHY.caption, { color: c.accentText, fontWeight: "700", flex: 1 }]}>
                {voiceDownloadProgress.phase === "extracting"
                  ? t("models.voiceExtractingLabel", { pct: voicePct })
                  : voiceDownloadProgress.phase === "verifying"
                    ? t("models.verifyingLabel", { file: voiceDownloadProgress.activePackId ?? "" })
                    : t("models.voiceDownloadingLabel", { pct: voicePct })}
              </Text>
              <Button
                size="sm"
                variant="danger"
                label={t("models.cancelBtn")}
                onPress={cancelVoiceDownload}
              />
            </View>
            <View style={[styles.progressTrack, { backgroundColor: c.bgSurface }]}>
              <View
                style={[styles.progressFill, { width: `${voicePct}%`, backgroundColor: c.accentPrimary }]}
              />
            </View>
          </View>
        ) : null}

        <View style={{ gap: SPACING.sm }}>
          {VOICE_PACK_ORDER.map((packId) => {
            const pack = VOICE_PACKS[packId];
            const isInstalled = installedVoiceSet.has(packId);
            return (
              <View
                key={packId}
                style={[
                  styles.artifactBox,
                  {
                    backgroundColor: c.bgSurfaceSubtle,
                    borderColor: isInstalled ? c.successBorder : c.borderSubtle,
                  },
                ]}
              >
                <View style={styles.rowBetween}>
                  <Text style={[TYPOGRAPHY.bodyMedium, { color: c.textPrimary, flex: 1 }]}>
                    {pack.label}
                  </Text>
                  <Badge
                    tone={isInstalled ? "success" : "neutral"}
                    label={
                      isInstalled
                        ? t("models.badgeInstalled")
                        : formatBytesCompact(pack.sizeBytes)
                    }
                  />
                </View>
                <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary }]}>
                  {pack.description}
                </Text>

                {isInstalled ? (
                  <View style={styles.row}>
                    {pack.speakers.map((sp) => {
                      const activePref = settings.voice_preferences?.[sp.language];
                      const active = activePref?.voiceId === sp.voiceId;
                      return (
                        <Button
                          key={sp.voiceId}
                          size="sm"
                          variant={active ? "primary" : "soft"}
                          icon="play-circle-outline"
                          label={sp.name}
                          onPress={() => {
                            const pref = {
                              engine: "neural" as const,
                              packId: pack.id,
                              voiceId: sp.voiceId,
                              speakerId: sp.sid,
                              label: sp.name,
                            };
                            setVoicePreference(sp.language, pref);
                            tts.speak(VOICE_SAMPLES[sp.language] ?? "Hello", {
                              language: sp.language,
                              rate: settings.tts_speed,
                              interrupt: true,
                              voiceOverride: pref,
                            });
                          }}
                        />
                      );
                    })}
                    <Button
                      size="sm"
                      variant="danger"
                      icon="trash-outline"
                      label={t("models.deleteTierBtn")}
                      disabled={isDownloadingVoice}
                      onPress={() => void deleteVoicePack(pack.id)}
                    />
                  </View>
                ) : (
                  <View style={styles.row}>
                    <Button
                      size="sm"
                      icon="cloud-download-outline"
                      disabled={isDownloadingVoice || isDownloading || !neuralTtsSupported}
                      label={t("models.downloadVoiceBtn", {
                        size: formatBytesCompact(pack.sizeBytes),
                      })}
                      onPress={() => void handleDownloadVoicePack(pack.id)}
                    />
                    <Badge tone="accent" label={pack.license} />
                  </View>
                )}
              </View>
            );
          })}
        </View>
      </Card>

      {/* OS Voice Pack Readiness (0-MB Fallback) */}
      <Card>
        <View style={styles.rowBetween}>
          <Text style={[TYPOGRAPHY.section, { color: c.textPrimary, flex: 1 }]}>
            {t("models.voicesTitle")}
          </Text>
          <Button
            size="sm"
            variant="secondary"
            icon="refresh-outline"
            loading={checkingVoices}
            label={t("models.checkVoicesBtn")}
            onPress={() => void checkVoices()}
          />
        </View>
        <Text style={[TYPOGRAPHY.caption, { color: c.textSecondary }]}>
          {t("models.voicesDesc")}
        </Text>
        <View style={{ gap: SPACING.sm }}>
          {voices.map((v) => (
            <View
              key={v.code}
              style={[
                styles.voiceRow,
                { backgroundColor: c.bgSurfaceSubtle, borderColor: c.borderSubtle },
              ]}
            >
              <View
                style={[
                  styles.voiceDot,
                  { backgroundColor: v.available ? c.success : c.warmAccent },
                ]}
              />
              <Text
                style={[
                  TYPOGRAPHY.mono,
                  {
                    color: v.available ? c.textPrimary : c.warmText,
                    flex: 1,
                    fontSize: 11,
                  },
                ]}
              >
                {v.available
                  ? v.enhancedCount > 0
                    ? t("models.voiceOkEnhanced", {
                        code: v.bcp47,
                        count: v.voiceCount,
                        enhanced: v.enhancedCount,
                      })
                    : t("models.voiceOk", { code: v.bcp47, count: v.voiceCount })
                  : t("models.voiceMissing", { code: v.bcp47 })}
              </Text>
              <Button
                size="sm"
                variant="soft"
                icon="play-circle-outline"
                label={t("models.testVoiceBtn")}
                onPress={() =>
                  tts.speak(VOICE_SAMPLES[v.code] ?? "Hello", {
                    language: v.code,
                    rate: settings.tts_speed,
                    interrupt: true,
                    voiceOverride: v.selectedVoiceId
                      ? { engine: "os", voiceId: v.selectedVoiceId }
                      : undefined,
                  })
                }
              />
            </View>
          ))}
        </View>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    paddingHorizontal: SPACING.lg,
    paddingTop: Platform.OS === "ios" ? 18 : 16,
    gap: SPACING.md + 2,
    paddingBottom: SPACING.xxxl + 8,
  },
  budgetGrid: {
    flexDirection: "row",
    gap: SPACING.sm,
  },
  budgetTile: {
    flex: 1,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingVertical: SPACING.sm + 2,
    paddingHorizontal: SPACING.md,
    gap: 2,
  },
  progressTrack: {
    height: 8,
    borderRadius: RADII.full,
    overflow: "hidden",
  },
  progressFill: { height: "100%", borderRadius: RADII.full },
  row: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm, alignItems: "center" },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SPACING.sm,
  },
  artifactBox: {
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
    gap: 5,
  },
  artifactRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
  },
  radioRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  voiceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  voiceDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
