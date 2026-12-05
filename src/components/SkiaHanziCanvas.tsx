import { Canvas, Path, Skia } from "@shopify/react-native-skia";
import * as Haptics from "expo-haptics";
import { useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, StyleSheet, View } from "react-native";
import {
  type StrokePolyline,
  type StrokeValidationResult,
  validateStrokeOrder,
} from "@/lib/strokeMatcher";

export type SkiaWritePracticeMode = "guided" | "ghost" | "blind";
export type SkiaCanvasMode = "quiz" | "freehand";

export interface SkiaHanziCanvasProps {
  char: string;
  targetMedians: StrokePolyline[];
  canvasMode: SkiaCanvasMode;
  practiceMode: SkiaWritePracticeMode;
  size?: number;
  resetSignal?: number;
  onStrokeResult?: (result: StrokeValidationResult & { done: number; total: number }) => void;
  onCharacterComplete?: (stats: { mistakes: number; strokesCompleted: number; durationMs: number }) => void;
  onFreehandChange?: (strokes: StrokePolyline[]) => void;
  onDrawStateChange?: (drawing: boolean) => void;
}

function buildSkiaPath(poly: StrokePolyline, size: number) {
  const builder = Skia.PathBuilder.Make();
  if (!poly.length) return builder.detach();
  builder.moveTo(poly[0][0] * size, poly[0][1] * size);
  for (let i = 1; i < poly.length; i += 1) {
    builder.lineTo(poly[i][0] * size, poly[i][1] * size);
  }
  return builder.detach();
}

/**
 * Interactive 60fps Skia Hanzi calligraphy canvas with Tianzige grid, guided/ghost/blank
 * stroke validation, freehand lookup collection, and tactile Haptics feedback.
 */
