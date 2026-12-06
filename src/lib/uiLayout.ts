export interface TabBarLayoutMetrics {
  bottomInset: number;
  tabBarHeight: number;
  paddingTop: number;
  iconWidth: number;
  iconHeight: number;
  iconSize: number;
  iconMarginBottom: number;
  labelFontSize: number;
  labelLineHeight: number;
  innerAvailableHeight: number;
  innerRequiredHeight: number;
}

/**
 * Computes bottom tab bar dimensions that override expo-router's 31x28dp
 * TabBarIcon container so padded pills and Ionicons glyphs never clip.
 */
export function computeTabBarMetrics(rawBottomInset: number): TabBarLayoutMetrics {
  const bottomInset = Math.max(Math.max(0, rawBottomInset), 8);
  const paddingTop = 4;
  const borderTopWidth = 1;
  const tabBarHeight = 64 + bottomInset;
  const iconWidth = 52;
  const iconHeight = 30;
  const iconSize = 21;
  const iconMarginBottom = 2;
  const labelFontSize = 11;
  const labelLineHeight = 14;
  // BottomTabItem's tabVerticalUiKit adds 5dp top + 5dp bottom = 10dp
  const itemVerticalPadding = 10;
  const innerAvailableHeight = tabBarHeight - borderTopWidth - paddingTop - bottomInset;
  const innerRequiredHeight =
    itemVerticalPadding + iconHeight + iconMarginBottom + labelLineHeight;

  return {
    bottomInset,
    tabBarHeight,
    paddingTop,
    iconWidth,
    iconHeight,
    iconSize,
    iconMarginBottom,
    labelFontSize,
    labelLineHeight,
    innerAvailableHeight,
    innerRequiredHeight,
  };
}

/**
 * Determines Talk screen bottom dock layout based on composer toggle and IME state.
 */
export function resolveTalkDockVisibility(params: {
  composerOpen: boolean;
  isKeyboardVisible: boolean;
}): { showComposer: boolean; showVoiceOrbRow: boolean } {
  return {
    showComposer: params.composerOpen || params.isKeyboardVisible,
    showVoiceOrbRow: !params.isKeyboardVisible,
  };
}
