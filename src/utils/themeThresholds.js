export const DEFAULT_THEME_LOWER_LUX = 80;
export const DEFAULT_THEME_UPPER_LUX = 250;
export const MIN_THEME_LUX = 0;
export const MAX_THEME_LUX = 100000;
export const MIN_LUX_GAP = 1;
export const THEME_LUX_STEP = 10;

function toValidLux(value, fallback) {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'string' && value.trim() === '') return fallback;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(MAX_THEME_LUX, Math.max(MIN_THEME_LUX, Math.round(num)));
}

/**
 * Ensures auto-theme lux thresholds are valid non-negative integers with
 * `lower < upper` so the hysteresis band cannot collapse or invert.
 */
export function normalizeLuxThresholds(lower, upper) {
  let safeLower = toValidLux(lower, DEFAULT_THEME_LOWER_LUX);
  let safeUpper = toValidLux(upper, DEFAULT_THEME_UPPER_LUX);

  if (safeLower >= safeUpper) {
    if (safeLower + MIN_LUX_GAP <= MAX_THEME_LUX) {
      safeUpper = safeLower + MIN_LUX_GAP;
    } else {
      safeLower = MAX_THEME_LUX - MIN_LUX_GAP;
      safeUpper = MAX_THEME_LUX;
    }
  }

  return { lower: safeLower, upper: safeUpper };
}

/**
 * Clamps a candidate lower (dark) threshold against the current upper (light)
 * threshold without altering the upper threshold.
 */
export function clampLowerLux(value, currentUpper) {
  const safeUpper = Math.max(
    MIN_THEME_LUX + MIN_LUX_GAP,
    toValidLux(currentUpper, DEFAULT_THEME_UPPER_LUX)
  );
  const candidate = toValidLux(value, null);
  if (candidate === null) return null;
  return Math.min(safeUpper - MIN_LUX_GAP, Math.max(MIN_THEME_LUX, candidate));
}

/**
 * Clamps a candidate upper (light) threshold against the current lower (dark)
 * threshold without altering the lower threshold.
 */
export function clampUpperLux(value, currentLower) {
  const safeLower = Math.min(
    MAX_THEME_LUX - MIN_LUX_GAP,
    toValidLux(currentLower, DEFAULT_THEME_LOWER_LUX)
  );
  const candidate = toValidLux(value, null);
  if (candidate === null) return null;
  return Math.max(safeLower + MIN_LUX_GAP, Math.min(MAX_THEME_LUX, candidate));
}

/**
 * Hysteresis state transition for automatic ambient-light theme switching:
 * - While dark: switch to 'light' only when illuminance >= upper.
 * - While light: switch to 'dark' only when illuminance <= lower.
 * - Otherwise stay on the current theme (returns null).
 */
export function resolveAutoThemeTarget(currentTheme, illuminance, lower, upper) {
  if (typeof illuminance !== 'number' || !Number.isFinite(illuminance)) {
    return null;
  }
  const { lower: lowerLux, upper: upperLux } = normalizeLuxThresholds(lower, upper);
  if (currentTheme !== 'light' && illuminance >= upperLux) {
    return 'light';
  }
  if (currentTheme === 'light' && illuminance <= lowerLux) {
    return 'dark';
  }
  return null;
}
