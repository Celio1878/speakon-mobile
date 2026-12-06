import { Ionicons } from "@expo/vector-icons";
import { useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useTheme } from "@/theme/ThemeContext";

interface VoiceOrbButtonProps {
  recording: boolean;
  disabled?: boolean;
  onPress: () => void;
  accessibilityLabel: string;
}

export function VoiceOrbButton({
  recording,
  disabled = false,
  onPress,
  accessibilityLabel,
}: VoiceOrbButtonProps) {
  const { theme } = useTheme();
  const c = theme.colors;

  const pressScale = useSharedValue(1);
  const pulseScale = useSharedValue(1);
  const pulseOpacity = useSharedValue(0);

  useEffect(() => {
    if (recording) {
      pulseScale.value = 1;
      pulseOpacity.value = 0.45;
      pulseScale.value = withRepeat(
        withTiming(1.38, { duration: 1050, easing: Easing.out(Easing.ease) }),
        -1,
        false,
      );
      pulseOpacity.value = withRepeat(
        withTiming(0, { duration: 1050, easing: Easing.out(Easing.ease) }),
        -1,
        false,
      );
    } else {
      cancelAnimation(pulseScale);
      cancelAnimation(pulseOpacity);
      pulseScale.value = withTiming(1, { duration: 180 });
      pulseOpacity.value = withTiming(0, { duration: 180 });
    }
    return () => {
      cancelAnimation(pulseScale);
      cancelAnimation(pulseOpacity);
    };
  }, [pulseOpacity, pulseScale, recording]);

  const orbStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));

  const haloStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulseScale.value }],
    opacity: pulseOpacity.value,
  }));

  return (
    <View style={styles.root}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.halo,
          { backgroundColor: c.danger },
          haloStyle,
        ]}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        disabled={disabled}
        onPress={onPress}
        onPressIn={() => {
          if (!disabled) {
            pressScale.value = withSpring(0.92, { damping: 16, stiffness: 320 });
          }
        }}
        onPressOut={() => {
          pressScale.value = withSpring(1, { damping: 16, stiffness: 320 });
        }}
      >
        <Animated.View
          style={[
            styles.orb,
            {
              backgroundColor: recording ? c.danger : c.accentPrimary,
              borderColor: recording ? c.dangerBorder : c.accentBorder,
              opacity: disabled ? 0.45 : 1,
              shadowColor: recording ? c.danger : c.accentPrimary,
            },
            orbStyle,
          ]}
        >
          <Ionicons
            name={recording ? "stop" : "mic"}
            size={28}
            color={c.textOnAccent}
          />
        </Animated.View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    width: 76,
    height: 76,
    alignItems: "center",
    justifyContent: "center",
  },
  halo: {
    position: "absolute",
    width: 64,
    height: 64,
    borderRadius: 32,
  },
  orb: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
});
