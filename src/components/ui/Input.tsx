import { Ionicons } from "@expo/vector-icons";
import { type ComponentProps, useState } from "react";
import {
  Pressable,
  type StyleProp,
  StyleSheet,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from "react-native";
import { useTheme } from "@/theme/ThemeContext";
import { RADII, SPACING } from "@/theme/tokens";

interface InputProps extends Omit<TextInputProps, "style"> {
  icon?: ComponentProps<typeof Ionicons>["name"];
  clearable?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: TextInputProps["style"];
}

export function Input({
  icon,
  clearable = true,
  value,
  onChangeText,
  containerStyle,
  inputStyle,
  multiline,
  ...rest
}: InputProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [focused, setFocused] = useState(false);

  return (
    <View
      style={[
        styles.wrapper,
        {
          backgroundColor: c.bgSurfaceSubtle,
          borderColor: focused ? c.accentBorder : c.borderStrong,
          alignItems: multiline ? "flex-start" : "center",
        },
        containerStyle,
      ]}
    >
      {icon ? (
        <Ionicons
          name={icon}
          size={16}
          color={focused ? c.accentText : c.textMuted}
          style={multiline ? { marginTop: 3 } : undefined}
        />
      ) : null}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        multiline={multiline}
        placeholderTextColor={c.textMuted}
        onFocus={(e) => {
          setFocused(true);
          rest.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          rest.onBlur?.(e);
        }}
        style={[
          styles.input,
          {
            color: c.textPrimary,
            minHeight: multiline ? 54 : undefined,
          },
          inputStyle,
        ]}
        {...rest}
      />
      {clearable && value && value.length > 0 && onChangeText ? (
        <Pressable hitSlop={8} onPress={() => onChangeText("")}>
          <Ionicons name="close-circle" size={16} color={c.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 1,
    gap: SPACING.sm,
  },
  input: {
    flex: 1,
    fontSize: 14,
    padding: 0,
  },
});
