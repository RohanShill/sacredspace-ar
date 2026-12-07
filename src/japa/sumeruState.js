// Pure Sacred Sumeru Inversion state machine for 108-bead Japa meditation.

export const BEADS_PER_ROUND = 108;

/**
 * Advances the Japa counter by one mantra, enforcing the Sacred Sumeru Inversion Law:
 * - Never crosses over the Sumeru bead (never wraps 107 -> 0 or 0 -> 107).
 * - Forward round traverses physical indices 0 -> 1 -> ... -> 107 (108 mantras).
 * - Reaching 108 completes the round, flips direction to -1 (reverse), and triggers celebration.
 * - Reverse round traverses physical indices 107 -> 106 -> ... -> 0 (108 mantras).
 * - Reaching 108 in reverse completes the round and flips direction back to +1.
 */
export function advanceJapaBead(state) {
  const direction = state.direction === -1 ? -1 : 1;
  let currentBead = Number.isInteger(state.currentBead) ? state.currentBead : 0;
  let mantrasInRound = Number.isInteger(state.mantrasInRound) ? state.mantrasInRound : 0;

  if (mantrasInRound === 0 || mantrasInRound >= BEADS_PER_ROUND) {
    // Starting a new round on the boundary bead (0 for forward, 107 for reverse)
    // without crossing over the Sumeru bead.
    currentBead = direction === 1 ? 0 : BEADS_PER_ROUND - 1;
    mantrasInRound = 1;
  } else {
    currentBead = Math.max(0, Math.min(BEADS_PER_ROUND - 1, currentBead + direction));
    mantrasInRound += 1;
  }

  let roundCompleted = false;
  let nextDirection = direction;

  if (mantrasInRound >= BEADS_PER_ROUND) {
    roundCompleted = true;
    nextDirection = direction === 1 ? -1 : 1;
  }

  return {
    currentBead,
    mantrasInRound,
    direction: nextDirection,
    traversalDirection: direction,
    roundCompleted,
  };
}
