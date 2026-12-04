import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { TurnResponse } from "@/api/client";
import { useApp } from "@/context/AppContext";

export default function HistoryScreen() {
  const { t } = useTranslation();
  const { cachedSessions, isOnline, api, cache, syncAll, syncSessionTurns } = useApp();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [cachedTurns, setCachedTurns] = useState<TurnResponse[]>([]);
  const [syncing, setSyncing] = useState(false);

  const handleInspect = async (sessionId: string) => {
    setSelectedId(sessionId);
    setCachedTurns(cache.listTurns(sessionId));
    if (isOnline) {
      await syncSessionTurns(sessionId);
      setCachedTurns(cache.listTurns(sessionId));
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      await syncAll();
    } finally {
      setSyncing(false);
    }
  };

  const handleDelete = async (sessionId: string) => {
    if (!isOnline) return;
    const { response } = await api.raw.DELETE("/api/sessions/{session_id}", {
      params: { path: { session_id: sessionId } },
    });
    if (!response.ok) {
      Alert.alert(t("history.title"), "Failed to delete session");
      return;
    }
    cache.deleteSession(sessionId);
    if (selectedId === sessionId) {
      setSelectedId(null);
      setCachedTurns([]);
    }
    await syncAll();
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t("history.title")}</Text>
          <Text style={styles.subtitle}>{t("history.subtitle")}</Text>
        </View>
        <Pressable
          style={styles.syncBtn}
          disabled={!isOnline || syncing}
          onPress={() => void handleSync()}
        >
          <Text style={styles.btnText}>{t("history.syncBtn")}</Text>
        </Pressable>
      </View>

      {cachedSessions.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.muted}>{t("history.empty")}</Text>
        </View>
      ) : (
        cachedSessions.map((sess) => {
          const isOpen = selectedId === sess.id;
          return (
            <View key={sess.id} style={styles.card}>
              <Text style={styles.sessTitle}>{sess.title}</Text>
              <Text style={styles.meta}>
                {`${sess.target_language.toUpperCase()} · ${sess.cefr_level} · ${sess.topic}`}
              </Text>

              <View style={styles.btnRow}>
                <Pressable style={styles.secBtn} onPress={() => void handleInspect(sess.id)}>
                  <Text style={styles.secText}>{t("history.inspectBtn")}</Text>
                </Pressable>
                <Pressable
                  style={styles.primBtn}
                  onPress={() =>
                    router.push({ pathname: "/(tabs)", params: { session: sess.id } })
                  }
                >
                  <Text style={styles.btnText}>{t("history.resumeBtn")}</Text>
                </Pressable>
                {isOnline && (
                  <Pressable style={styles.delBtn} onPress={() => void handleDelete(sess.id)}>
                    <Text style={styles.delText}>{t("common.delete")}</Text>
                  </Pressable>
                )}
              </View>

              {isOpen && (
                <View style={styles.turnList}>
                  <Text style={styles.meta}>
                    {t("history.turnsCount", { count: cachedTurns.length })}
                  </Text>
                  {cachedTurns.map((turn) => (
                    <View key={turn.id} style={styles.turnBox}>
                      <Text style={styles.userLine}>{turn.user_text}</Text>
                      <Text style={styles.tutorLine}>{turn.assistant_reply}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#050814" },
  content: { padding: 16, gap: 14 },
  headerRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  title: { color: "#FFFFFF", fontSize: 22, fontWeight: "800" },
  subtitle: { color: "#94A3B8", fontSize: 12, marginTop: 4 },
  syncBtn: { backgroundColor: "#6366F1", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  card: {
    backgroundColor: "#090F22",
    borderColor: "#1E293B",
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 8,
  },
  sessTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  meta: { color: "#94A3B8", fontSize: 12 },
  muted: { color: "#94A3B8", fontSize: 13 },
  btnRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  primBtn: { backgroundColor: "#6366F1", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  btnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  secBtn: { backgroundColor: "#0F172A", borderColor: "#334155", borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  secText: { color: "#E2E8F0", fontSize: 12, fontWeight: "600" },
  delBtn: { backgroundColor: "#2D0F16", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  delText: { color: "#FDA4AF", fontSize: 12, fontWeight: "600" },
  turnList: { borderTopWidth: 1, borderTopColor: "#1E293B", paddingTop: 10, gap: 8 },
  turnBox: { backgroundColor: "#050814", borderRadius: 10, padding: 10, gap: 4 },
  userLine: { color: "#A5B4FC", fontSize: 12, fontWeight: "600" },
  tutorLine: { color: "#F1F5F9", fontSize: 13 },
});
