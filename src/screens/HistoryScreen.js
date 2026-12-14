import React, { useState, useCallback, useMemo } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet } from 'react-native';

// Third-party
import Svg, {
  Rect, Defs,
  LinearGradient as SvgGradient, Stop,
  Line, Text as SvgText,
} from 'react-native-svg';
import Animated, { FadeInUp } from 'react-native-reanimated';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import PropTypes from 'prop-types';

// App config & utilities
import { COLORS, STAT_COLORS, FONTS, FONT_SIZES, SPACING, BORDER_RADIUS } from '../theme';
import { usePlayer } from '../store/PlayerContext';
import useShapeStyles from '../utils/useShapeStyles';
import { toLocalDateString } from '../utils/quests';
import { getWorkoutHistory } from '../db';

// Components
import SystemPanel from '../components/SystemPanel';

// ─── Count-Up Animated Number ─────────────────────────────────────────────────
// Pure JS requestAnimationFrame count-up. No Reanimated, no cross-thread calls.
// ease-out-cubic easing applied manually to elapsed/duration progress.
function CountUpText({ target, delay = 0, style }) {
  const [displayed, setDisplayed] = useState(0);

  React.useEffect(() => {
    let frame;
    const startTime = Date.now() + delay;
    const duration = 800;

    const tick = () => {
      const now = Date.now();
      if (now < startTime) {
        frame = requestAnimationFrame(tick);
        return;
      }
      const elapsed = now - startTime;
      const t = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - t, 3); // ease-out-cubic
      setDisplayed(Math.round(target * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, delay]);

  return <Text style={style}>{displayed}</Text>;
}

// ─── XP Per-Day Bar Chart ─────────────────────────────────────────────────────
const CHART_DAYS = 14;
const BAR_CHART_HEIGHT = 120;
const BAR_RADIUS = 3;

function getWorkoutLocalDate(workout) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(workout.date || '')) {
    const [year, month, day] = workout.date.split('-').map(Number);
    return new Date(year, month - 1, day);
  }
  const timestamp = Number(workout.startTime);
  return Number.isFinite(timestamp) && timestamp > 0 ? new Date(timestamp) : null;
}

function getChartEndDate(workoutHistory) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const firstVisibleDay = new Date(today);
  firstVisibleDay.setDate(firstVisibleDay.getDate() - CHART_DAYS + 1);
  const hasRecentWorkouts = workoutHistory.some((workout) => {
    const date = getWorkoutLocalDate(workout);
    return date && date >= firstVisibleDay && date <= today;
  });
  if (hasRecentWorkouts) return today;

  const latestWorkoutDate = workoutHistory.reduce((latest, workout) => {
    const date = getWorkoutLocalDate(workout);
    if (!date) return latest;
    date.setHours(0, 0, 0, 0);
    return !latest || date > latest ? date : latest;
  }, null);
  return latestWorkoutDate || today;
}

/**
 * SVG bar chart showing XP earned per day for the last 14 days.
 * Purple gradient bars match the Shadow Army theme; today is highlighted in gold.
 * @param { Array<{ date: string, xpEarned: number }> } workoutHistory - Workout entries with date and XP
 */
