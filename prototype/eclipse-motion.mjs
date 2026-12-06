export const ECLIPSE_PHASES = Object.freeze({
  approach: 'The Moon moves toward alignment while its shadow passes above Earth.',
  alignment: 'The Moon moves between the Sun and Earth, bringing its shadow onto Earth.',
  footprint: 'The shadow moves over a small region of Earth where the eclipse is visible.',
  departure: 'The Moon moves out of alignment and its shadow passes below Earth.',
});

/** @param {unknown} phase @returns {phase is keyof typeof ECLIPSE_PHASES} */
export function isEclipsePhase(phase) {
  return typeof phase === 'string' && Object.hasOwn(ECLIPSE_PHASES, phase);
}

export const eclipseBodies = Object.freeze({
  sun: {x: 127, y: 282, radius: 73},
  earth: {x: 743, y: 282, radius: 89},
});

const phaseOffsets = {
  approach: [-172, -104],
  alignment: [-104, 0],
  footprint: [0, 23],
  departure: [23, 172],
};

export function eclipseFrame(phase, elapsed, availableSeconds) {
  const [start, end] = phaseOffsets[phase];
  const duration = Math.max(0.001, Math.min(3, availableSeconds));
  const progress = Math.min(1, Math.max(0, elapsed / duration));
  const eased = progress * progress * (3 - 2 * progress);
  const moon = {x: 403, y: eclipseBodies.sun.y + start + (end - start) * eased, radius: 28};
  const {sun, earth} = eclipseBodies;
  const tipX = earth.x + earth.radius;
  const endWidth = 5;
  const length = tipX - moon.x;
  const slope = (moon.y - sun.y) / (moon.x - sun.x);
  const tipY = moon.y + slope * length;
  const taper = (moon.radius - endWidth) / length;
  const upperSlope = slope + taper;
  const lowerSlope = slope - taper;
  const earthOffset = earth.x - moon.x;
  // Measure the Earth's signed distance from each edge of the shadow cone.
  const aboveShadow = (moon.y - moon.radius + upperSlope * earthOffset - earth.y) / Math.hypot(1, upperSlope);
  const belowShadow = (earth.y - moon.y - moon.radius - lowerSlope * earthOffset) / Math.hypot(1, lowerSlope);

  return {
    moon,
    shadowPoints: [
      [moon.x, moon.y - moon.radius], [tipX, tipY - endWidth],
      [tipX, tipY + endWidth], [moon.x, moon.y + moon.radius],
    ],
    reachesEarth: aboveShadow < earth.radius && belowShadow < earth.radius,
    showFootprint: phase === 'footprint' && elapsed >= 0,
  };
}
