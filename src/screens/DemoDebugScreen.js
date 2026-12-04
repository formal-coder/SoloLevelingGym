import React from 'react';
import { useRouter } from 'expo-router';

import TemplateButton from '../components/TemplateButton';
import TemplateCard from '../components/TemplateCard';
import TemplateScreen from '../components/TemplateScreen';
import TemplateText from '../components/TemplateText';
import { usePlayer } from '../store/PlayerContext';

export default function DemoDebugScreen() {
  const router = useRouter();
  const { isLoaded, level, rank, totalWorkouts } = usePlayer();

  return (
    <TemplateScreen>
      <TemplateText preset="heading">Debug</TemplateText>
      <TemplateText preset="muted">
        A small development screen for checking app initialization.
      </TemplateText>

      <TemplateCard>
        <TemplateText preset="subheading">Player state</TemplateText>
        <TemplateText>State loaded: {isLoaded ? 'Yes' : 'No'}</TemplateText>
        <TemplateText>Level: {level}</TemplateText>
        <TemplateText>Rank: {rank}</TemplateText>
        <TemplateText>Workouts: {totalWorkouts}</TemplateText>
      </TemplateCard>

      <TemplateButton title="Back to welcome" onPress={() => router.back()} variant="secondary" />
    </TemplateScreen>
  );
}