export function SkiaHanziCanvas({
  char,
  targetMedians,
  canvasMode,
  practiceMode,
  size = 280,
  resetSignal = 0,
  onStrokeResult,
  onCharacterComplete,
  onFreehandChange,
  onDrawStateChange,
}: SkiaHanziCanvasProps) {
  const [completedStrokes, setCompletedStrokes] = useState<StrokePolyline[]>([]);
  const [freehandStrokes, setFreehandStrokes] = useState<StrokePolyline[]>([]);
  const [activeStroke, setActiveStroke] = useState<StrokePolyline>([]);
  const [mistakes, setMistakes] = useState(0);

  const startedAtRef = useRef<number>(Date.now());
  const activeStrokeRef = useRef<StrokePolyline>([]);
  const completedRef = useRef<StrokePolyline[]>([]);
  const freehandRef = useRef<StrokePolyline[]>([]);
  const mistakesRef = useRef<number>(0);

  useEffect(() => {
    setCompletedStrokes([]);
    setFreehandStrokes([]);
    setActiveStroke([]);
    setMistakes(0);
    completedRef.current = [];
    freehandRef.current = [];
    activeStrokeRef.current = [];
    mistakesRef.current = 0;
    startedAtRef.current = Date.now();
  }, [char, canvasMode, practiceMode, resetSignal]);

  const propsRef = useRef({
    targetMedians,
    canvasMode,
    onStrokeResult,
    onCharacterComplete,
    onFreehandChange,
    onDrawStateChange,
    size,
  });
  propsRef.current = {
    targetMedians,
    canvasMode,
    onStrokeResult,
    onCharacterComplete,
    onFreehandChange,
    onDrawStateChange,
    size,
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          propsRef.current.onDrawStateChange?.(true);
          const { locationX, locationY } = evt.nativeEvent;
          const s = propsRef.current.size;
          const pt: [number, number] = [
            Math.max(0, Math.min(1, locationX / s)),
            Math.max(0, Math.min(1, locationY / s)),
          ];
          activeStrokeRef.current = [pt];
          setActiveStroke([pt]);
        },
        onPanResponderMove: (evt) => {
          const { locationX, locationY } = evt.nativeEvent;
          const s = propsRef.current.size;
          const pt: [number, number] = [
            Math.max(0, Math.min(1, locationX / s)),
            Math.max(0, Math.min(1, locationY / s)),
          ];
          const prev = activeStrokeRef.current[activeStrokeRef.current.length - 1];
          if (prev && Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) < 0.008) {
            return;
          }
          const next = [...activeStrokeRef.current, pt];
          activeStrokeRef.current = next;
          setActiveStroke(next);
        },
        onPanResponderTerminate: () => {
          propsRef.current.onDrawStateChange?.(false);
          activeStrokeRef.current = [];
          setActiveStroke([]);
        },
        onPanResponderRelease: () => {
          propsRef.current.onDrawStateChange?.(false);
          const drawn = activeStrokeRef.current;
          activeStrokeRef.current = [];
          setActiveStroke([]);
          if (drawn.length < 2) return;

          const {
            targetMedians: medians,
            canvasMode: mode,
            onStrokeResult: emitStroke,
            onCharacterComplete: emitDone,
            onFreehandChange: emitFreehand,
          } = propsRef.current;

          if (mode === "freehand") {
            const nextFree = [...freehandRef.current, drawn];
            freehandRef.current = nextFree;
            setFreehandStrokes(nextFree);
            emitFreehand?.(nextFree);
            void Haptics.selectionAsync();
            return;
          }

          const idx = completedRef.current.length;
          if (!medians.length || idx >= medians.length) return;

          const verdict = validateStrokeOrder(drawn, medians[idx]);
          if (verdict.matched) {
            const nextDone = [...completedRef.current, medians[idx]];
            completedRef.current = nextDone;
            setCompletedStrokes(nextDone);
            emitStroke?.({ ...verdict, done: nextDone.length, total: medians.length });

            if (nextDone.length === medians.length) {
              void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              emitDone?.({
                mistakes: mistakesRef.current,
                strokesCompleted: nextDone.length,
                durationMs: Math.max(500, Date.now() - startedAtRef.current),
              });
            } else {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            }
          } else {
            mistakesRef.current += 1;
            setMistakes(mistakesRef.current);
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            emitStroke?.({
              ...verdict,
              done: completedRef.current.length,
              total: medians.length,
            });
          }
        },
      }),
    [],
  );

  const gridPath = useMemo(() => {
    const builder = Skia.PathBuilder.Make();
    const mid = size / 2;
    builder
      .moveTo(mid, 0)
      .lineTo(mid, size)
      .moveTo(0, mid)
      .lineTo(size, mid)
      .moveTo(0, 0)
      .lineTo(size, size)
      .moveTo(size, 0)
      .lineTo(0, size);
    return builder.detach();
  }, [size]);

  const guidePaths = useMemo(() => {
    if (canvasMode !== "quiz" || practiceMode === "blind") return [];
    return targetMedians.map((poly) => buildSkiaPath(poly, size));
  }, [canvasMode, practiceMode, size, targetMedians]);

  const nextHintPath = useMemo(() => {
    if (canvasMode !== "quiz" || practiceMode !== "guided") return null;
    const idx = completedStrokes.length;
    if (idx >= targetMedians.length) return null;
    return buildSkiaPath(targetMedians[idx], size);
  }, [canvasMode, completedStrokes.length, practiceMode, size, targetMedians]);

  const completedPaths = useMemo(
    () => completedStrokes.map((poly) => buildSkiaPath(poly, size)),
    [completedStrokes, size],
  );

  const freehandPaths = useMemo(
    () => freehandStrokes.map((poly) => buildSkiaPath(poly, size)),
    [freehandStrokes, size],
  );

  const activePath = useMemo(() => buildSkiaPath(activeStroke, size), [activeStroke, size]);

  return (
    <View style={[styles.frame, { width: size, height: size }]} {...panResponder.panHandlers}>
      <Canvas style={{ width: size, height: size }}>
        <Path path={gridPath} color="#1E293B" style="stroke" strokeWidth={1.2} />
        {guidePaths.map((gp, i) => (
          <Path
            key={`guide-${i}`}
            path={gp}
            color={practiceMode === "ghost" ? "rgba(148,163,184,0.18)" : "rgba(148,163,184,0.34)"}
            style="stroke"
            strokeWidth={practiceMode === "ghost" ? 10 : 12}
            strokeCap="round"
            strokeJoin="round"
          />
        ))}
        {nextHintPath && (
          <Path
            path={nextHintPath}
            color="rgba(129,140,248,0.65)"
            style="stroke"
            strokeWidth={12}
            strokeCap="round"
            strokeJoin="round"
          />
        )}
        {completedPaths.map((cp, i) => (
          <Path
            key={`done-${i}`}
            path={cp}
            color="#34D399"
            style="stroke"
            strokeWidth={13}
            strokeCap="round"
            strokeJoin="round"
          />
        ))}
        {freehandPaths.map((fp, i) => (
          <Path
            key={`free-${i}`}
            path={fp}
            color="#818CF8"
            style="stroke"
            strokeWidth={11}
            strokeCap="round"
            strokeJoin="round"
          />
        ))}
        {activeStroke.length > 1 && (
          <Path
            path={activePath}
            color="#38BDF8"
            style="stroke"
            strokeWidth={12}
            strokeCap="round"
            strokeJoin="round"
          />
        )}
      </Canvas>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    backgroundColor: "#050814",
    borderColor: "#334155",
    borderWidth: 1.5,
    borderRadius: 16,
    overflow: "hidden",
    alignSelf: "center",
  },
});
