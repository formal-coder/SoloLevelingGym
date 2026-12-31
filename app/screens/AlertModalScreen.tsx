import { useEffect, useMemo } from "react"
// eslint-disable-next-line no-restricted-imports
import { Pressable, StyleSheet, Text, View } from "react-native"
import { MaterialCommunityIcons } from "@expo/vector-icons"
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated"

import type { AppStackScreenProps } from "@/navigators/navigationTypes"

import { usePlayer } from "../../src/store/PlayerContext"
import {
  applyThemeMode,
  BORDER_RADIUS,
  COLORS,
  FONTS,
  FONT_SIZES,
  SHADOWS,
  SPACING,
} from "../../src/theme"
import { dismissNavigationAlert, getNavigationAlert } from "../../src/utils/navigationAlerts"

const DARK_BACKDROP_COLOR = "rgba(4, 4, 5, 0.76)"
const LIGHT_BACKDROP_COLOR = "rgba(15, 23, 42, 0.45)"

export function AlertModalScreen({ navigation, route }: AppStackScreenProps<"AlertModal">) {
  const id = route.params?.id
  const alert = getNavigationAlert(id)
  const { settings, resolvedTheme } = usePlayer() as any
  const animationsEnabled = settings?.animationsEnabled ?? true
  const themeMode = resolvedTheme ?? (settings?.themeMode === "light" ? "light" : "dark")

  const styles = useMemo(() => {
    applyThemeMode(themeMode)
    return makeStyles(themeMode)
  }, [themeMode])

  const backdropOpacity = useSharedValue(animationsEnabled ? 0 : 1)
  const cardScale = useSharedValue(animationsEnabled ? 0.92 : 1)
  const cardOpacity = useSharedValue(animationsEnabled ? 0 : 1)

  useEffect(() => {
    if (animationsEnabled) {
      backdropOpacity.value = withTiming(1, { duration: 130, easing: Easing.out(Easing.quad) })
      cardOpacity.value = withTiming(1, { duration: 120, easing: Easing.out(Easing.quad) })
      cardScale.value = withSpring(1, { damping: 22, stiffness: 420, mass: 0.7 })
    }
    return () => {
      dismissNavigationAlert(id)
    }
  }, [id, animationsEnabled, backdropOpacity, cardOpacity, cardScale])

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }))

  const cardStyle = useAnimatedStyle(() => ({
    opacity: cardOpacity.value,
    transform: [{ scale: cardScale.value }],
  }))

  const handleButtonPress = (button: { text: string; style?: string; onPress?: () => void }) => {
    dismissNavigationAlert(id)
    navigation.goBack()
    button.onPress?.()
  }

  if (!alert) return null

  const hasDestructive = alert.buttons.some((b: { style?: string }) => b.style === "destructive")

  return (
    <View style={styles.root}>
      <Animated.View style={[styles.backdrop, backdropStyle]} />
      <Animated.View style={[styles.card, SHADOWS.popover, cardStyle]}>
        <View style={[styles.iconBadge, hasDestructive && styles.iconBadgeDanger]}>
          <MaterialCommunityIcons
            name={hasDestructive ? "alert-outline" : "alert-circle-outline"}
            size={SPACING.xl}
            color={hasDestructive ? COLORS.danger : COLORS.accent}
          />
        </View>
        <Text style={styles.title}>{alert.title}</Text>
        {!!alert.message && <Text style={styles.message}>{alert.message}</Text>}
        <View style={styles.actions}>
          {alert.buttons.map(
            (button: { text: string; style?: string; onPress?: () => void }, index: number) => {
              const destructive = button.style === "destructive"
              const cancel = button.style === "cancel"
              return (
                <Pressable
                  key={`${button.text}-${index}`}
                  accessibilityRole="button"
                  onPress={() => handleButtonPress(button)}
                  style={({ pressed }) => [
                    styles.button,
                    destructive && styles.destructiveButton,
                    cancel && styles.cancelButton,
                    pressed && styles.buttonPressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.buttonText,
                      destructive && styles.destructiveText,
                      cancel && styles.cancelText,
                    ]}
                  >
                    {button.text}
                  </Text>
                </Pressable>
              )
            },
          )}
        </View>
      </Animated.View>
    </View>
  )
}

/* eslint-disable react-native/no-unused-styles */
const makeStyles = (themeMode: string) =>
  StyleSheet.create({
    actions: {
      flexDirection: "row",
      gap: SPACING.sm,
      marginTop: SPACING.lg,
    },
    backdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: themeMode === "light" ? LIGHT_BACKDROP_COLOR : DARK_BACKDROP_COLOR,
    },
    button: {
      alignItems: "center",
      backgroundColor: COLORS.accentGlow,
      borderColor: COLORS.accentDark,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: 1,
      flex: 1,
      justifyContent: "center",
      minHeight: SPACING.xxxl + SPACING.xs,
      paddingHorizontal: SPACING.md,
    },
    buttonPressed: {
      opacity: 0.82,
      transform: [{ scale: 0.97 }],
    },
    buttonText: {
      color: COLORS.accent,
      fontFamily: FONTS.bodySemiBold,
      fontSize: FONT_SIZES.md,
      textAlign: "center",
    },
    cancelButton: {
      backgroundColor: COLORS.surfaceLight,
      borderColor: COLORS.surfaceBorder,
    },
    cancelText: {
      color: COLORS.textSecondary,
    },
    card: {
      backgroundColor: COLORS.surface,
      borderColor: COLORS.surfaceBorder,
      borderRadius: BORDER_RADIUS.lg,
      borderWidth: 1,
      maxWidth: 380,
      padding: SPACING.lg,
      width: "100%",
    },
    destructiveButton: {
      backgroundColor: COLORS.dangerGlow,
      borderColor: COLORS.danger,
    },
    destructiveText: {
      color: COLORS.danger,
    },
    iconBadge: {
      alignItems: "center",
      alignSelf: "center",
      backgroundColor: COLORS.accentGlow,
      borderColor: COLORS.accentDark,
      borderRadius: BORDER_RADIUS.round,
      borderWidth: 1,
      height: SPACING.xxxl + SPACING.sm,
      justifyContent: "center",
      marginBottom: SPACING.md,
      width: SPACING.xxxl + SPACING.sm,
    },
    iconBadgeDanger: {
      backgroundColor: COLORS.dangerGlow,
      borderColor: COLORS.danger,
    },
    message: {
      color: COLORS.textSecondary,
      fontFamily: FONTS.body,
      fontSize: FONT_SIZES.md,
      lineHeight: FONT_SIZES.md * 1.5,
      marginTop: SPACING.xs,
      textAlign: "center",
    },
    root: {
      alignItems: "center",
      flex: 1,
      justifyContent: "center",
      padding: SPACING.lg,
    },
    title: {
      color: COLORS.textPrimary,
      fontFamily: FONTS.heading,
      fontSize: FONT_SIZES.lg,
      textAlign: "center",
    },
  })
