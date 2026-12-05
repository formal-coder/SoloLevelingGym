// Solo Leveling Gym - Design System
// Dark neon aesthetic inspired by Solo Leveling System UI

export const DARK_COLORS = {
  // Backgrounds - CRED inspired ultra-dark
  background: '#040405',
  surface: '#121215',
  surfaceLight: '#18181b',
  surfaceBorder: '#222226',

  // Primary & Accent (Subtler metallic/neutral tones)
  primary: '#e8e8f0', // Crisp white/silver
  primaryDark: '#8888a0',
  primaryGlow: 'rgba(232, 232, 240, 0.1)',

  accent: '#8b9bb4', // Minimal neutral brushed steel-slate
  accentDark: '#3b4758',
  accentGlow: 'rgba(139, 155, 180, 0.14)',

  // Text
  textPrimary: '#f4f4f5',
  textSecondary: '#a1a1aa',
  textMuted: '#52525b',

  // Status — semantic colors with purpose
  success: '#10b981',     // Green  — positive feedback, completion
  successDark: '#065f46',
  successGlow: 'rgba(16, 185, 129, 0.15)',
  danger: '#ef4444',      // Red    — urgency, errors, destructive actions
  dangerDark: '#7f1d1d',
  dangerGlow: 'rgba(239, 68, 68, 0.15)',
  warning: '#fadd60',     // Yellow — caution, penalties, alerts
  warningGlow: 'rgba(250, 221, 96, 0.15)',
  info: '#3b82f6',        // Blue   — trust, informational, neutral actions
  infoGlow: 'rgba(59, 130, 246, 0.15)',

  // Stat Colors - Consolidated to System Silver/Blue
  statSTR: '#94a3b8',
  statVIT: '#94a3b8',
  statAGI: '#94a3b8',
  statEND: '#94a3b8',
  statINT: '#94a3b8',
  statPER: '#94a3b8',

  // Rank Colors - Cohesive metallic progression
  rankE: '#3f3f46', // Zinc-700
  rankD: '#52525b', // Zinc-600
  rankC: '#71717a', // Zinc-500
  rankB: '#a1a1aa', // Zinc-400
  rankA: '#d4d4d8', // Zinc-300
  rankS: '#e8e8f0', // Primary Silver
};

export const LIGHT_COLORS = {
  // Backgrounds - High-contrast daylight neutral
  background: '#f4f5f7',
  surface: '#ffffff',
  surfaceLight: '#eaedf2',
  surfaceBorder: '#d2d7e0',

  // Primary & Accent (High-contrast slate)
  primary: '#0f172a',
  primaryDark: '#475569',
  primaryGlow: 'rgba(15, 23, 42, 0.08)',

  accent: '#475569',
  accentDark: '#1e293b',
  accentGlow: 'rgba(71, 85, 105, 0.12)',

  // Text
  textPrimary: '#0f172a',
  textSecondary: '#475569',
  textMuted: '#64748b',

  // Status — high-contrast semantic colors for daylight
  success: '#059669',
  successDark: '#065f46',
  successGlow: 'rgba(5, 150, 105, 0.12)',
  danger: '#dc2626',
  dangerDark: '#991b1b',
  dangerGlow: 'rgba(220, 38, 38, 0.12)',
  warning: '#b45309',
  warningGlow: 'rgba(180, 83, 9, 0.12)',
  info: '#2563eb',
  infoGlow: 'rgba(37, 99, 235, 0.12)',

  // Stat Colors
  statSTR: '#475569',
  statVIT: '#475569',
  statAGI: '#475569',
  statEND: '#475569',
  statINT: '#475569',
  statPER: '#475569',

  // Rank Colors
  rankE: '#64748b',
  rankD: '#475569',
  rankC: '#334155',
  rankB: '#1e293b',
  rankA: '#0f172a',
  rankS: '#020617',
};

export const COLORS = { ...DARK_COLORS };

export const RANK_COLORS = {
  E: COLORS.rankE,
  D: COLORS.rankD,
  C: COLORS.rankC,
  B: COLORS.rankB,
  A: COLORS.rankA,
  S: COLORS.rankS,
};

export const STAT_COLORS = {
  STR: COLORS.statSTR,
  VIT: COLORS.statVIT,
  AGI: COLORS.statAGI,
  END: COLORS.statEND,
  INT: COLORS.statINT,
  PER: COLORS.statPER,
};

export const STAT_LABELS = {
  STR: 'Strength',
  VIT: 'Vitality',
  AGI: 'Agility',
  END: 'Endurance',
  INT: 'Intelligence',
  PER: 'Perception',
};

export const STAT_DESCRIPTIONS = {
  STR: 'Push Day — Chest, Shoulders & Triceps',
  PER: 'Pull Day — Back & Biceps',
  END: 'Leg Day — Quads, Hamstrings & Calves',
  VIT: 'Active Recovery — Core & Abs',
  AGI: 'Cardio — Speed & Conditioning',
  INT: 'Flexibility — Warmup & Stretching',
};

export const FONTS = {
  heading: 'Outfit_700Bold',
  headingMedium: 'Outfit_600SemiBold',
  body: 'Outfit_400Regular',
  bodyMedium: 'Outfit_500Medium',
  bodySemiBold: 'Outfit_600SemiBold',
  bodyBold: 'Outfit_700Bold',
};

