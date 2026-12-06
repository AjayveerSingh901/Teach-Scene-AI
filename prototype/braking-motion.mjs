export const BRAKING_PHASES = Object.freeze({
  approach: 'Two identical cars approach the same crossing at different speeds.',
  reaction: 'Both cars keep moving for the same reaction time. Violet markers show their reaction distances.',
  braking: 'Both cars brake at the same rate. Amber markers grow until each car stops.',
  compare: 'The cars stay at their stopping points while the full distances are shown on the same scale.',
});

/** @param {unknown} phase @returns {phase is keyof typeof BRAKING_PHASES} */
export function isBrakingPhase(phase) {
  return typeof phase === 'string' && Object.hasOwn(BRAKING_PHASES, phase);
}

const origin = 135;
const reactionTime = 1.1;
const deceleration = 28;
const clamp = (value, max) => Math.min(max, Math.max(0, value));

export const brakingLanes = Object.freeze([
  { label: 'Slower car', color: '#70e5ed', speed: 75 },
  { label: 'Faster car', color: '#ffbc77', speed: 150 },
]);

export function brakingFrame(phase, elapsed, availableSeconds, speed) {
  const reactionEnd = origin + speed * reactionTime;
  const brakeDuration = speed / deceleration;
  const stop = reactionEnd + speed * brakeDuration / 2;
  const motionSeconds = phase === 'braking' ? brakingLanes[1].speed / deceleration
    : phase === 'reaction' ? reactionTime : 2.4;
  const window = Math.max(0.001, Math.min(motionSeconds, availableSeconds));
  const progress = clamp(elapsed / window, 1);
  const simulatedSeconds = progress * motionSeconds;
  const brakeTime = clamp(simulatedSeconds, brakeDuration);
  const front = phase === 'approach' ? origin + speed * simulatedSeconds
    : phase === 'reaction' ? origin + speed * simulatedSeconds
      : phase === 'braking' ? reactionEnd + speed * brakeTime - deceleration * brakeTime * brakeTime / 2
        : stop;
  return {
    front, origin, reactionEnd,
    braking: phase === 'braking' && elapsed >= 0 && brakeTime < brakeDuration,
    stopped: phase === 'compare' || (phase === 'braking' && brakeTime >= brakeDuration),
    showReaction: phase === 'braking' || (elapsed >= 0 && (phase === 'reaction' || phase === 'compare')),
    showBraking: elapsed >= 0 && (phase === 'braking' || phase === 'compare'),
    showTotal: phase === 'compare' && elapsed >= 0,
  };
}
