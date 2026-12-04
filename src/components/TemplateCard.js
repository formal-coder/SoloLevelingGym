import React from 'react';
import { StyleSheet, View } from 'react-native';

import { BORDER_RADIUS, COLORS, SPACING } from '../theme';

export default function TemplateCard({ children, style }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.surfaceBorder,
    borderRadius: BORDER_RADIUS.lg,
    borderWidth: 1,
    gap: SPACING.md,
    padding: SPACING.lg,
  },
});
