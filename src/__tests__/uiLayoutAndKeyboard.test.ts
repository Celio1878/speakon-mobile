import { describe, expect, it } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { computeTabBarMetrics, resolveTalkDockVisibility } from "@/lib/uiLayout";

const MOBILE_ROOT = path.resolve(import.meta.dir, "../..");

function readMobileFile(relPath: string): string {
  return fs.readFileSync(path.join(MOBILE_ROOT, relPath), "utf8");
}

describe("Tab Bar Metrics & Keyboard Avoidance Guardrails", () => {
  it("computes unclipped tab bar dimensions across all bottom inset values", () => {
    for (const inset of [0, 8, 24, 48]) {
      const m = computeTabBarMetrics(inset);
      expect(m.innerAvailableHeight).toBeGreaterThanOrEqual(m.innerRequiredHeight);
      expect(m.iconWidth).toBeGreaterThanOrEqual(52);
      expect(m.iconHeight).toBeGreaterThanOrEqual(30);
      expect(m.iconWidth - m.iconSize).toBeGreaterThanOrEqual(24);
    }
  });

  it("collapses Voice Orb row and exposes composer whenever keyboard is visible", () => {
    expect(resolveTalkDockVisibility({ composerOpen: false, isKeyboardVisible: false })).toEqual({
      showComposer: false,
      showVoiceOrbRow: true,
    });
    expect(resolveTalkDockVisibility({ composerOpen: true, isKeyboardVisible: false })).toEqual({
      showComposer: true,
      showVoiceOrbRow: true,
    });
    expect(resolveTalkDockVisibility({ composerOpen: false, isKeyboardVisible: true })).toEqual({
      showComposer: true,
      showVoiceOrbRow: false,
    });
    expect(resolveTalkDockVisibility({ composerOpen: true, isKeyboardVisible: true })).toEqual({
      showComposer: true,
      showVoiceOrbRow: false,
    });
  });

  it("configures KeyboardProvider and Ionicons font preload in root layout", () => {
    const src = readMobileFile("app/_layout.tsx");
    expect(src).toContain("KeyboardProvider");
    expect(src).toContain("useFonts(Ionicons.font)");
  });

  it("configures tabBarHideOnKeyboard and explicit icon dimensions without squeezing padding", () => {
    const src = readMobileFile("app/(tabs)/_layout.tsx");
    expect(src).toContain("tabBarHideOnKeyboard: true");
    expect(src).toContain("tabBarIconStyle");
    expect(src).not.toContain("paddingHorizontal: 14");
  });

  it("uses react-native-keyboard-controller padding avoidance in Talk screen", () => {
    const src = readMobileFile("app/(tabs)/index.tsx");
    expect(src).toContain('from "react-native-keyboard-controller"');
    expect(src).toContain('behavior="padding"');
    expect(src).not.toContain('Platform.OS === "ios" ? "padding" : undefined');
  });

  it("uses KeyboardAwareScrollView and AppKeyboardToolbar in Studio and Session Setup", () => {
    const studioSrc = readMobileFile("app/(tabs)/studio.tsx");
    expect(studioSrc).toContain("KeyboardAwareScrollView");
    expect(studioSrc).toContain("scrollEnabled={!isDrawing}");
    expect(studioSrc).toContain("<AppKeyboardToolbar");

    const setupSrc = readMobileFile("app/modals/session-setup.tsx");
    expect(setupSrc).toContain("KeyboardAwareScrollView");
    expect(setupSrc).toContain("<AppKeyboardToolbar");
  });
});
