import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useApp } from "@/context/AppContext";
import { DEFAULT_LOOPBACK_SERVER_URL, parsePairingUri } from "@/lib/serverUrl";

export default function PairDesktopScreen() {
  const { t } = useTranslation();
  const {
    serverUrl,
    isOnline,
    latencyMs,
    readyDiag,
    deviceHeader,
    checkDesktopHealth,
    configureUsbLoopback,
    claimLanPairing,
  } = useApp();

  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const [urlInput, setUrlInput] = useState(serverUrl);
  const [codeInput, setCodeInput] = useState("");
  const [deviceName, setDeviceName] = useState("SpeakOn Mobile");
  const [busy, setBusy] = useState(false);

  const handleUsbConnect = async () => {
    setBusy(true);
    try {
      setUrlInput(DEFAULT_LOOPBACK_SERVER_URL);
      const ok = await configureUsbLoopback(DEFAULT_LOOPBACK_SERVER_URL);
      await Haptics.notificationAsync(
        ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning,
      );
      if (!ok) {
        Alert.alert(t("pair.title"), t("pair.healthDown"));
      }
    } catch (err) {
      Alert.alert(t("pair.title"), err instanceof Error ? err.message : t("pair.healthDown"));
    } finally {
      setBusy(false);
    }
  };

  const handleTestHealth = async () => {
    setBusy(true);
    try {
      const ok = await checkDesktopHealth(urlInput);
      if (!ok) {
        Alert.alert(t("pair.title"), t("pair.healthDown"));
      }
    } catch (err) {
      Alert.alert(t("pair.title"), err instanceof Error ? err.message : t("pair.healthDown"));
    } finally {
      setBusy(false);
    }
  };

  const handleClaim = async (targetUrl = urlInput, targetCode = codeInput) => {
    setBusy(true);
    try {
      await claimLanPairing({
        serverUrl: targetUrl,
        code: targetCode,
        deviceName,
      });
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.replace("/login");
    } catch (err) {
      Alert.alert(t("pair.title"), err instanceof Error ? err.message : "Pairing failed");
    } finally {
      setBusy(false);
    }
  };

  const handleStartQrScan = async () => {
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        Alert.alert(t("pair.title"), t("pair.cameraPermissionHint"));
        return;
      }
    }
    setScanning(true);
  };

  const gpuName = String((readyDiag?.gpu as { name?: string } | undefined)?.name ?? "GPU");

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{t("pair.title")}</Text>
      <Text style={styles.subtitle}>{t("pair.subtitle")}</Text>

      <View
        style={[
          styles.statusBanner,
          isOnline ? styles.statusBannerOk : styles.statusBannerWarn,
        ]}
      >
        <Text style={styles.statusText}>
          {isOnline
            ? t("pair.healthOk", { ms: latencyMs ?? 1, gpu: gpuName })
            : t("pair.healthDown")}
        </Text>
        <Text style={styles.monoSmall}>
          {deviceHeader ? t("pair.pairedBadge") : `${serverUrl} · ${t("pair.usbOnlyNote")}`}
        </Text>
      </View>

      {/* QR Scanner */}
      {scanning ? (
        <View style={styles.scannerBox}>
          <CameraView
            style={styles.camera}
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={({ data }) => {
              const parsed = parsePairingUri(data);
              if (!parsed) return;
              setScanning(false);
              setUrlInput(parsed.serverUrl);
              setCodeInput(parsed.code);
              void handleClaim(parsed.serverUrl, parsed.code);
            }}
          />
          <Pressable style={styles.secondaryBtn} onPress={() => setScanning(false)}>
            <Text style={styles.secondaryBtnText}>{t("pair.stopScanBtn")}</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable style={styles.primaryBtn} onPress={() => void handleStartQrScan()}>
          <Text style={styles.primaryBtnText}>{t("pair.scanQrBtn")}</Text>
        </Pressable>
      )}

      {/* USB adb reverse shortcut */}
      <View style={styles.card}>
        <Pressable
          style={styles.usbBtn}
          disabled={busy}
          onPress={() => void handleUsbConnect()}
        >
          <Text style={styles.primaryBtnText}>{t("pair.usbBtn")}</Text>
        </Pressable>
        <Text style={styles.hint}>{t("pair.usbHint")}</Text>
      </View>

      {/* Manual URL & Pairing Code */}
      <View style={styles.card}>
        <Text style={styles.label}>{t("pair.serverUrlLabel")}</Text>
        <TextInput
          style={styles.input}
          value={urlInput}
          onChangeText={setUrlInput}
          autoCapitalize="none"
          keyboardType="url"
          placeholder={DEFAULT_LOOPBACK_SERVER_URL}
          placeholderTextColor="#64748B"
        />

        <Text style={styles.label}>{t("pair.codeLabel")}</Text>
        <TextInput
          style={styles.input}
          value={codeInput}
          onChangeText={setCodeInput}
          autoCapitalize="none"
          placeholder="pair-code"
          placeholderTextColor="#64748B"
        />

        <Text style={styles.label}>{t("pair.deviceNameLabel")}</Text>
        <TextInput
          style={styles.input}
          value={deviceName}
          onChangeText={setDeviceName}
          placeholderTextColor="#64748B"
        />

        <View style={styles.row}>
          <Pressable
            style={[styles.secondaryBtn, styles.flex1]}
            disabled={busy}
            onPress={() => void handleTestHealth()}
          >
            <Text style={styles.secondaryBtnText}>{t("pair.testHealthBtn")}</Text>
          </Pressable>
          <Pressable
            style={[styles.primaryBtn, styles.flex1]}
            disabled={busy || codeInput.trim().length < 6}
            onPress={() => void handleClaim()}
          >
            <Text style={styles.primaryBtnText}>{t("pair.pairClaimBtn")}</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#050814" },
  content: { padding: 16, gap: 16 },
  title: { color: "#FFFFFF", fontSize: 22, fontWeight: "800" },
  subtitle: { color: "#CBD5E1", fontSize: 13, lineHeight: 19 },
  statusBanner: { padding: 14, borderRadius: 14, borderWidth: 1, gap: 4 },
  statusBannerOk: { backgroundColor: "#062B22", borderColor: "#10B981" },
  statusBannerWarn: { backgroundColor: "#2B1B07", borderColor: "#F59E0B" },
  statusText: { color: "#F8FAFC", fontSize: 13, fontWeight: "700" },
  monoSmall: { color: "#94A3B8", fontSize: 11 },
  scannerBox: { borderRadius: 16, overflow: "hidden", gap: 10 },
  camera: { height: 260, width: "100%" },
  card: {
    backgroundColor: "#090F22",
    borderColor: "#1E293B",
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  label: { color: "#CBD5E1", fontSize: 12, fontWeight: "600" },
  input: {
    backgroundColor: "#050814",
    borderColor: "#334155",
    borderWidth: 1,
    borderRadius: 10,
    color: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  hint: { color: "#94A3B8", fontSize: 12, lineHeight: 17 },
  row: { flexDirection: "row", gap: 10, marginTop: 4 },
  flex1: { flex: 1 },
  primaryBtn: {
    backgroundColor: "#6366F1",
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: "center",
  },
  usbBtn: {
    backgroundColor: "#0EA5E9",
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: "center",
  },
  primaryBtnText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13, textAlign: "center" },
  secondaryBtn: {
    backgroundColor: "#0F172A",
    borderColor: "#334155",
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: "center",
  },
  secondaryBtnText: { color: "#E2E8F0", fontWeight: "600", fontSize: 13, textAlign: "center" },
});
