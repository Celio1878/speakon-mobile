import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { KeyboardToolbar } from "react-native-keyboard-controller";
import { useTheme } from "@/theme/ThemeContext";

export interface AppKeyboardToolbarProps {
  doneText?: string;
  showArrows?: boolean;
  onDone?: () => void;
  offset?: {
    closed?: number;
    opened?: number;
  };
}

/**
 * Theme-aware keyboard accessory bar with Prev/Next navigation and Done dismissal.
 */
export function AppKeyboardToolbar({
  doneText,
  showArrows = true,
  onDone,
  offset,
}: AppKeyboardToolbarProps) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const c = theme.colors;
  const label = doneText ?? t("common.done");

  const toolbarTheme = useMemo(() => {
    // KeyboardToolbar appends a 2-digit hex alpha suffix to background, so keep 6-digit hex.
    const palette = {
      primary: c.accentText,
      disabled: c.textMuted,
      background: c.bgSurface,
      ripple: c.accentSoft,
    };
    return { light: palette, dark: palette };
  }, [c.accentSoft, c.accentText, c.bgSurface, c.textMuted]);

  return (
    <KeyboardToolbar
      doneText={label}
      showArrows={showArrows}
      theme={toolbarTheme}
      opacity="FF"
      onDoneCallback={onDone}
      offset={offset}
    >
      {showArrows ? <KeyboardToolbar.Prev /> : null}
      {showArrows ? <KeyboardToolbar.Next /> : null}
      <KeyboardToolbar.Done text={label} />
    </KeyboardToolbar>
  );
}
