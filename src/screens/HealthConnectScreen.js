import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  AppState,
  RefreshControl,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  COLORS,
  FONTS,
  FONT_SIZES,
  SPACING,
  BORDER_RADIUS,
} from '../theme';
import useShapeStyles from '../utils/useShapeStyles';
import SystemPanel from '../components/SystemPanel';
import {
  initializeHealthConnect,
  getHealthConnectStatus,
  getHealthPermissions,
  requestHealthPermissions,
  getTodaySteps,
  getTodayHeartRate,
  getTodaySleep,
  getTodayExercise,
  getTodayActiveCalories,
  getWeeklyHealthSummary,
  DEFAULT_DAILY_STEP_TARGET,
  HC_PERMISSIONS,
  formatTimeAgo,
  formatTime,
  formatDurationHoursMinutes,
} from '../services/healthConnect';

const PERM_LABELS = {
  Steps: 'Steps',
  HeartRate: 'Heart Rate',
  SleepSession: 'Sleep',
  ExerciseSession: 'Exercise',
  ActiveCaloriesBurned: 'Active Calories',
  TotalCaloriesBurned: 'Total Calories',
};

export default function HealthConnectScreen() {
  const styles = useShapeStyles(makeStyles);
  const [hcStatus, setHcStatus] = useState('loading'); // 'loading' | 'ready' | 'unavailable' | 'denied' | 'error'
  const [hcData, setHcData] = useState(null);
  const [weeklyData, setWeeklyData] = useState(null);
  const [grantedPermissions, setGrantedPermissions] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const inFlightRef = useRef(false);

  const hasPerm = useCallback(
    (recordType) => grantedPermissions.some((p) => p.recordType === recordType),
    [grantedPermissions]
  );

  const loadAllData = useCallback(async (silent = false) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    if (!silent) setHcStatus('loading');

    try {
      const [steps, heartRate, sleep, exercise, calories, weekly, granted] = await Promise.all([
        getTodaySteps(),
        getTodayHeartRate(),
        getTodaySleep(),
        getTodayExercise(),
        getTodayActiveCalories(),
        getWeeklyHealthSummary(),
        getHealthPermissions(),
      ]);
      setGrantedPermissions(granted ?? []);
      setHcData({ steps, heartRate, sleep, exercise, calories });
      setWeeklyData(weekly);
      setLastSyncedAt(new Date().toISOString());
      setHcStatus('ready');
    } catch {
      if (!silent) setHcStatus('error');
    } finally {
      inFlightRef.current = false;
      setRefreshing(false);
    }
  }, []);

  const initAndAutoConnect = useCallback(async () => {
    setHcStatus('loading');
    try {
      const status = await getHealthConnectStatus();
      if (status !== 3) {
        setHcStatus('unavailable');
        return;
      }
      const available = await initializeHealthConnect();
      if (!available) {
        setHcStatus('unavailable');
        return;
      }

      let granted = await getHealthPermissions();
      if (!granted || granted.length === 0) {
        await requestHealthPermissions();
        granted = await getHealthPermissions();
      }
      setGrantedPermissions(granted ?? []);

      if (!granted || granted.length === 0) {
        setHcStatus('denied');
        return;
      }

      await loadAllData();
    } catch {
      setHcStatus('error');
    }
  }, [loadAllData]);

  useEffect(() => {
    initAndAutoConnect();
  }, [initAndAutoConnect]);

  // Auto-refresh every 5 seconds while screen is active
  useEffect(() => {
    if (hcStatus !== 'ready') return;
    let intervalId = null;

    const startPolling = () => {
      if (intervalId) clearInterval(intervalId);
      intervalId = setInterval(() => {
        loadAllData(true);
      }, 5000);
    };

    const stopPolling = () => {
      if (intervalId) {
        clearInterval(intervalId);
        intervalId = null;
      }
    };

    if (AppState.currentState === 'active') {
      startPolling();
    }

    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        loadAllData(true);
        startPolling();
      } else {
        stopPolling();
      }
    });

    return () => {
      stopPolling();
      subscription.remove();
    };
  }, [hcStatus, loadAllData]);

  const handleRequestMissingPerms = async () => {
    await requestHealthPermissions();
    await loadAllData();
  };

  const onRefresh = () => {
    setRefreshing(true);
    loadAllData(true);
  };

  const missingPermissions = HC_PERMISSIONS.filter((p) => !hasPerm(p.recordType));

  const renderSleepStageBar = (stages) => {
    if (!stages) return null;
    const total = stages.deepMin + stages.lightMin + stages.remMin + stages.awakeMin;
    if (total <= 0) return null;

    const segments = [
      { key: 'Deep', min: stages.deepMin, color: COLORS.accent },
      { key: 'REM', min: stages.remMin, color: COLORS.warning },
      { key: 'Light', min: stages.lightMin, color: COLORS.primaryDark },
      { key: 'Awake', min: stages.awakeMin, color: COLORS.surfaceBorder },
    ].filter((s) => s.min > 0);

    return (
      <View style={styles.sleepStageSection}>
        <View style={styles.stageBar}>
          {segments.map((seg) => (
            <View
              key={seg.key}
              style={[
                styles.stageBarSegment,
                {
                  flex: seg.min / total,
                  backgroundColor: seg.color,
                },
              ]}
            />
          ))}
        </View>
        <View style={styles.sleepStagesRow}>
          {segments.map((seg) => (
            <View key={seg.key} style={styles.stagePill}>
              <View style={[styles.stageDot, { backgroundColor: seg.color }]} />
              <Text style={styles.sleepStagePillText}>
                {seg.key} {formatDurationHoursMinutes(seg.min)} ({Math.round((seg.min / total) * 100)}%)
              </Text>
            </View>
          ))}
        </View>
      </View>
    );
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={COLORS.accent}
          colors={[COLORS.accent]}
        />
      }
    >
      {/* Status Banner */}
      <SystemPanel glowColor={COLORS.accent}>
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <MaterialCommunityIcons name="heart-pulse" size={20} color={COLORS.accent} />
            <View>
              <Text style={styles.headerTitle}>HEALTH CONNECT</Text>
              <Text style={styles.headerSub}>
                {lastSyncedAt
                  ? `Synced • ${formatTimeAgo(lastSyncedAt)}`
                  : 'Automatic Health Sync'}
              </Text>
            </View>
          </View>
          {hcStatus === 'ready' && (
            <TouchableOpacity onPress={() => loadAllData(true)} style={styles.refreshBtn}>
              <MaterialCommunityIcons name="refresh" size={18} color={COLORS.accent} />
            </TouchableOpacity>
          )}
        </View>

        {hcStatus === 'loading' && (
          <Text style={styles.statusText}>Syncing Health Connect data…</Text>
        )}

        {hcStatus === 'unavailable' && (
          <Text style={styles.statusText}>
            Health Connect is not available on this device.
          </Text>
        )}

        {(hcStatus === 'denied' || hcStatus === 'error') && (
          <View style={styles.retryRow}>
            <Text style={styles.statusText}>
              {hcStatus === 'denied'
                ? 'Health Connect permissions were not granted.'
                : 'Could not load Health Connect data.'}
            </Text>
            <TouchableOpacity style={styles.retryBtn} onPress={initAndAutoConnect}>
              <MaterialCommunityIcons name="refresh" size={16} color={COLORS.accent} />
              <Text style={styles.retryBtnText}>Retry Sync</Text>
            </TouchableOpacity>
          </View>
        )}
      </SystemPanel>

      {hcStatus === 'ready' && hcData && (
        <>
          {/* 1. Today's Overview Grid */}
          <View style={styles.overviewGrid}>
            <View style={styles.overviewRow}>
              <View style={styles.overviewCell}>
                <View style={styles.cellHeader}>
                  <MaterialCommunityIcons name="walk" size={16} color={COLORS.accent} />
                  <Text style={styles.cellLabel}>STEPS</Text>
                </View>
                <Text style={styles.cellValue}>
                  {hcData.steps?.count != null ? hcData.steps.count.toLocaleString() : '—'}
                </Text>
                <Text style={styles.cellSub}>
                  {hcData.steps?.count != null
                    ? `${Math.round((hcData.steps.count / DEFAULT_DAILY_STEP_TARGET) * 100)}% of 10k`
                    : 'No step data'}
                </Text>
              </View>

              <View style={styles.overviewCell}>
                <View style={styles.cellHeader}>
                  <MaterialCommunityIcons name="heart-pulse" size={16} color={COLORS.accent} />
                  <Text style={styles.cellLabel}>HEART RATE</Text>
                </View>
                <Text style={styles.cellValue}>
                  {hcData.heartRate?.latest != null ? `${hcData.heartRate.latest} bpm` : '—'}
                </Text>
                <Text style={styles.cellSub}>
                  {hcData.heartRate?.avg != null
                    ? `Avg ${hcData.heartRate.avg} bpm`
                    : 'No readings'}
                </Text>
              </View>
            </View>

            <View style={styles.overviewRow}>
              <View style={styles.overviewCell}>
                <View style={styles.cellHeader}>
                  <MaterialCommunityIcons name="moon-waning-crescent" size={16} color={COLORS.accent} />
                  <Text style={styles.cellLabel}>SLEEP</Text>
                </View>
                <Text style={styles.cellValue}>
                  {hcData.sleep?.totalMinutes != null
                    ? formatDurationHoursMinutes(hcData.sleep.totalMinutes)
                    : '—'}
                </Text>
                <Text style={styles.cellSub}>
                  {hcData.sleep?.sessionsCount > 0
                    ? `${hcData.sleep.sessionsCount} session${hcData.sleep.sessionsCount > 1 ? 's' : ''}`
                    : 'No sleep data'}
                </Text>
              </View>

              <View style={styles.overviewCell}>
                <View style={styles.cellHeader}>
                  <MaterialCommunityIcons name="fire" size={16} color={COLORS.accent} />
                  <Text style={styles.cellLabel}>
                    {hcData.calories?.isTotalFallback ? 'TOTAL ENERGY' : 'ACTIVE ENERGY'}
                  </Text>
                </View>
                <Text style={styles.cellValue}>
                  {hcData.calories?.calories != null
                    ? `${Math.round(hcData.calories.calories)} kcal`
                    : '—'}
                </Text>
                <Text style={styles.cellSub}>
                  {hcData.calories?.recordCount > 0
                    ? `${hcData.calories.recordCount} entries${hcData.calories.isTotalFallback ? ' (total)' : ''}`
                    : 'No active data'}
                </Text>
              </View>
            </View>
          </View>

          {/* 2. 7-Day Summary */}
          {weeklyData && (
            <SystemPanel style={styles.sectionPanel}>
              <View style={styles.sectionHeader}>
                <MaterialCommunityIcons name="calendar-week" size={18} color={COLORS.accent} />
                <Text style={styles.sectionTitle}>7-DAY SUMMARY</Text>
              </View>
              <View style={styles.weeklyGrid}>
                <View style={styles.weeklyItem}>
                  <Text style={styles.weeklyLabel}>AVG STEPS</Text>
                  <Text style={styles.weeklyValue}>
                    {weeklyData.avgSteps != null ? weeklyData.avgSteps.toLocaleString() : '—'}
                  </Text>
                </View>
                <View style={styles.weeklyItem}>
                  <Text style={styles.weeklyLabel}>AVG SLEEP</Text>
                  <Text style={styles.weeklyValue}>
                    {weeklyData.avgSleepMinutes != null
                      ? formatDurationHoursMinutes(weeklyData.avgSleepMinutes)
                      : '—'}
                  </Text>
                </View>
                <View style={styles.weeklyItem}>
                  <Text style={styles.weeklyLabel}>WORKOUTS</Text>
                  <Text style={styles.weeklyValue}>
                    {weeklyData.exerciseCount} ({weeklyData.exerciseMinutes}m)
                  </Text>
                </View>
                <View style={styles.weeklyItem}>
                  <Text style={styles.weeklyLabel}>AVG ENERGY</Text>
                  <Text style={styles.weeklyValue}>
                    {weeklyData.avgCalories != null ? `${weeklyData.avgCalories} kcal` : '—'}
                  </Text>
                </View>
              </View>
            </SystemPanel>
          )}

          {/* 3. Steps Detail */}
          <SystemPanel style={styles.sectionPanel}>
            <View style={styles.cardHeader}>
              <View style={styles.cardTitleGroup}>
                <MaterialCommunityIcons name="walk" size={18} color={COLORS.accent} />
                <Text style={styles.sectionTitle}>STEPS</Text>
              </View>
              {hcData.steps?.lastUpdated && (
                <Text style={styles.freshness}>Updated • {formatTimeAgo(hcData.steps.lastUpdated)}</Text>
              )}
            </View>
            {!hasPerm('Steps') ? (
              <Text style={styles.permText}>Steps permission required</Text>
            ) : hcData.steps?.count == null ? (
              <Text style={styles.noDataText}>No step data recorded today</Text>
            ) : (
              <View style={styles.cardBody}>
                <View style={styles.mainRow}>
                  <Text style={styles.primaryNumber}>{hcData.steps.count.toLocaleString()}</Text>
                  <Text style={styles.targetPercent}>
                    {Math.round((hcData.steps.count / DEFAULT_DAILY_STEP_TARGET) * 100)}% of 10k target
                  </Text>
                </View>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${Math.min(100, Math.round((hcData.steps.count / DEFAULT_DAILY_STEP_TARGET) * 100))}%`,
                      },
                    ]}
                  />
                </View>
                <View style={styles.metaRow}>
                  <Text style={styles.metaText}>
                    {hcData.steps.count >= DEFAULT_DAILY_STEP_TARGET
                      ? 'Daily target reached'
                      : `${(DEFAULT_DAILY_STEP_TARGET - hcData.steps.count).toLocaleString()} steps remaining`}
                  </Text>
                  {weeklyData?.totalSteps != null && (
                    <Text style={styles.metaText}>
                      7d total: {weeklyData.totalSteps.toLocaleString()}
                    </Text>
                  )}
                </View>
              </View>
            )}
          </SystemPanel>

          {/* 4. Heart Rate Detail */}
          <SystemPanel style={styles.sectionPanel}>
            <View style={styles.cardHeader}>
              <View style={styles.cardTitleGroup}>
                <MaterialCommunityIcons name="heart-pulse" size={18} color={COLORS.accent} />
                <Text style={styles.sectionTitle}>HEART RATE</Text>
              </View>
              {hcData.heartRate?.latestTime && (
                <Text style={styles.freshness}>
                  Latest • {formatTimeAgo(hcData.heartRate.latestTime)}
                </Text>
              )}
            </View>
            {!hasPerm('HeartRate') ? (
              <Text style={styles.permText}>Heart rate permission required</Text>
            ) : hcData.heartRate?.latest == null ? (
              <Text style={styles.noDataText}>No heart rate readings today</Text>
            ) : (
              <View style={styles.cardBody}>
                <View style={styles.hrStatsRow}>
                  <View style={styles.hrStatBox}>
                    <Text style={styles.subLabel}>LATEST</Text>
                    <Text style={styles.hrStatValue}>{hcData.heartRate.latest} bpm</Text>
                  </View>
                  <View style={styles.hrStatBox}>
                    <Text style={styles.subLabel}>MIN</Text>
                    <Text style={styles.hrStatValue}>{hcData.heartRate.min} bpm</Text>
                    {hcData.heartRate.minTime && (
                      <Text style={styles.hrStatTime}>{formatTime(hcData.heartRate.minTime)}</Text>
                    )}
                  </View>
                  <View style={styles.hrStatBox}>
                    <Text style={styles.subLabel}>AVG</Text>
                    <Text style={styles.hrStatValue}>{hcData.heartRate.avg} bpm</Text>
                    <Text style={styles.hrStatTime}>{hcData.heartRate.count} samples</Text>
                  </View>
                  <View style={styles.hrStatBox}>
                    <Text style={styles.subLabel}>MAX</Text>
                    <Text style={styles.hrStatValue}>{hcData.heartRate.max} bpm</Text>
                    {hcData.heartRate.maxTime && (
                      <Text style={styles.hrStatTime}>{formatTime(hcData.heartRate.maxTime)}</Text>
                    )}
                  </View>
                </View>

                {hcData.heartRate.recentSamples?.length > 1 && (
                  <View style={styles.recentSamplesSection}>
                    <Text style={styles.subLabel}>RECENT READINGS</Text>
                    <View style={styles.samplesGrid}>
                      {hcData.heartRate.recentSamples.map((s, idx) => (
                        <View key={`${s.time}-${idx}`} style={styles.sampleChip}>
                          <Text style={styles.sampleBpm}>{s.bpm} bpm</Text>
                          <Text style={styles.sampleTime}>{formatTime(s.time)}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}
              </View>
            )}
          </SystemPanel>

          {/* 5. Sleep Detail */}
          <SystemPanel style={styles.sectionPanel}>
            <View style={styles.cardHeader}>
              <View style={styles.cardTitleGroup}>
                <MaterialCommunityIcons name="moon-waning-crescent" size={18} color={COLORS.accent} />
                <Text style={styles.sectionTitle}>SLEEP</Text>
              </View>
              {hcData.sleep?.lastUpdated && (
                <Text style={styles.freshness}>Synced • {formatTime(hcData.sleep.lastUpdated)}</Text>
              )}
            </View>
            {!hasPerm('SleepSession') ? (
              <Text style={styles.permText}>Sleep permission required</Text>
            ) : hcData.sleep?.totalMinutes == null ? (
              <Text style={styles.noDataText}>No sleep data recorded</Text>
            ) : (
              <View style={styles.cardBody}>
                <View style={styles.mainRow}>
                  <Text style={styles.primaryNumber}>
                    {formatDurationHoursMinutes(hcData.sleep.totalMinutes)}
                  </Text>
                  <Text style={styles.targetPercent}>
                    {hcData.sleep.sessionsCount} session{hcData.sleep.sessionsCount > 1 ? 's' : ''}
                  </Text>
                </View>
                {hcData.sleep.startTime && hcData.sleep.endTime && (
                  <Text style={styles.metaText}>
                    Window: {formatTime(hcData.sleep.startTime)} → {formatTime(hcData.sleep.endTime)}
                  </Text>
                )}
                {renderSleepStageBar(hcData.sleep.stages)}
              </View>
            )}
          </SystemPanel>

          {/* 6. Exercise Sessions Detail */}
          <SystemPanel style={styles.sectionPanel}>
            <View style={styles.cardHeader}>
              <View style={styles.cardTitleGroup}>
                <MaterialCommunityIcons name="dumbbell" size={18} color={COLORS.accent} />
                <Text style={styles.sectionTitle}>EXERCISE SESSIONS</Text>
              </View>
              {hcData.exercise?.hasRecords && (
                <Text style={styles.freshness}>
                  {hcData.exercise.totalMinutes} min today
                </Text>
              )}
            </View>
            {!hasPerm('ExerciseSession') ? (
              <Text style={styles.permText}>Exercise permission required</Text>
            ) : !hcData.exercise?.hasRecords ? (
              <Text style={styles.noDataText}>No workout sessions recorded today</Text>
            ) : (
              <View style={styles.sessionsList}>
                {hcData.exercise.sessions.map((sess, idx) => (
                  <View key={`${sess.startTime}-${idx}`} style={styles.sessionCard}>
                    <View style={styles.sessionTop}>
                      <Text style={styles.sessionName}>{sess.name}</Text>
                      <Text style={styles.sessionDuration}>{sess.durationMinutes} min</Text>
                    </View>
                    <Text style={styles.sessionTime}>
                      {formatTime(sess.startTime)} – {formatTime(sess.endTime)}
                    </Text>
                    {sess.notes ? <Text style={styles.sessionNotes}>{sess.notes}</Text> : null}
                  </View>
                ))}
              </View>
            )}
          </SystemPanel>

          {/* 7. Active Energy Detail */}
          <SystemPanel style={styles.sectionPanel}>
            <View style={styles.cardHeader}>
              <View style={styles.cardTitleGroup}>
                <MaterialCommunityIcons name="fire" size={18} color={COLORS.accent} />
                <Text style={styles.sectionTitle}>ACTIVE ENERGY</Text>
              </View>
              {hcData.calories?.lastUpdated && (
                <Text style={styles.freshness}>
                  Updated • {formatTimeAgo(hcData.calories.lastUpdated)}
                </Text>
              )}
            </View>
            {!hasPerm('ActiveCaloriesBurned') && !hasPerm('TotalCaloriesBurned') ? (
              <Text style={styles.permText}>Calories permission required</Text>
            ) : hcData.calories?.calories == null ? (
              <Text style={styles.noDataText}>No energy data recorded today</Text>
            ) : (
              <View style={styles.cardBody}>
                <View style={styles.mainRow}>
                  <Text style={styles.primaryNumber}>
                    {Math.round(hcData.calories.calories)} kcal
                  </Text>
                  <Text style={styles.targetPercent}>
                    {hcData.calories.recordCount} record{hcData.calories.recordCount === 1 ? '' : 's'}
                    {hcData.calories.isTotalFallback ? ' (total)' : ''}
                  </Text>
                </View>
                {weeklyData?.avgCalories != null && (
                  <Text style={styles.metaText}>
                    7-day daily average: {weeklyData.avgCalories} kcal
                  </Text>
                )}
              </View>
            )}
          </SystemPanel>

          {/* 8. Permissions */}
          <SystemPanel style={styles.sectionPanel}>
            <View style={styles.cardHeader}>
              <View style={styles.cardTitleGroup}>
                <MaterialCommunityIcons name="shield-check-outline" size={18} color={COLORS.accent} />
                <Text style={styles.sectionTitle}>PERMISSIONS</Text>
              </View>
              <Text style={styles.freshness}>
                {grantedPermissions.length}/{HC_PERMISSIONS.length} granted
              </Text>
            </View>
            <View style={styles.permsRow}>
              {HC_PERMISSIONS.map((perm) => {
                const isGranted = hasPerm(perm.recordType);
                return (
                  <View
                    key={perm.recordType}
                    style={[styles.permChip, isGranted ? styles.permChipGranted : styles.permChipMissing]}
                  >
                    <MaterialCommunityIcons
                      name={isGranted ? 'check-circle-outline' : 'alert-circle-outline'}
                      size={14}
                      color={isGranted ? COLORS.accent : COLORS.textMuted}
                    />
                    <Text style={[styles.permChipText, isGranted && styles.permChipTextGranted]}>
                      {PERM_LABELS[perm.recordType] || perm.recordType}
                    </Text>
                  </View>
                );
              })}
            </View>
            {missingPermissions.length > 0 && (
              <TouchableOpacity style={styles.grantMissingBtn} onPress={handleRequestMissingPerms}>
                <Text style={styles.grantMissingText}>Grant Missing Permissions</Text>
              </TouchableOpacity>
            )}
          </SystemPanel>
        </>
      )}
    </ScrollView>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: COLORS.background,
    },
    content: {
      padding: SPACING.base,
      paddingBottom: SPACING.xxxl,
      gap: SPACING.md,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    headerTitle: {
      fontFamily: FONTS.heading,
      fontSize: FONT_SIZES.md,
      color: COLORS.textPrimary,
      letterSpacing: 1.5,
    },
    headerSub: {
      fontFamily: FONTS.body,
      fontSize: FONT_SIZES.xs,
      color: COLORS.textSecondary,
      marginTop: 2,
    },
    refreshBtn: {
      padding: SPACING.xs,
      borderRadius: BORDER_RADIUS.sm,
      backgroundColor: COLORS.accentGlow,
      borderWidth: 1,
      borderColor: COLORS.accentDark,
    },
    statusText: {
      fontFamily: FONTS.body,
      fontSize: FONT_SIZES.sm,
      color: COLORS.textSecondary,
      marginTop: SPACING.sm,
    },
    retryRow: {
      marginTop: SPACING.sm,
      gap: SPACING.sm,
    },
    retryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: SPACING.xs,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.xs,
      borderRadius: BORDER_RADIUS.sm,
      backgroundColor: COLORS.accentGlow,
      borderWidth: 1,
      borderColor: COLORS.accentDark,
    },
    retryBtnText: {
      fontFamily: FONTS.bodySemiBold,
      fontSize: FONT_SIZES.sm,
      color: COLORS.accent,
    },
    overviewGrid: {
      gap: SPACING.sm,
    },
    overviewRow: {
      flexDirection: 'row',
      gap: SPACING.sm,
    },
    overviewCell: {
      flex: 1,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.surfaceBorder,
      borderRadius: BORDER_RADIUS.md,
      padding: SPACING.md,
    },
    cellHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      marginBottom: SPACING.xs,
    },
    cellLabel: {
      fontFamily: FONTS.bodySemiBold,
      fontSize: FONT_SIZES.xs,
      color: COLORS.textSecondary,
      letterSpacing: 1,
    },
    cellValue: {
      fontFamily: FONTS.heading,
      fontSize: FONT_SIZES.xl,
      color: COLORS.textPrimary,
    },
    cellSub: {
      fontFamily: FONTS.body,
      fontSize: FONT_SIZES.xs,
      color: COLORS.textMuted,
      marginTop: 2,
    },
    sectionPanel: {
      gap: SPACING.sm,
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      marginBottom: SPACING.xs,
    },
    sectionTitle: {
      fontFamily: FONTS.heading,
      fontSize: FONT_SIZES.sm,
      color: COLORS.textPrimary,
      letterSpacing: 1.2,
    },
    weeklyGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.sm,
    },
    weeklyItem: {
      width: '47%',
      backgroundColor: COLORS.surfaceLight,
      borderRadius: BORDER_RADIUS.sm,
      padding: SPACING.sm,
      borderWidth: 1,
      borderColor: COLORS.surfaceBorder,
    },
    weeklyLabel: {
      fontFamily: FONTS.bodySemiBold,
      fontSize: FONT_SIZES.xs,
      color: COLORS.textMuted,
      letterSpacing: 0.8,
    },
    weeklyValue: {
      fontFamily: FONTS.bodySemiBold,
      fontSize: FONT_SIZES.base,
      color: COLORS.accent,
      marginTop: 2,
    },
    cardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: SPACING.xs,
    },
    cardTitleGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
    },
    freshness: {
      fontFamily: FONTS.body,
      fontSize: FONT_SIZES.xs,
      color: COLORS.textMuted,
    },
    permText: {
      fontFamily: FONTS.body,
      fontSize: FONT_SIZES.sm,
      color: COLORS.warning,
    },
    noDataText: {
      fontFamily: FONTS.body,
      fontSize: FONT_SIZES.sm,
      color: COLORS.textMuted,
    },
    cardBody: {
      gap: SPACING.xs,
    },
    mainRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
    },
    primaryNumber: {
      fontFamily: FONTS.heading,
      fontSize: FONT_SIZES.xxl,
      color: COLORS.textPrimary,
    },
    targetPercent: {
      fontFamily: FONTS.bodySemiBold,
      fontSize: FONT_SIZES.sm,
      color: COLORS.accent,
    },
    progressTrack: {
      height: 6,
      backgroundColor: COLORS.surfaceLight,
      borderRadius: BORDER_RADIUS.round,
      overflow: 'hidden',
      marginVertical: SPACING.xs,
    },
    progressFill: {
      height: '100%',
      backgroundColor: COLORS.accent,
      borderRadius: BORDER_RADIUS.round,
    },
    metaRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    metaText: {
      fontFamily: FONTS.body,
      fontSize: FONT_SIZES.xs,
      color: COLORS.textSecondary,
    },
    hrStatsRow: {
      flexDirection: 'row',
      gap: SPACING.xs,
    },
    hrStatBox: {
      flex: 1,
      backgroundColor: COLORS.surfaceLight,
      borderRadius: BORDER_RADIUS.sm,
      padding: SPACING.sm,
      borderWidth: 1,
      borderColor: COLORS.surfaceBorder,
    },
    subLabel: {
      fontFamily: FONTS.bodySemiBold,
      fontSize: FONT_SIZES.xs,
      color: COLORS.textMuted,
      letterSpacing: 0.8,
    },
    hrStatValue: {
      fontFamily: FONTS.bodySemiBold,
      fontSize: FONT_SIZES.md,
      color: COLORS.textPrimary,
      marginTop: 2,
    },
    hrStatTime: {
      fontFamily: FONTS.body,
      fontSize: FONT_SIZES.xs,
      color: COLORS.textSecondary,
      marginTop: 2,
    },
    recentSamplesSection: {
      marginTop: SPACING.sm,
      gap: SPACING.xs,
    },
    samplesGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.xs,
    },
    sampleChip: {
      backgroundColor: COLORS.surfaceLight,
      borderColor: COLORS.surfaceBorder,
      borderWidth: 1,
      borderRadius: BORDER_RADIUS.sm,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
    },
    sampleBpm: {
      fontFamily: FONTS.bodySemiBold,
      fontSize: FONT_SIZES.xs,
      color: COLORS.accent,
    },
    sampleTime: {
      fontFamily: FONTS.body,
      fontSize: FONT_SIZES.xs,
      color: COLORS.textMuted,
    },
    sleepStageSection: {
      marginTop: SPACING.xs,
      gap: SPACING.sm,
    },
    stageBar: {
      flexDirection: 'row',
      height: 8,
      borderRadius: BORDER_RADIUS.round,
      overflow: 'hidden',
      gap: 2,
    },
    stageBarSegment: {
      height: '100%',
    },
    sleepStagesRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.xs,
    },
    stagePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: COLORS.surfaceLight,
      borderWidth: 1,
      borderColor: COLORS.surfaceBorder,
      borderRadius: BORDER_RADIUS.sm,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
    },
    stageDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    sleepStagePillText: {
      fontFamily: FONTS.body,
      fontSize: FONT_SIZES.xs,
      color: COLORS.textSecondary,
    },
    sessionsList: {
      gap: SPACING.xs,
    },
    sessionCard: {
      backgroundColor: COLORS.surfaceLight,
      borderColor: COLORS.surfaceBorder,
      borderWidth: 1,
      borderRadius: BORDER_RADIUS.sm,
      padding: SPACING.sm,
      gap: 2,
    },
    sessionTop: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    sessionName: {
      fontFamily: FONTS.bodySemiBold,
      fontSize: FONT_SIZES.md,
      color: COLORS.textPrimary,
    },
    sessionDuration: {
      fontFamily: FONTS.bodySemiBold,
      fontSize: FONT_SIZES.sm,
      color: COLORS.accent,
    },
    sessionTime: {
      fontFamily: FONTS.body,
      fontSize: FONT_SIZES.xs,
      color: COLORS.textSecondary,
    },
    sessionNotes: {
      fontFamily: FONTS.body,
      fontSize: FONT_SIZES.xs,
      color: COLORS.textMuted,
      marginTop: 2,
    },
    permsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.xs,
    },
    permChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
      borderRadius: BORDER_RADIUS.sm,
      borderWidth: 1,
    },
    permChipGranted: {
      backgroundColor: COLORS.accentGlow,
      borderColor: COLORS.accentDark,
    },
    permChipMissing: {
      backgroundColor: COLORS.surfaceLight,
      borderColor: COLORS.surfaceBorder,
    },
    permChipText: {
      fontFamily: FONTS.body,
      fontSize: FONT_SIZES.xs,
      color: COLORS.textMuted,
    },
    permChipTextGranted: {
      color: COLORS.accent,
      fontFamily: FONTS.bodySemiBold,
    },
    grantMissingBtn: {
      marginTop: SPACING.xs,
      alignSelf: 'flex-start',
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.xs,
      borderRadius: BORDER_RADIUS.sm,
      backgroundColor: COLORS.accentGlow,
      borderWidth: 1,
      borderColor: COLORS.accentDark,
    },
    grantMissingText: {
      fontFamily: FONTS.bodySemiBold,
      fontSize: FONT_SIZES.sm,
      color: COLORS.accent,
    },
  });
