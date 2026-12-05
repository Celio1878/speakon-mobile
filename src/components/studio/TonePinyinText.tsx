import { Text, type TextStyle } from "react-native";
import { TONE_HEX_COLORS, parsePinyinSyllables } from "@/lib/pinyin";

export function TonePinyinText({
  pinyin,
  style,
}: {
  pinyin: string;
  style?: TextStyle;
}) {
  const tokens = parsePinyinSyllables(pinyin);
  if (!tokens.length) return null;
  return (
    <Text style={[{ fontSize: 13, lineHeight: 19 }, style]}>
      {tokens.map((tok, i) => (
        <Text key={`${tok.text}-${i}`} style={{ color: TONE_HEX_COLORS[tok.tone] }}>
          {tok.text}
        </Text>
      ))}
    </Text>
  );
}
