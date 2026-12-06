import { Canvas, Circle, Path, Skia } from "@shopify/react-native-skia";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { useTheme } from "@/theme/ThemeContext";

interface SparklineChartProps {
  values: number[];
  height?: number;
}

export function SparklineChart({ values, height = 88 }: SparklineChartProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [width, setWidth] = useState(0);

  const points = useMemo(() => {
    if (width <= 20 || values.length < 2) return [];
    const padX = 10;
    const padY = 12;
    const usableW = width - padX * 2;
    const usableH = height - padY * 2;
    return values.map((v, idx) => {
      const clamped = Math.max(0, Math.min(100, v));
      const x = padX + (usableW * idx) / Math.max(1, values.length - 1);
      const y = padY + usableH * (1 - clamped / 100);
      return { x, y, val: Math.round(clamped) };
    });
  }, [height, values, width]);

  const { linePath, areaPath, gridPath } = useMemo(() => {
    const grid = Skia.PathBuilder.Make();
    if (width > 20) {
      const padY = 12;
      const usableH = height - padY * 2;
      for (const mark of [50, 85]) {
        const gy = padY + usableH * (1 - mark / 100);
        grid.moveTo(8, gy).lineTo(width - 8, gy);
      }
    }

    const line = Skia.PathBuilder.Make();
    const area = Skia.PathBuilder.Make();
    if (points.length >= 2) {
      line.moveTo(points[0].x, points[0].y);
      area.moveTo(points[0].x, height - 6);
      area.lineTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i += 1) {
        const prev = points[i - 1];
        const curr = points[i];
        const midX = (prev.x + curr.x) / 2;
        line.quadTo(prev.x, prev.y, midX, (prev.y + curr.y) / 2);
        area.quadTo(prev.x, prev.y, midX, (prev.y + curr.y) / 2);
      }
      const last = points[points.length - 1];
      line.lineTo(last.x, last.y);
      area.lineTo(last.x, last.y);
      area.lineTo(last.x, height - 6);
      area.close();
    }

    return {
      linePath: line.detach(),
      areaPath: area.detach(),
      gridPath: grid.detach(),
    };
  }, [height, points, width]);

  return (
    <View
      style={{ width: "100%", height }}
      onLayout={(e) => {
        const nextW = Math.round(e.nativeEvent.layout.width);
        if (nextW > 0 && nextW !== width) {
          setWidth(nextW);
        }
      }}
    >
      {width > 20 && points.length >= 2 ? (
        <Canvas style={{ width, height }}>
          <Path path={gridPath} color={c.borderSubtle} style="stroke" strokeWidth={1} />
          <Path path={areaPath} color={c.accentSoft} style="fill" />
          <Path
            path={linePath}
            color={c.accentPrimary}
            style="stroke"
            strokeWidth={2.5}
            strokeCap="round"
            strokeJoin="round"
          />
          {points.map((pt, idx) => {
            const dotColor = pt.val >= 85 ? c.success : pt.val >= 65 ? c.warmAccent : c.danger;
            return <Circle key={`pt-${idx}`} cx={pt.x} cy={pt.y} r={3.5} color={dotColor} />;
          })}
        </Canvas>
      ) : null}
    </View>
  );
}
