import React from 'react';
import { StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';

import TemplateButton from '../components/TemplateButton';
import TemplateCard from '../components/TemplateCard';
import TemplateScreen from '../components/TemplateScreen';
import TemplateText from '../components/TemplateText';
import { usePlayer } from '../store/PlayerContext';
import { COLORS, SPACING } from '../theme';

export default function WelcomeScreen() {
  const router = useRouter();
  const { playerName, level, rank, isLoaded } = usePlayer();

  return (
    <TemplateScreen contentContainerStyle={styles.content}>
      <TemplateText preset="muted" style={styles.eyebrow}>
        INFINITE RED IGNITE
      </TemplateText>
      <TemplateText preset="heading">Welcome to your new ignited app!</TemplateText>
      <TemplateText preset="muted">
        A battle-tested React Native starter, ready for your next idea.
      </TemplateText>

      <TemplateCard>
        <TemplateText preset="subheading">Your starter profile</TemplateText>
        <TemplateText>
          {isLoaded
            ? `${playerName} · Level ${level} · Rank ${rank}`
            : 'Loading your profile...'}
        </TemplateText>
      </TemplateCard>

      <TemplateButton
        title="Explore the component showroom"
        onPress={() => router.push('/showroom')}
      />
      <TemplateButton
        title="Open debug screen"
        onPress={() => router.push('/debug')}
        variant="secondary"
      />
    </TemplateScreen>
  );
}

const styles = StyleSheet.create({
  content: {
    justifyContent: 'center',
  },
  eyebrow: {
    color: COLORS.accent,
    letterSpacing: 2,
    marginBottom: -SPACING.md,
  },
});
