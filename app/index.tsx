import { StyleSheet, Text, View } from "react-native";
import { DEFAULT_LOOPBACK_SERVER_URL } from "../src/lib/serverUrl";

export default function HomeScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>SpeakOn</Text>
      <Text style={styles.subtitle}>
        Local-first Voice AI Language Tutor &amp; Mandarin Studio
      </Text>
      <Text style={styles.meta}>Default USB / Loopback: {DEFAULT_LOOPBACK_SERVER_URL}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: "#ffffff",
  },
  title: {
    fontSize: 28,
    fontWeight: "700",
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    textAlign: "center",
    color: "#444444",
    marginBottom: 12,
  },
  meta: {
    fontSize: 13,
    color: "#666666",
  },
});
