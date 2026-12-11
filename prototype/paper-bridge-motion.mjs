export const PAPER_BRIDGE_PHASES = Object.freeze({
  flat: 'A flat paper bridge spans two books and bends as a load arrow appears.',
  fold: 'The paper forms an accordion bridge across two books, then bends slightly as a load arrow appears.',
  compare: 'Load arrows appear above flat and accordion bridges to show how the fold changes the amount of bending.',
});

/** @param {unknown} phase @returns {phase is keyof typeof PAPER_BRIDGE_PHASES} */
export function isPaperBridgePhase(phase) {
  return typeof phase === 'string' && Object.hasOwn(PAPER_BRIDGE_PHASES, phase);
}
