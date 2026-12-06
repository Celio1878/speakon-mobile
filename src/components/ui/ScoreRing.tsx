import { Canvas, Path, Skia } from "@shopify/react-native-skia";
import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTheme } from "@/theme/ThemeContext";
import { TABULAR_NUMS } from "@/theme/tokens";

interface ScoreRingProps {
  score: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
}

function buildCirclePath(cx: number, cy: number, r: number, startAngle: number, sweepAngle: number) {
  const builder = Skia.PathBuilder.Make();
  if (sweepAngle <= 0.001) return builder.detach();
  const steps = Math.max(8, Math.round((sweepAngle / (Math.PI * 2)) * 64));
  for (let i = 0; i <= steps; i += 1) {
    const angle = startAngle + (sweepAngle * i) / steps;
    const x = cx + r * Math.cos(angle);
    const y = cy + r * Math.sin(angle);
    if (i === 0) {
      builder.moveTo(x, y);
    } else {
      builder.lineTo(x, y);
    }
  }
  return builder.detach();
}

export function ScoreRing({ score, size = 76, strokeWidth = 7, label }: ScoreRingProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const clamped = Math.max(0, Math.min(100, Number.isFinite(score) ? score : 0));
  const rounded = Math.round(clamped);

  const ringColor =
    rounded >= 85 ? c.success : rounded >= 65 ? c.warmAccent : rounded > 0 ? c.danger : c.textMuted;

  const { trackPath, progressPath } = useMemo(() => {
    const half = size / 2;
    const r = Math.max(4, half - strokeWidth / 2 - 1);
    const start = -Math.PI / 2;
    const sweep = (Math.PI * 2 * clamped) / 100;
    return {
      trackPath: buildCirclePath(half, half, r, 0, Math.PI * 2),
      progressPath: buildCirclePath(half, half, r, start, sweep),
    };
  }, [clamped, size, strokeWidth]);

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <Canvas style={{ width: size, height: size }}>
        <Path
          path={trackPath}
          color={c.bgSurfaceSubtle}
          style="stroke"
          strokeWidth={strokeWidth}
          strokeCap="round"
        />
        {clamped > 0 ? (
          <Path
            path={progressPath}
            color={ringColor}
            style="stroke"
            strokeWidth={strokeWidth}
            strokeCap="round"
          />
        ) : null}
      </Canvas>
      <View style={styles.centerOverlay} pointerEvents="none">
        <Text
          style={[
            styles.scoreText,
            TABULAR_NUMS,
            {
              color: c.textPrimary,
              fontSize: size >= 84 ? 20 : 16,
            },
          ]}
        >
          {`${rounded}%`}
        </Text>
        {label ? (
          <Text style={[styles.subLabel, { color: c.textMuted }]} numberOfLines={1}>
            {label}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
  },
  centerOverlay: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
  },
  scoreText: {
    fontWeight: "800",
  },
  subLabel: {
    fontSize: 9,
    fontWeight: "700",
    marginTop: -1,
  },
});
