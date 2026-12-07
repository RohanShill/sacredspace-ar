// W3C Vibration API wrapper with safe feature detection and graceful no-op

export function isHapticsSupported() {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

/**
 * Sharp 20ms micro-pulse simulating rolling a Tulsi bead between fingers.
 */
export function pulseBead() {
  if (!isHapticsSupported()) return false;
  try {
    return navigator.vibrate(20);
  } catch {
    return false;
  }
}

/**
 * Distinct double-pulse haptic signature (40-60-40ms) upon reaching Sumeru
 * and completing a 108-mantra round.
 */
export function pulseSumeruRound() {
  if (!isHapticsSupported()) return false;
  try {
    return navigator.vibrate([40, 60, 40]);
  } catch {
    return false;
  }
}

/**
 * Gentle confirmation tap when anchoring the altar.
 */
export function pulseAnchor() {
  if (!isHapticsSupported()) return false;
  try {
    return navigator.vibrate(25);
  } catch {
    return false;
  }
}
