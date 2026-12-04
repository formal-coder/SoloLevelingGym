import React from 'react';
import { Text as NativeText, StyleSheet } from 'react-native';

import { COLORS, FONTS, FONT_SIZES, LINE_HEIGHTS } from '../theme';

const presets = {
  default: styles.default,
  heading: styles.heading,
  subheading: styles.subheading,
  muted: styles.muted,
};

export default function TemplateText({ children, preset = 'default', style, ...props }) {
  return (
    <NativeText style={[presets[preset] || presets.default, style]} {...props}>
      {children}
    </NativeText>
  );
}

const styles = StyleSheet.create({
  default: {
    color: COLORS.textPrimary,
    fontFamily: FONTS.body,
    fontSize: FONT_SIZES.base,
    lineHeight: FONT_SIZES.base * LINE_HEIGHTS.body,
  },
  heading: {
    color: COLORS.textPrimary,
    fontFamily: FONTS.heading,
    fontSize: FONT_SIZES.xxxl,
    lineHeight: FONT_SIZES.xxxl * LINE_HEIGHTS.heading,
  },
  subheading: {
    color: COLORS.textPrimary,
    fontFamily: FONTS.bodySemiBold,
    fontSize: FONT_SIZES.lg,
    lineHeight: FONT_SIZES.lg * LINE_HEIGHTS.subheading,
  },
  muted: {
    color: COLORS.textSecondary,
    fontFamily: FONTS.body,
    fontSize: FONT_SIZES.md,
    lineHeight: FONT_SIZES.md * LINE_HEIGHTS.body,
  },
});
