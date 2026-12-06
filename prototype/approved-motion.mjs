import {occurrences, words} from './timeline.mjs';

const highlightPattern = /\b(?:highlight(?:s|ing)?|glow(?:s|ing)?|emphasiz(?:e|es|ing))\b/i;

const effects = [
  ['hold', /\b(?:hold still|keep (?:the |it )?(?:scene |diagram |graphic )?static|no (?:motion|animation)|static)\b/i],
  ['fade-out', /\bfad(?:e|es|ing) out\b/i],
  ['fade', /\b(?:fad(?:e|es|ing)(?: in)?|reveal|appear(?:s)?)\b/i],
  ['slide', /\b(?:slid(?:e|es|ing)|sweep|ris(?:e|es|ing)|fall(?:s|ing)?|drift)\b/i],
  ['pulse', /\b(?:puls(?:e|es|ing)|flash(?:es|ing)?)\b/i],
  ['grow', /\b(?:grow(?:s|ing)?|expand(?:s|ing)?|zoom in|scale up)\b/i],
  ['trace', /\b(?:trac(?:e|es|ing)|draw(?:s|ing)?|flow(?:s|ing)?)\b/i],
  ['highlight', highlightPattern],
];

function matchEffect(description = '') {
  let effect;
  let first = Infinity;
  for (const [name, pattern] of effects) {
    const match = pattern.exec(description);
    if (match && match.index < first) {
      effect = name;
      first = match.index;
    }
  }
  return effect;
}

function slideOffset(description) {
  if (/\b(?:from the right|from right|leftward|to the left)\b/i.test(description)) return [94, 0];
  if (/\b(?:from the top|from top|downwards?|falls?|falling)\b/i.test(description)) return [0, -86];
  if (/\b(?:from the bottom|from bottom|upwards?|rises?|rising)\b/i.test(description)) return [0, 86];
  return [-94, 0];
}

export function approvedMotion(scene, elapsed, slideLimits) {
  const action = matchEffect(scene.cueAction);
  const description = action ? scene.cueAction : scene.motion;
  const effect = action ?? matchEffect(description) ?? 'highlight';
  const progress = Math.max(0, Math.min(1, elapsed / 18));
  const remaining = (1 - progress) ** 2;
  const style = {};

  switch (effect) {
    case 'fade':
      style.opacity = progress;
      break;
    case 'fade-out':
      style.opacity = 1 - progress;
      break;
    case 'slide': {
      const [x, y] = slideOffset(description ?? '');
      const horizontal = Math.sign(x) * Math.min(Math.abs(x), slideLimits?.horizontal ?? Infinity);
      const vertical = Math.sign(y) * Math.min(Math.abs(y), slideLimits?.vertical ?? Infinity);
      style.transform = 'translate(' + horizontal * remaining + 'px, ' + vertical * remaining + 'px)';
      break;
    }
    case 'grow':
      style.transform = 'scale(' + (1 - 0.3 * remaining) + ')';
      break;
    case 'pulse':
      style.transform = 'scale(' + (1 + Math.sin(Math.PI * progress) * 0.08) + ')';
      break;
    case 'trace':
      style.clipPath = 'inset(0 ' + (100 * remaining) + '% 0 0)';
      break;
  }

  const highlight = effect === 'highlight' ? highlightPattern.exec(description ?? '') : null;
  const targetText = highlight ? description.slice(highlight.index + highlight[0].length)
    .split(/\b(?:when|while|rather than|instead of|not|as soon as|as (?:the narrat(?:or|ion)|you hear)|at the cue|on cue)\b|[.;]/i, 1)[0] : '';
  return {effect, progress: effect === 'hold' ? 0 : progress, style, targetText};
}

export function highlightTargets(targetText, aliasesByTarget) {
  const targetWords = words(targetText);
  const matches = aliasesByTarget.flatMap((aliases, target) => aliases.flatMap(alias => {
    const length = words(alias).length;
    return occurrences(targetWords, alias).map(start => ({target, start, length}));
  })).sort((a, b) => b.length - a.length || a.start - b.start);
  const occupied = new Set();
  const selected = new Set();
  for (const {target, start, length} of matches) {
    const range = Array.from({length}, (_, offset) => start + offset);
    if (range.some(index => occupied.has(index))) continue;
    range.forEach(index => occupied.add(index));
    selected.add(target);
  }
  return selected;
}