const XPBarChart = React.memo(function XPBarChart({ workoutHistory }) {
  const chartStyles = useShapeStyles(makeChartStyles);
  // Build daily XP map for the last CHART_DAYS days
  const { dailyData, maxXP, totalXP } = useMemo(() => {
    const map = {};
    // Aggregate XP per date
    workoutHistory.forEach(w => {
      const workoutDate = getWorkoutLocalDate(w);
      if (!workoutDate) return;
      const date = toLocalDateString(workoutDate);
      map[date] = (map[date] || 0) + (w.xpEarned || 0);
    });

    // Build array for last N days (oldest → newest)
    const days = [];
    const periodEnd = getChartEndDate(workoutHistory);
    for (let i = CHART_DAYS - 1; i >= 0; i--) {
      const d = new Date(periodEnd);
      d.setDate(d.getDate() - i);
      const dateStr = toLocalDateString(d);
      const dayLabel = d.toLocaleDateString('en-US', { weekday: 'narrow' }); // M, T, W…
      const xp = map[dateStr] || 0;
      days.push({ dateStr, dayLabel, xp, isToday: dateStr === toLocalDateString(new Date()) });
    }

    const max = Math.max(...days.map(d => d.xp), 1);
    const total = days.reduce((s, d) => s + d.xp, 0);
    return { dailyData: days, maxXP: max, totalXP: total };
  }, [workoutHistory]);

  // Average XP per active day (days with > 0 XP)
  const activeDays = dailyData.filter(d => d.xp > 0).length;
  const avgXP = activeDays > 0 ? Math.round(totalXP / activeDays) : 0;

  const SVG_WIDTH = 300;
  const barGap = 3;
  const barWidth = (SVG_WIDTH - barGap * (CHART_DAYS - 1)) / CHART_DAYS;
  const minBarHeight = 3; // show a tiny mark for zero-XP days

  return (
    <View style={chartStyles.container}>
      {/* Header */}
      <View style={chartStyles.headerRow}>
        <View style={chartStyles.headerLeft}>
          <MaterialCommunityIcons name="chart-bar" size={14} color={COLORS.accent} />
          <Text style={chartStyles.title}>XP PER DAY</Text>
        </View>
        <View style={chartStyles.headerRight}>
          <Text style={chartStyles.avgLabel}>AVG </Text>
          <Text style={chartStyles.avgValue}>{avgXP} XP</Text>
        </View>
      </View>

      {/* SVG Bar Chart */}
      <View style={chartStyles.svgWrap}>
        <Svg
          width="100%"
          height={BAR_CHART_HEIGHT}
          viewBox={`0 0 ${SVG_WIDTH} ${BAR_CHART_HEIGHT}`}
          preserveAspectRatio="none"
        >
          <Defs>
            <SvgGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={COLORS.accent} stopOpacity="1" />
              <Stop offset="100%" stopColor={COLORS.accentDark} stopOpacity="0.7" />
            </SvgGradient>
            <SvgGradient id="barGradToday" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={COLORS.accent} stopOpacity="1" />
              <Stop offset="100%" stopColor={COLORS.accentDark} stopOpacity="0.8" />
            </SvgGradient>
          </Defs>

          {/* Bars */}
          {dailyData.map((day, i) => {
            const barH = day.xp > 0
              ? Math.max((day.xp / maxXP) * (BAR_CHART_HEIGHT - 20), minBarHeight)
              : minBarHeight;
            const x = i * (barWidth + barGap);
            const y = BAR_CHART_HEIGHT - barH;

            return (
              <React.Fragment key={day.dateStr}>
                <Rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={barH}
                  rx={BAR_RADIUS}
                  ry={BAR_RADIUS}
                  fill={day.isToday ? 'url(#barGradToday)' : (day.xp > 0 ? 'url(#barGrad)' : COLORS.surfaceLight)}
                  opacity={day.xp > 0 ? 1 : 0.4}
                />
                {/* XP label on top of bar for high-XP days */}
                {day.xp > 0 && (
                  <SvgText
                    x={x + barWidth / 2}
                    y={y - 3}
                    fontSize="8"
                    fill={COLORS.textMuted}
                    textAnchor="middle"
                    fontFamily="Outfit_400Regular"
                  >
                    {day.xp}
                  </SvgText>
                )}
              </React.Fragment>
            );
          })}
        </Svg>
      </View>

      {/* Day labels */}
      <View style={chartStyles.dayLabelsRow}>
        {dailyData.map((day, i) => (
          <Text
            key={i}
            style={[
              chartStyles.dayLabel,
              day.isToday && chartStyles.dayLabelToday,
            ]}
          >
            {day.dayLabel}
          </Text>
        ))}
      </View>

      {/* Footer summary */}
      <View style={chartStyles.footerRow}>
        <Text style={chartStyles.footerLabel}>14-day period ending {dailyData[dailyData.length - 1]?.dateStr}</Text>
        <Text style={chartStyles.footerValue}>
          {totalXP} <Text style={chartStyles.footerUnit}>XP total</Text>
        </Text>
      </View>
    </View>
  );
});

