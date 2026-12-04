import React from 'react';
import { StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';

import TemplateButton from '../components/TemplateButton';
import TemplateCard from '../components/TemplateCard';
import TemplateScreen from '../components/TemplateScreen';
import TemplateText from '../components/TemplateText';
import { SPACING } from '../theme';

export default function DemoShowroomScreen() {
  const router = useRouter();

  return (
    <TemplateScreen contentContainerStyle={styles.content}>
      <TemplateText preset="heading">Component showroom</TemplateText>
      <TemplateText preset="muted">
        Reusable building blocks for composing screens with the app theme.
      </TemplateText>

      <TemplateCard>
        <TemplateText preset="subheading">Text presets</TemplateText>
        <TemplateText>Default body text</TemplateText>
        <TemplateText preset="muted">Muted supporting text</TemplateText>
      </TemplateCard>

      <TemplateCard>
        <TemplateText preset="subheading">Card and button</TemplateText>
        <TemplateText>
          Put related content together in a card, then use a primary or secondary action.
        </TemplateText>
        <TemplateButton title="Primary action" onPress={() => {}} />
        <TemplateButton title="Secondary action" onPress={() => {}} variant="secondary" />
      </TemplateCard>

      <TemplateButton title="Back to welcome" onPress={() => router.back()} variant="secondary" />
    </TemplateScreen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: SPACING.lg,
  },
});
