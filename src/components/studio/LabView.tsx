import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import type { SpeakOnMobileClient } from "@/api/client";
import { studioStyles as s } from "@/components/studio/studioStyles";
import { TonePinyinText } from "@/components/studio/TonePinyinText";
import type { MandarinOfflineStore } from "@/storage/mandarinStore";

export function LabView({
  store,
  api,
  isOnline,
  accessToken,
  isPt,
  nativeLang,
  initialText,
  onQueueChanged,
  onOpenCharWrite,
  onSpeakText,
  onPracticeTalk,
}: {
  store: MandarinOfflineStore;
  api: SpeakOnMobileClient;
  isOnline: boolean;
  accessToken: string | null;
  isPt: boolean;
  nativeLang: string;
  initialText?: string;
  onQueueChanged: () => void;
  onOpenCharWrite: (ch: string) => void;
  onSpeakText: (zh: string) => void;
  onPracticeTalk: (zh: string) => void;
}) {
  const { t } = useTranslation();
  const [dissectInput, setDissectInput] = useState(initialText?.trim() || "我把咖啡喝完了。");
  const [nuanceInput, setNuanceInput] = useState("认识, 知道");
  const [composeInput, setComposeInput] = useState("我昨天去超市买了一些水果。");

  const [dissectResult, setDissectResult] = useState<Record<string, unknown> | null>(null);
  const [nuanceResult, setNuanceResult] = useState<Record<string, unknown> | null>(null);
  const [composeResult, setComposeResult] = useState<Record<string, unknown> | null>(null);
  const [queuedMsg, setQueuedMsg] = useState("");
  const [busyKind, setBusyKind] = useState<"dissect" | "nuance" | "compose" | null>(null);

  useEffect(() => {
    if (initialText?.trim()) {
      setDissectInput(initialText.trim());
    }
  }, [initialText]);

  const offlineNuances = useMemo(() => store.getNuancePairs(), [store]);
  const queuedItems = store.listQueuedAiRequests();
  const cachedResults = store.listCachedAiResults().slice(0, 5);

  const runDissect = async () => {
    const clean = dissectInput.trim();
    if (!clean) return;
    setQueuedMsg("");
    if (!isOnline || !accessToken) {
      store.enqueueOfflineAiRequest({ kind: "dissect", text: clean, nativeLang, hskLevel: 2 });
      onQueueChanged();
      setQueuedMsg(t("studio.queuedOfflineMsg"));
      return;
    }
    setBusyKind("dissect");
    try {
      const res = await api.dissectSentence({ text: clean, nativeLang, hskLevel: 2 });
      store.saveCachedAiResult(`dissect:${clean}`, "dissect", res);
      setDissectResult(res as unknown as Record<string, unknown>);
    } catch {
      store.enqueueOfflineAiRequest({ kind: "dissect", text: clean, nativeLang, hskLevel: 2 });
      onQueueChanged();
      setQueuedMsg(t("studio.queuedOfflineMsg"));
    } finally {
      setBusyKind(null);
    }
  };

  const runNuance = async () => {
    const words = nuanceInput
      .split(/[,，、\s]+/)
      .map((w) => w.trim())
      .filter(Boolean);
    if (words.length < 2) return;
    setQueuedMsg("");
    if (!isOnline || !accessToken) {
      store.enqueueOfflineAiRequest({ kind: "nuance", words, nativeLang, hskLevel: 2 });
      onQueueChanged();
      setQueuedMsg(t("studio.queuedOfflineMsg"));
      return;
    }
    setBusyKind("nuance");
    try {
      const res = await api.compareNuance({ words, nativeLang });
      store.saveCachedAiResult(`nuance:${words.join(",")}`, "nuance", res);
      setNuanceResult(res as unknown as Record<string, unknown>);
    } catch {
      store.enqueueOfflineAiRequest({ kind: "nuance", words, nativeLang, hskLevel: 2 });
      onQueueChanged();
      setQueuedMsg(t("studio.queuedOfflineMsg"));
    } finally {
      setBusyKind(null);
    }
  };

  const runCompose = async () => {
    const clean = composeInput.trim();
    if (!clean) return;
    setQueuedMsg("");
    if (!isOnline || !accessToken) {
      store.enqueueOfflineAiRequest({ kind: "compose", text: clean, nativeLang, hskLevel: 2 });
      onQueueChanged();
      setQueuedMsg(t("studio.queuedOfflineMsg"));
      return;
    }
    setBusyKind("compose");
    try {
      const res = await api.coachComposition({ text: clean, nativeLang, hskLevel: 2 });
      store.saveCachedAiResult(`compose:${clean}`, "compose", res);
      setComposeResult(res as unknown as Record<string, unknown>);
    } catch {
      store.enqueueOfflineAiRequest({ kind: "compose", text: clean, nativeLang, hskLevel: 2 });
      onQueueChanged();
      setQueuedMsg(t("studio.queuedOfflineMsg"));
    } finally {
      setBusyKind(null);
    }
  };

  return (
    <View style={s.section}>
      {queuedMsg ? <Text style={s.warnText}>{queuedMsg}</Text> : null}
      {queuedItems.length > 0 ? (
        <View style={s.card}>
          <Text style={s.warnText}>{t("studio.queueStatus", { count: queuedItems.length })}</Text>
        </View>
      ) : null}

      <View style={s.card}>
        <Text style={s.cardTitle}>{t("studio.dissectTitle")}</Text>
        <TextInput
          style={s.input}
          value={dissectInput}
          onChangeText={setDissectInput}
          placeholder={t("studio.dissectPlaceholder")}
          placeholderTextColor="#64748B"
        />
        <View style={s.row}>
          <Pressable style={s.primaryBtn} disabled={busyKind === "dissect"} onPress={() => void runDissect()}>
            {busyKind === "dissect" ? (
              <ActivityIndicator color="#FFF" size="small" />
            ) : (
              <Text style={s.btnText}>{t("studio.dissectBtn")}</Text>
            )}
          </Pressable>
          <Pressable style={s.secondaryBtn} onPress={() => onSpeakText(dissectInput)}>
            <Text style={s.chipText}>{t("studio.listenBtn")}</Text>
          </Pressable>
          <Pressable style={s.secondaryBtn} onPress={() => onPracticeTalk(dissectInput)}>
            <Text style={s.chipText}>{t("studio.practiceInTalkBtn")}</Text>
          </Pressable>
        </View>
        {dissectResult && (
          <View style={{ backgroundColor: "#050814", padding: 10, borderRadius: 10, gap: 6 }}>
            <TonePinyinText pinyin={String(dissectResult.pinyin ?? "")} />
            <Text style={s.accentText}>{String(dissectResult.natural_translation ?? "")}</Text>
            <Text style={s.muted}>{String(dissectResult.syntax_summary ?? "")}</Text>
            <View style={s.row}>
              {((dissectResult.segments as Array<{ word: string; pinyin: string; role: string }>) ?? []).map((seg, i) => (
                <Pressable key={seg.word + i} style={s.chip} onPress={() => onOpenCharWrite(seg.word.slice(0, 1))}>
                  <Text style={s.chipText}>{`${seg.word} (${seg.role})`}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
      </View>

      <View style={s.card}>
        <Text style={s.cardTitle}>{t("studio.nuanceCompareTitle")}</Text>
        <TextInput
          style={s.input}
          value={nuanceInput}
          onChangeText={setNuanceInput}
          placeholder={t("studio.nuanceComparePlaceholder")}
          placeholderTextColor="#64748B"
        />
        <Pressable style={s.primaryBtn} disabled={busyKind === "nuance"} onPress={() => void runNuance()}>
          {busyKind === "nuance" ? (
            <ActivityIndicator color="#FFF" size="small" />
          ) : (
            <Text style={s.btnText}>{t("studio.compareBtn")}</Text>
          )}
        </Pressable>
        {nuanceResult && (
          <View style={{ backgroundColor: "#050814", padding: 10, borderRadius: 10, gap: 4 }}>
            <Text style={s.chipText}>{String(nuanceResult.summary ?? "")}</Text>
            <Text style={s.muted}>{String(nuanceResult.register_notes ?? "")}</Text>
          </View>
        )}
      </View>

      <View style={s.card}>
        <Text style={s.cardTitle}>{t("studio.composeTitle")}</Text>
        <TextInput
          style={s.input}
          value={composeInput}
          onChangeText={setComposeInput}
          placeholder={t("studio.composePlaceholder")}
          placeholderTextColor="#64748B"
          multiline
        />
        <Pressable style={s.primaryBtn} disabled={busyKind === "compose"} onPress={() => void runCompose()}>
          {busyKind === "compose" ? (
            <ActivityIndicator color="#FFF" size="small" />
          ) : (
            <Text style={s.btnText}>{t("studio.composeBtn")}</Text>
          )}
        </Pressable>
        {composeResult && (
          <View style={{ backgroundColor: "#050814", padding: 10, borderRadius: 10, gap: 4 }}>
            <Text style={s.accentText}>{`Score: ${String(composeResult.score ?? "-")}`}</Text>
            <Text style={s.hanziBody}>{String(composeResult.natural_native ?? composeResult.corrected ?? "")}</Text>
            <TonePinyinText pinyin={String(composeResult.natural_pinyin ?? composeResult.corrected_pinyin ?? "")} />
            <Text style={s.muted}>{String(composeResult.grammar_feedback ?? "")}</Text>
          </View>
        )}
      </View>

      <View style={s.card}>
        <Text style={s.cardTitle}>{t("studio.nuanceLibraryTitle")}</Text>
        {offlineNuances.map((pair) => (
          <Pressable
            key={pair.id}
            style={{ paddingVertical: 6, borderTopWidth: 1, borderTopColor: "#1E293B", gap: 3 }}
            onPress={() => setNuanceInput(pair.words.join(", "))}
          >
            <Text style={s.chipText}>{pair.words.join(" vs ")}</Text>
            <Text style={s.muted}>{isPt ? pair.summary_pt : pair.summary_en}</Text>
          </Pressable>
        ))}
      </View>

      {cachedResults.length > 0 && (
        <View style={s.card}>
          <Text style={s.cardTitle}>{t("studio.recentCachedTitle")}</Text>
          {cachedResults.map((entry) => {
            const summary = String(
              entry.result.natural_translation ??
                entry.result.summary ??
                entry.result.natural_native ??
                entry.result.corrected ??
                "",
            );
            return (
              <View key={entry.cache_key} style={{ paddingVertical: 6, borderTopWidth: 1, borderTopColor: "#1E293B", gap: 2 }}>
                <Text style={s.badgeText}>{`${entry.kind.toUpperCase()} · ${entry.cache_key}`}</Text>
                {summary ? <Text style={s.muted}>{summary}</Text> : null}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}