const makeChartStyles = () => StyleSheet.create({
  container: {
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
    padding: SPACING.md,
    marginBottom: SPACING.lg,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  title: {
    fontFamily: FONTS.heading,
    fontSize: FONT_SIZES.xs,
    fontWeight: '700',
    color: COLORS.textSecondary,
    letterSpacing: 2,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  avgLabel: {
    fontFamily: FONTS.body,
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
  },
  avgValue: {
    fontFamily: FONTS.heading,
    fontSize: FONT_SIZES.sm,
    fontWeight: '700',
    color: COLORS.accent,
  },
  svgWrap: {
    height: BAR_CHART_HEIGHT,
  },
  dayLabelsRow: {
    flexDirection: 'row',
    marginTop: SPACING.xs,
  },
  dayLabel: {
    flex: 1,
    textAlign: 'center',
    fontFamily: FONTS.body,
    fontSize: 9,
    color: COLORS.textMuted,
  },
  dayLabelToday: {
    color: COLORS.accent,
    fontWeight: '700',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.sm,
    paddingTop: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.surfaceBorder,
  },
  footerLabel: {
    fontFamily: FONTS.body,
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
  },
  footerValue: {
    fontFamily: FONTS.heading,
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.accent,
  },
  footerUnit: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
    fontWeight: '400',
  },
});

XPBarChart.propTypes = {
  workoutHistory: PropTypes.arrayOf(
    PropTypes.shape({
      date: PropTypes.string.isRequired,
      xpEarned: PropTypes.number,
    })
  ).isRequired,
};

// ─── Workout Time Per-Day Bar Chart ───────────────────────────────────────────
const TIME_CHART_HEIGHT = 120;

/**
 * SVG bar chart showing workout duration per day for the last 14 days.
 * Green gradient bars; today is highlighted in gold.
 * @param { Array<{ date: string, duration: number }> } workoutHistory - Entries with date and duration (ms)
 */
const WorkoutTimeChart = React.memo(function WorkoutTimeChart({ workoutHistory }) {
  const timeChartStyles = useShapeStyles(makeTimeChartStyles);
  const { dailyData, maxMinutes, totalMinutes } = useMemo(() => {
    const map = {};
    workoutHistory.forEach(w => {
      const mins = Math.round((w.duration || 0) / 60000);
      const workoutDate = getWorkoutLocalDate(w);
      if (!workoutDate) return;
      const date = toLocalDateString(workoutDate);
      map[date] = (map[date] || 0) + mins;
    });

    const days = [];
    const periodEnd = getChartEndDate(workoutHistory);
    for (let i = CHART_DAYS - 1; i >= 0; i--) {
      const d = new Date(periodEnd);
      d.setDate(d.getDate() - i);
      const dateStr = toLocalDateString(d);
      const dayLabel = d.toLocaleDateString('en-US', { weekday: 'narrow' });
      const mins = map[dateStr] || 0;
      days.push({ dateStr, dayLabel, mins, isToday: dateStr === toLocalDateString(new Date()) });
    }

    const max = Math.max(...days.map(d => d.mins), 1);
    const total = days.reduce((s, d) => s + d.mins, 0);
    return { dailyData: days, maxMinutes: max, totalMinutes: total };
  }, [workoutHistory]);

  const activeDays = dailyData.filter(d => d.mins > 0).length;
  const avgMinutes = activeDays > 0 ? Math.round(totalMinutes / activeDays) : 0;

  const formatDur = (mins) => {
    if (mins < 60) return `${mins}m`;
    const h = Math.floor(mins / 60);
    return `${h}h ${mins % 60}m`;
  };

  const SVG_WIDTH = 300;
  const barGap = 3;
  const barWidth = (SVG_WIDTH - barGap * (CHART_DAYS - 1)) / CHART_DAYS;
  const minBarHeight = 3;

  return (
    <View style={timeChartStyles.container}>
      {/* Header */}
      <View style={timeChartStyles.headerRow}>
        <View style={timeChartStyles.headerLeft}>
          <MaterialCommunityIcons name="clock-outline" size={14} color={COLORS.success} />
          <Text style={timeChartStyles.title}>WORKOUT TIME</Text>
        </View>
        <View style={timeChartStyles.headerRight}>
          <Text style={timeChartStyles.avgLabel}>AVG </Text>
          <Text style={timeChartStyles.avgValue}>{formatDur(avgMinutes)}</Text>
        </View>
      </View>

      {/* SVG Bar Chart */}
      <View style={timeChartStyles.svgWrap}>
        <Svg
          width="100%"
          height={TIME_CHART_HEIGHT}
          viewBox={`0 0 ${SVG_WIDTH} ${TIME_CHART_HEIGHT}`}
          preserveAspectRatio="none"
        >
          <Defs>
            <SvgGradient id="timeBarGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={COLORS.success} stopOpacity="1" />
              <Stop offset="100%" stopColor="#065f46" stopOpacity="0.7" />
            </SvgGradient>
            <SvgGradient id="timeBarGradToday" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={COLORS.accent} stopOpacity="1" />
              <Stop offset="100%" stopColor={COLORS.accentDark} stopOpacity="0.8" />
            </SvgGradient>
          </Defs>

          {dailyData.map((day, i) => {
            const barH = day.mins > 0
              ? Math.max((day.mins / maxMinutes) * (TIME_CHART_HEIGHT - 20), minBarHeight)
              : minBarHeight;
            const x = i * (barWidth + barGap);
            const y = TIME_CHART_HEIGHT - barH;

            return (
              <React.Fragment key={day.dateStr}>
                <Rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={barH}
                  rx={BAR_RADIUS}
                  ry={BAR_RADIUS}
                  fill={day.isToday ? 'url(#timeBarGradToday)' : (day.mins > 0 ? 'url(#timeBarGrad)' : COLORS.surfaceLight)}
                  opacity={day.mins > 0 ? 1 : 0.4}
                />
                {day.mins > 0 && (
                  <SvgText
                    x={x + barWidth / 2}
                    y={y - 3}
                    fontSize="8"
                    fill={COLORS.textMuted}
                    textAnchor="middle"
                    fontFamily="Outfit_400Regular"
                  >
                    {formatDur(day.mins)}
                  </SvgText>
                )}
              </React.Fragment>
            );
          })}
        </Svg>
      </View>

      {/* Day labels */}
      <View style={timeChartStyles.dayLabelsRow}>
        {dailyData.map((day, i) => (
          <Text
            key={i}
            style={[
              timeChartStyles.dayLabel,
              day.isToday && timeChartStyles.dayLabelToday,
            ]}
          >
            {day.dayLabel}
          </Text>
        ))}
      </View>

      {/* Footer summary */}
      <View style={timeChartStyles.footerRow}>
        <Text style={timeChartStyles.footerLabel}>14-day period ending {dailyData[dailyData.length - 1]?.dateStr}</Text>
        <Text style={timeChartStyles.footerValue}>
          {formatDur(totalMinutes)} <Text style={timeChartStyles.footerUnit}>total</Text>
        </Text>
      </View>
    </View>
  );
});

const makeTimeChartStyles = () => StyleSheet.create({
  container: {
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
    padding: SPACING.md,
    marginBottom: SPACING.lg,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  title: {
    fontFamily: FONTS.heading,
    fontSize: FONT_SIZES.xs,
    fontWeight: '700',
    color: COLORS.textSecondary,
    letterSpacing: 2,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  avgLabel: {
    fontFamily: FONTS.body,
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
  },
  avgValue: {
    fontFamily: FONTS.heading,
    fontSize: FONT_SIZES.sm,
    fontWeight: '700',
    color: COLORS.success,
  },
  svgWrap: {
    height: TIME_CHART_HEIGHT,
  },
  dayLabelsRow: {
    flexDirection: 'row',
    marginTop: SPACING.xs,
  },
  dayLabel: {
    flex: 1,
    textAlign: 'center',
    fontFamily: FONTS.body,
    fontSize: 9,
    color: COLORS.textMuted,
  },
  dayLabelToday: {
    color: COLORS.accent,
    fontWeight: '700',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.sm,
    paddingTop: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.surfaceBorder,
  },
  footerLabel: {
    fontFamily: FONTS.body,
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
  },
  footerValue: {
    fontFamily: FONTS.heading,
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.success,
  },
  footerUnit: {
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
    fontWeight: '400',
  },
});

WorkoutTimeChart.propTypes = {
  workoutHistory: PropTypes.arrayOf(
    PropTypes.shape({
      date: PropTypes.string.isRequired,
      duration: PropTypes.number,
    })
  ).isRequired,
};

// ─── Main HistoryScreen ───────────────────────────────────────────────────────

/**
 * Shadow Army tab screen — displays workout history, streak stats,
 * and an XP-per-day bar chart for the last 14 days.
 */
export default function HistoryScreen() {
  const {
    workoutHistory,
    totalWorkouts,
    totalWorkoutHistoryCount,
    hasMoreWorkoutHistory,
    loadMoreWorkoutHistory,
    currentStreak,
    bestStreak,
    settings,
  } = usePlayer();
  const animationsEnabled = settings?.animationsEnabled ?? true;
  const styles = useShapeStyles(makeStyles);
  const [chartHistory, setChartHistory] = useState([]);

  React.useEffect(() => {
    let active = true;
    getWorkoutHistory({ limit: 100000, offset: 0 })
      .then((entries) => { if (active) setChartHistory(entries); })
      .catch((error) => console.error('Failed to load workout chart history:', error));
    return () => { active = false; };
  }, [workoutHistory]);
  const chartData = chartHistory.length > 0 ? chartHistory : workoutHistory;
  const [showAllHistory, setShowAllHistory] = useState(false);
  // Ids of battle cards currently expanded to show start/end times.
  const [expandedIds, setExpandedIds] = useState(() => new Set());
  const toggleExpanded = useCallback((id) => {
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const INITIAL_ITEMS = 10;
  const visibleHistory = useMemo(
    () => (showAllHistory ? workoutHistory : workoutHistory.slice(0, INITIAL_ITEMS)),
    [showAllHistory, workoutHistory],
  );
  const totalCount = Math.max(workoutHistory.length, totalWorkoutHistoryCount || 0);
  const remainingCount = showAllHistory
    ? Math.max(0, totalCount - workoutHistory.length)
    : Math.max(0, totalCount - INITIAL_ITEMS);
  const hasMore = (!showAllHistory && totalCount > INITIAL_ITEMS) || hasMoreWorkoutHistory;

  const formatDuration = (ms) => {
    const mins = Math.floor(ms / 60000);
    if (mins < 60) return `${mins}m`;
    const hours = Math.floor(mins / 60);
    return `${hours}h ${mins % 60}m`;
  };

  const formatDate = (dateStr) => {
    const date = new Date(dateStr);
    const today = new Date().toISOString().split('T')[0];
    const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];

    if (dateStr === today) return 'Today';
    if (dateStr === yesterday) return 'Yesterday';

    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
    });
  };

  // Manual 24h formatting — Intl with hour12:false can yield "24:00" for
  // midnight on some Android/JSC builds.
  const formatClockTime = (ms) => {
    if (!ms) return '--:--';
    const d = new Date(ms);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  const renderWorkoutItem = (entry, index) => {
    const isExpanded = expandedIds.has(entry.id);
    return (
    <Animated.View
      key={entry.id}
      entering={animationsEnabled && index < 5 ? FadeInUp.delay(index * 80).duration(400) : undefined}
      style={styles.historyItem}
    >
      {/* Date & Duration — tap to reveal start/end times */}
      <TouchableOpacity
        style={styles.itemHeader}
        onPress={() => toggleExpanded(entry.id)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityState={{ expanded: isExpanded }}
        accessibilityLabel={isExpanded ? 'Hide workout times' : 'Show workout times'}
      >
        <View style={styles.dateArea}>
          <MaterialCommunityIcons name="sword" size={16} color={COLORS.accent} />
          <Text style={styles.dateText}>{formatDate(entry.date)}</Text>
        </View>
        <View style={styles.durationArea}>
          <MaterialCommunityIcons name="clock-outline" size={14} color={COLORS.textMuted} />
          <Text style={styles.durationText}>{formatDuration(entry.duration)}</Text>
          <MaterialCommunityIcons
            name={isExpanded ? 'chevron-up' : 'chevron-down'}
            size={16}
            color={COLORS.textMuted}
          />
        </View>
      </TouchableOpacity>

      {isExpanded && (
        <View style={styles.timeRow}>
          <MaterialCommunityIcons name="clock-fast" size={14} color={COLORS.accent} />
          <Text style={styles.timeText}>{formatClockTime(entry.startTime)}</Text>
          <MaterialCommunityIcons name="arrow-right" size={12} color={COLORS.textMuted} />
          <Text style={styles.timeText}>{formatClockTime(entry.endTime)}</Text>
        </View>
      )}

      {/* Exercises */}
      <View style={styles.exercisesList}>
        {entry.exercises.map((ex, i) => {
          // Cardio sessions log speed / incline instead of weight — surface
          // the most informative metric on the chip so the history is glanceable.
          const isCardio = ex.cardio || ex.speed != null || ex.incline != null;
          let label;
          if (isCardio) {
            const parts = [];
            if (ex.speed != null) parts.push(`${ex.speed} km/h`);
            if (ex.incline != null) parts.push(`${ex.incline}%`);
            const detail = parts.length > 0 ? ` · ${parts.join(' · ')}` : '';
            label = `${ex.name} (${ex.completedSets}/${ex.totalSets})${detail}`;
          } else {
            label = `${ex.name} (${ex.completedSets}/${ex.totalSets})`;
          }
          return (
            <View key={i} style={styles.exerciseTag}>
              <Text style={styles.exerciseTagText}>{label}</Text>
            </View>
          );
        })}
      </View>

      {/* XP Footer */}
      <View style={styles.itemFooter}>
        <Text style={styles.xpEarned}>+{entry.xpEarned} XP</Text>
        {entry.statXPEarned && Object.entries(entry.statXPEarned).map(([stat, xp]) => (
          <Text key={stat} style={[styles.statXPTag, { color: STAT_COLORS[stat] }]}>
            {stat} +{xp}
          </Text>
        ))}
      </View>
    </Animated.View>
    );
  };

  const handleShowMore = useCallback(() => {
    if (!showAllHistory) {
      setShowAllHistory(true);
    } else if (hasMoreWorkoutHistory) {
      loadMoreWorkoutHistory();
    }
  }, [showAllHistory, hasMoreWorkoutHistory, loadMoreWorkoutHistory]);

  const handleEndReached = useCallback(() => {
    if (showAllHistory && hasMoreWorkoutHistory) {
      loadMoreWorkoutHistory();
    }
  }, [showAllHistory, hasMoreWorkoutHistory, loadMoreWorkoutHistory]);

  const listHeader = useMemo(() => (
    <>
      {/* Header */}
      <SystemPanel glowColor={COLORS.accentDark}>
        <View style={styles.header}>
          <MaterialCommunityIcons name="ghost" size={22} color={COLORS.accent} />
          <Text style={styles.headerTitle}>SHADOW ARMY</Text>
        </View>
        <Text style={styles.headerSub}>Your conquered dungeons and battle records</Text>
      </SystemPanel>

      {/* Stats Summary */}
      <View style={styles.summaryRow}>
        <Animated.View entering={animationsEnabled ? FadeInUp.delay(0).duration(400) : undefined} style={styles.summaryCard}>
          <CountUpText target={totalWorkouts} delay={0} style={styles.summaryValue} />
          <Text style={styles.summaryLabel}>BATTLES</Text>
        </Animated.View>
        <Animated.View entering={animationsEnabled ? FadeInUp.delay(100).duration(400) : undefined} style={styles.summaryCard}>
          <CountUpText target={currentStreak} delay={150} style={styles.summaryValue} />
          <Text style={styles.summaryLabel}>STREAK</Text>
        </Animated.View>
        <Animated.View entering={animationsEnabled ? FadeInUp.delay(200).duration(400) : undefined} style={styles.summaryCard}>
          <CountUpText target={bestStreak} delay={300} style={styles.summaryValue} />
          <Text style={styles.summaryLabel}>BEST</Text>
        </Animated.View>
      </View>

      {/* XP Per Day Chart */}
      <XPBarChart workoutHistory={chartData} />

      {/* Workout Time Per Day Chart */}
      <WorkoutTimeChart workoutHistory={chartData} />

      {workoutHistory.length > 0 && (
        <Text style={styles.listTitle}>BATTLE LOG</Text>
      )}
    </>
  ), [styles, animationsEnabled, totalWorkouts, currentStreak, bestStreak, workoutHistory]);

  const listEmpty = useMemo(() => (
    <View style={styles.emptyState}>
      <MaterialCommunityIcons name="sword-cross" size={48} color={COLORS.textMuted} />
      <Text style={styles.emptyTitle}>No Battle Records</Text>
      <Text style={styles.emptySubtitle}>Complete your first dungeon to build your shadow army</Text>
    </View>
  ), [styles]);

  const listFooter = useMemo(() => {
    if (!hasMore || remainingCount <= 0) return null;
    return (
      <TouchableOpacity
        style={styles.showMoreBtn}
        onPress={handleShowMore}
      >
        <Text style={styles.showMoreText}>
          Show {remainingCount} more battles
        </Text>
        <MaterialCommunityIcons name="chevron-down" size={18} color={COLORS.accent} />
      </TouchableOpacity>
    );
  }, [hasMore, remainingCount, handleShowMore, styles]);

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      data={visibleHistory}
      keyExtractor={(item) => item.id}
      renderItem={({ item, index }) => renderWorkoutItem(item, index)}
      ListHeaderComponent={listHeader}
      ListEmptyComponent={listEmpty}
      ListFooterComponent={listFooter}
      onEndReached={handleEndReached}
      onEndReachedThreshold={0.4}
      initialNumToRender={10}
      maxToRenderPerBatch={10}
      windowSize={5}
    />
  );
}

const makeStyles = () => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: SPACING.base,
    paddingBottom: SPACING.xxxl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  headerTitle: {
    fontFamily: FONTS.heading,
    fontSize: FONT_SIZES.xl,
    fontWeight: '700',
    color: COLORS.accent,
    letterSpacing: 3,
  },
  headerSub: {
    fontFamily: FONTS.body,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.md,
    padding: SPACING.md,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
  },
  summaryValue: {
    fontFamily: FONTS.heading,
    fontSize: FONT_SIZES.xl,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  summaryLabel: {
    fontFamily: FONTS.body,
    fontSize: FONT_SIZES.xs,
    color: COLORS.textMuted,
    marginTop: SPACING.xs,
    textAlign: 'center',
  },
  historyList: {},
  listTitle: {
    fontFamily: FONTS.heading,
    fontSize: FONT_SIZES.base,
    fontWeight: '700',
    color: COLORS.textSecondary,
    letterSpacing: 2,
    marginBottom: SPACING.md,
  },
  historyItem: {
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.md,
    padding: SPACING.base,
    marginBottom: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
  },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  dateArea: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  dateText: {
    fontFamily: FONTS.heading,
    fontSize: FONT_SIZES.base,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  durationArea: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  durationText: {
    fontFamily: FONTS.body,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textMuted,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: SPACING.xs,
    backgroundColor: COLORS.surfaceLight,
    borderRadius: BORDER_RADIUS.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    marginBottom: SPACING.sm,
  },
  timeText: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: FONT_SIZES.sm,
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  exercisesList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    marginBottom: SPACING.sm,
  },
  exerciseTag: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: BORDER_RADIUS.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  exerciseTagText: {
    fontFamily: FONTS.body,
    fontSize: FONT_SIZES.xs,
    color: COLORS.textSecondary,
  },
  itemFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  xpEarned: {
    fontFamily: FONTS.heading,
    fontSize: FONT_SIZES.md,
    fontWeight: '700',
    color: COLORS.primary,
  },
  statXPTag: {
    fontFamily: FONTS.heading,
    fontSize: FONT_SIZES.xs,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: SPACING.xxxl,
  },
  emptyTitle: {
    fontFamily: FONTS.heading,
    fontSize: FONT_SIZES.xl,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginTop: SPACING.lg,
  },
  emptySubtitle: {
    fontFamily: FONTS.body,
    fontSize: FONT_SIZES.md,
    color: COLORS.textMuted,
    textAlign: 'center',
    marginTop: SPACING.sm,
    paddingHorizontal: SPACING.xxl,
  },
  showMoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    paddingVertical: SPACING.md,
    marginTop: SPACING.sm,
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
  },
  showMoreText: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: FONT_SIZES.sm,
    color: COLORS.accent,
    letterSpacing: 1,
  },
});