export const FONT_SIZES = {
  xs: 10,
  sm: 12,
  md: 14,
  base: 16,
  lg: 18,
  xl: 22,
  xxl: 28,
  xxxl: 36,
  giant: 48,
};

// Line height multipliers — headings: 110%-120%, body: 140%-160%
export const LINE_HEIGHTS = {
  heading: 1.12,  // 110-120% for display/header text (tighter, more aesthetic)
  subheading: 1.2,
  body: 1.5,      // 150% for readable body text
  relaxed: 1.6,
};

// Letter spacing — negative for headings (-2% to -3%), positive for labels
export const LETTER_SPACING = {
  tight: -0.5,    // ~-2% at 22px — for main display headings
  snug: -0.3,     // ~-2% at 14-16px — for subheadings
  normal: 0,
  wide: 1,        // for small caps / stat labels
  wider: 2,       // for badge labels
  widest: 3,      // for decorative caps
};

// Icon sizes keyed to line heights — use alongside text so icon matches text cap height
export const ICON_SIZES = {
  sm: 16,   // beside FONT_SIZES.sm body text (line height ~18)
  md: 20,   // beside FONT_SIZES.base body text (line height ~22)
  lg: 24,   // beside FONT_SIZES.lg/xl headers (line height ~24-26)
  xl: 28,   // beside FONT_SIZES.xxl display text
};

// 4-point grid spacing system — all values are multiples of 4
export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  base: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  xxxl: 40,
  sectionGap: 32,  // Consistent 32px between major screen sections
};

export const BORDER_RADIUS = {
  sm: 6,
  md: 10,
  lg: 14,
  xl: 20,
  round: 100,
};

// Corner-shape modes. `rounded` is the default (CRED-like but soft); `square`
// flattens every token-driven corner for a hard-edged look. Raw-numeric radii
// (circular avatars, celebration glow-circles) are intentionally NOT tokens so
// they stay round regardless of mode.
export const ROUNDED_RADIUS = { sm: 6, md: 10, lg: 14, xl: 20, round: 100 };
export const SQUARE_RADIUS = { sm: 0, md: 0, lg: 0, xl: 0, round: 0 };
export const SHAPES = { rounded: ROUNDED_RADIUS, square: SQUARE_RADIUS };

/**
 * Mutates the shared `BORDER_RADIUS` object in place so that every style built
 * after the call reads the active scale. Called centrally by useShapeStyles
 * (the only thing that rebuilds styles), driven by the single global
 * `settings.shapeMode` — so there is never a conflicting scale.
 */
export function applyShapeMode(mode) {
  Object.assign(BORDER_RADIUS, mode === 'square' ? SQUARE_RADIUS : ROUNDED_RADIUS);
  return BORDER_RADIUS;
}

// Shadow hierarchy — card < soft < popover
// Cards: subtle depth. Soft: elevated panels. Popover: top-layer elements (modals, toasts).
export const SHADOWS = {
  // Card-level: gentle depth for list items and surface cards
  card: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 4,
  },
  // Panel-level: for elevated system panels, slightly more depth
  soft: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 8,
  },
  // Popover-level: reserved for modals, drawers, overlays that sit above everything
  popover: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.45,
    shadowRadius: 32,
    elevation: 16,
  },
  glow: (color = COLORS.primary, intensity = 0.15) => ({
    shadowColor: color,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: intensity,
    shadowRadius: 16,
    elevation: 4,
  }),
  inner: { // Simulated inner bevel for neumorphism
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
  }
};

export const GRADIENTS = {
  primary: [COLORS.surfaceBorder, COLORS.surface],
  accent: [COLORS.accentDark, COLORS.accent],
  surface: ['#121215', '#0a0a0c'], // Deep sleek background
  dark: ['#040405', '#121215'],
  rankE: ['#18181b', '#3f3f46'],
  rankD: ['#27272a', '#52525b'],
  rankC: ['#3f3f46', '#71717a'],
  rankB: ['#52525b', '#a1a1aa'],
  rankA: ['#71717a', '#d4d4d8'],
  rankS: ['#a1a1aa', '#e8e8f0'],
};

/**
 * Mutates `COLORS`, `RANK_COLORS`, `STAT_COLORS`, and `GRADIENTS` in place
 * so every style built after the call reads the active theme ('dark' | 'light').
 */
export function applyThemeMode(mode) {
  const palette = mode === 'light' ? LIGHT_COLORS : DARK_COLORS;
  Object.assign(COLORS, palette);
  Object.assign(RANK_COLORS, {
    E: palette.rankE,
    D: palette.rankD,
    C: palette.rankC,
    B: palette.rankB,
    A: palette.rankA,
    S: palette.rankS,
  });
  Object.assign(STAT_COLORS, {
    STR: palette.statSTR,
    VIT: palette.statVIT,
    AGI: palette.statAGI,
    END: palette.statEND,
    INT: palette.statINT,
    PER: palette.statPER,
  });
  Object.assign(GRADIENTS, {
    primary: [palette.surfaceBorder, palette.surface],
    accent: [palette.accentDark, palette.accent],
    surface: mode === 'light' ? ['#ffffff', '#f4f5f7'] : ['#121215', '#0a0a0c'],
    dark: mode === 'light' ? ['#eaedf2', '#ffffff'] : ['#040405', '#121215'],
  });
  return COLORS;
}
