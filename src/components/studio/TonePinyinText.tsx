import { Text, type TextStyle } from "react-native";
import { parsePinyinSyllables } from "@/lib/pinyin";
import { useTheme } from "@/theme/ThemeContext";

export function TonePinyinText({
  pinyin,
  style,
}: {
  pinyin: string;
  style?: TextStyle;
}) {
  const { theme } = useTheme();
  const tokens = parsePinyinSyllables(pinyin);
  if (!tokens.length) return null;
  return (
    <Text style={[{ fontSize: 14, lineHeight: 20, fontWeight: "600" }, style]}>
      {tokens.map((tok, i) => (
        <Text key={`${tok.text}-${i}`} style={{ color: theme.colors.tones[tok.tone] }}>
          {tok.text}
        </Text>
      ))}
    </Text>
  );
}
