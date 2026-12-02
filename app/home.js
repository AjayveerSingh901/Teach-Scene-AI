const scrubber = document.getElementById('timeline-scrubber');
const playPauseBtn = document.getElementById('play-pause-btn');
const playIcon = document.querySelector('#play-icon use');
const resetBtn = document.getElementById('reset-btn');
const timecode = document.getElementById('timecode');
const captionText = document.getElementById('caption-text');
const moonGroup = document.getElementById('moon-group');
const shadowCone = document.getElementById('shadow-cone');
const earthShadowSpot = document.getElementById('earth-shadow-spot');
const player = document.getElementById('interactive-demo');
const watchExampleBtn = document.getElementById('watch-example-btn');
const galleryExample = document.getElementById('gallery-example-btn');

const DURATION = 12;
const SUN = { x: 95, y: 170 };
const EARTH = { x: 580, y: 170, radius: 28 };
const SHADOW_END_X = 650;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let currentTime = DURATION / 2;
let isPlaying = false;
let lastTimestamp = 0;
let animationFrameId = null;

function getMoonPos(t) {
  // Parametric path from t=0 to t=12 across the inclined orbit
  const progress = t / DURATION; // 0.0 to 1.0
  // y: top (50) to bottom (290)
  const y = 50 + progress * 240;
  // x: slight parabolic curvature
  const xOffset = Math.sin(progress * Math.PI) * 16;
  const x = 368 - progress * 32 + xOffset;
  return { x, y };
}

function getShadow(t) {
  const moon = getMoonPos(t);
  const slope = (moon.y - SUN.y) / (moon.x - SUN.x);
  const length = SHADOW_END_X - moon.x;
  const endY = moon.y + slope * length;
  const startWidth = 13;
  const endWidth = 4;
  const taper = (startWidth - endWidth) / length;
  const earthOffset = EARTH.x - moon.x;
  const topSlope = slope + taper;
  const bottomSlope = slope - taper;
  const aboveTop = (moon.y - startWidth + topSlope * earthOffset - EARTH.y) / Math.hypot(1, topSlope);
  const belowBottom = (EARTH.y - moon.y - startWidth - bottomSlope * earthOffset) / Math.hypot(1, bottomSlope);
  return {
    moon,
    points: `${moon.x},${moon.y - startWidth} ${moon.x},${moon.y + startWidth} ${SHADOW_END_X},${endY + endWidth} ${SHADOW_END_X},${endY - endWidth}`,
    reachesEarth: aboveTop <= EARTH.radius && belowBottom <= EARTH.radius,
  };
}

function updateScene(t) {
  currentTime = Math.max(0, Math.min(DURATION, t));
  scrubber.value = currentTime.toFixed(2);

  // Update the player readout.
  const sec = Math.floor(currentTime);
  const secPad = String(sec).padStart(2, '0');
  timecode.textContent = `00:${secPad} / 00:12`;
  scrubber.setAttribute('aria-valuetext', `${sec} of 12 seconds`);

  const shadow = getShadow(currentTime);
  const beforeEclipse = currentTime < DURATION / 2;
  const stillTime = shadow.reachesEarth ? DURATION / 2 : beforeEclipse ? 0 : DURATION;
  const visible = reducedMotion.matches && isPlaying ? getShadow(stillTime) : shadow;

  moonGroup.setAttribute('transform', `translate(${visible.moon.x}, ${visible.moon.y})`);
  shadowCone.setAttribute('points', visible.points);
  earthShadowSpot.setAttribute('points', visible.points);

  const caption = shadow.reachesEarth
    ? 'The Moon’s shadow falls on part of Earth. A solar eclipse is visible there.'
    : beforeEclipse
      ? 'Before alignment, the Moon’s shadow passes above Earth.'
      : 'After alignment, the Moon’s shadow passes below Earth.';
  if (captionText.textContent !== caption) captionText.textContent = caption;
}

function step(timestamp) {
  if (!isPlaying) return;
  if (!lastTimestamp) lastTimestamp = timestamp;
  const delta = (timestamp - lastTimestamp) / 1000;
  lastTimestamp = timestamp;

  currentTime += delta;
  if (currentTime >= DURATION) {
    currentTime = DURATION;
    pauseAnimation();
    return;
  }

  updateScene(currentTime);
  animationFrameId = requestAnimationFrame(step);
}

function startAnimation() {
  if (currentTime >= DURATION) {
    currentTime = 0;
  }
  isPlaying = true;
  lastTimestamp = 0;
  playIcon.setAttribute('href', '#icon-pause');
  playPauseBtn.setAttribute('aria-label', 'Pause explainer animation');
  animationFrameId = requestAnimationFrame(step);
}

function pauseAnimation() {
  isPlaying = false;
  playIcon.setAttribute('href', '#icon-play_arrow');
  playPauseBtn.setAttribute('aria-label', 'Play explainer animation');
  if (animationFrameId) {
    cancelAnimationFrame(animationFrameId);
    animationFrameId = null;
  }
  updateScene(currentTime);
}

function togglePlay() {
  if (isPlaying) {
    pauseAnimation();
  } else {
    startAnimation();
  }
}

playPauseBtn.addEventListener('click', togglePlay);

// Scrubber input
scrubber.addEventListener('input', () => {
  const seekTime = scrubber.valueAsNumber;
  if (isPlaying) pauseAnimation();
  updateScene(seekTime);
});

// Reset / Replay
resetBtn.addEventListener('click', function () {
  pauseAnimation();
  updateScene(0);
  startAnimation();
});

// Watch example button in hero action cluster
for (const link of [watchExampleBtn, galleryExample]) {
  link.addEventListener('click', (event) => {
    event.preventDefault();
    playPauseBtn.focus({ preventScroll: true });
    player.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'center' });
    if (!isPlaying) {
      updateScene(0);
      startAnimation();
    }
  });
}

updateScene(currentTime);

const menuToggle = document.getElementById('header-menu-toggle');
const navigation = document.getElementById('header-nav');
menuToggle.hidden = false;
menuToggle.addEventListener('click', () => {
  const open = menuToggle.getAttribute('aria-expanded') === 'true';
  menuToggle.setAttribute('aria-expanded', String(!open));
});
navigation.addEventListener('click', event => {
  const link = event.target.closest('a');
  if (!link || !menuToggle.getClientRects().length) return;
  menuToggle.setAttribute('aria-expanded', 'false');
  if (link.hash) document.getElementById(link.hash.slice(1))?.focus({ preventScroll: true });
});
menuToggle.closest('header').addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !menuToggle.getClientRects().length ||
      menuToggle.getAttribute('aria-expanded') !== 'true') return;
  event.preventDefault();
  menuToggle.setAttribute('aria-expanded', 'false');
  menuToggle.focus();
});
