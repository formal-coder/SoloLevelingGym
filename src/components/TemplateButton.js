import React from 'react';
import { StyleSheet, TouchableOpacity } from 'react-native';

import { BORDER_RADIUS, COLORS, FONTS, FONT_SIZES, SPACING } from '../theme';
import TemplateText from './TemplateText';

export default function TemplateButton({ title, onPress, variant = 'primary', ...props }) {
  const isSecondary = variant === 'secondary';

  return (
    <TouchableOpacity
      accessibilityRole="button"
      activeOpacity={0.8}
      onPress={onPress}
      style={[styles.button, isSecondary ? styles.secondaryButton : styles.primaryButton]}
      {...props}
    >
      <TemplateText
        preset="default"
        style={[styles.label, isSecondary && styles.secondaryLabel]}
      >
        {title}
      </TemplateText>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    borderRadius: BORDER_RADIUS.md,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
  },
  primaryButton: {
    backgroundColor: COLORS.accent,
  },
  secondaryButton: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.surfaceBorder,
    borderWidth: 1,
  },
  label: {
    color: COLORS.background,
    fontFamily: FONTS.bodySemiBold,
    fontSize: FONT_SIZES.md,
  },
  secondaryLabel: {
    color: COLORS.textPrimary,
  },
});
