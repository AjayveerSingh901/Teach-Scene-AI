import {isSimulation} from './lesson-motion.mjs';
export const illustrationStyles = /** @type {const} */ (['studio', 'daylight', 'blueprint']);
export const illustrationShapes = /** @type {const} */ (['ellipse', 'rectangle', 'polygon', 'line', 'car', 'gear', 'cloud', 'droplet', 'sun', 'coin', 'server', 'laptop', 'arrow', 'fan', 'bulb', 'battery', 'chip', 'phone', 'parcel', 'leaf', 'magnet', 'person', 'ring', 'wavefront', 'wall']);
export const illustrationColors = /** @type {const} */ (['white', 'ink', 'violet', 'blue', 'cyan', 'green', 'amber', 'orange', 'red', 'gray']);
export const illustrationActions = /** @type {const} */ (['still', 'move', 'grow', 'turn', 'pulse', 'reveal', 'spin', 'beat', 'shuttle', 'flow']);
export const illustrationFrame = {width: 914, height: 665, lineStroke: 6};
export const illustrationMotionFrames = 180;

/**
 * @typedef {object} IllustrationObject
 * @property {typeof illustrationShapes[number]} shape
 * @property {typeof illustrationColors[number]} color
 * @property {number} x
 * @property {number} y
 * @property {number} width
 * @property {number} height
 * @property {typeof illustrationActions[number]} action
 * @property {number} [dx]
 * @property {number} [dy]
 * @property {number} [delay]
 * @property {number[]} [points]
 */
/** @typedef {{style: typeof illustrationStyles[number], objects: IllustrationObject[]}} Drawing */
/** @typedef {Drawing | import('./lesson-motion.mjs').Simulation} Illustration */

/** @param {Illustration} illustration @param {number} availableFrames */
export function illustrationPreviewFrames(illustration, availableFrames) {
  const continuous = isSimulation(illustration) ||
    illustration.objects.some(item => ['spin', 'beat', 'shuttle', 'flow'].includes(item.action));
  return continuous ? availableFrames : Math.min(illustrationMotionFrames, availableFrames);
}

/** @param {unknown} original @param {unknown} candidate */
export function sameDrawingLayout(original, candidate) {
  if (!isDrawing(original) || !isDrawing(candidate) || original.style !== candidate.style ||
      original.objects.length !== candidate.objects.length) return false;
  return original.objects.every((a, index) => {
    const b = candidate.objects[index];
    return a.shape === b.shape && a.color === b.color && a.x === b.x && a.y === b.y &&
      a.width === b.width && a.height === b.height && JSON.stringify(a.points) === JSON.stringify(b.points);
  });
}

const within = (value, minimum, maximum) => Number.isInteger(value) && value >= minimum && value <= maximum;

/** @param {unknown} value @returns {value is Illustration} */
export function isIllustration(value) {
  return isSimulation(value) || isDrawing(value);
}

/** @param {unknown} value @returns {value is Drawing} */
function isDrawing(value) {
  if (!value || typeof value !== 'object') return false;
  if ('lesson' in value || 'step' in value) return false;
  const {style, objects} = /** @type {Drawing} */ (value);
  return illustrationStyles.includes(style) && Array.isArray(objects) &&
    objects.length >= 2 && objects.length <= 14 && objects.every(isObject) &&
    objects.some(object => object.action !== 'still');
}

/** @param {IllustrationObject} object */
function isObject(object) {
  if (!object || !illustrationShapes.includes(object.shape) || !illustrationColors.includes(object.color) ||
      !illustrationActions.includes(object.action)) return false;
  const {shape, action, x, y, width, height, dx = 0, dy = 0, delay = 0, points} = object;
  if (!within(width, 2, 92) || !within(height, 2, 92) || !within(x, 0, 100) || !within(y, 0, 100) ||
      !within(delay, 0, 70) || !within(dx, -100, 100) || !within(dy, -100, 100)) return false;
  if (!fits(x, y, width, height)) return false;
  if (action === 'flow' && (shape !== 'line' || !Array.isArray(points) ||
      !points.some((v, i) => v !== points[i % 2]))) return false;
  if (translates(action) && ((!dx && !dy) || !fits(x + dx, y + dy, width, height))) return false;
  if (shape === 'polygon' || shape === 'line') {
    const minimum = shape === 'polygon' ? 6 : 4;
    return Array.isArray(points) && points.length >= minimum && points.length <= 32 &&
      points.length % 2 === 0 && points.every(point => within(point, 0, 100));
  }
  return true;
}

const translates = action => action === 'move' || action === 'shuttle';

function fits(x, y, width, height) {
  return x - width / 2 >= 2 && x + width / 2 <= 98 &&
    y - height / 2 >= 2 && y + height / 2 <= 98;
}

/** @param {IllustrationObject} object */
function rotationScale(object) {
  const {width, height, lineStroke} = illustrationFrame;
  const halfWidth = object.width * width / 200;
  const halfHeight = object.height * height / 200;
  let radius = Math.hypot(halfWidth, halfHeight);
  if (object.shape === 'ellipse') {
    radius = Math.max(halfWidth, halfHeight);
  } else if (object.points && (object.shape === 'polygon' || object.shape === 'line')) {
    radius = 0;
    for (let i = 0; i < object.points.length; i += 2) {
      const x = (object.points[i] / 50 - 1) * halfWidth;
      const y = (object.points[i + 1] / 50 - 1) * halfHeight;
      radius = Math.max(radius, Math.hypot(x, y));
    }
    if (object.shape === 'line') radius += lineStroke / 2;
  }
  // A full turn sweeps this radius in every direction. Keep one scale for the entire shot.
  const clearance = Math.min(
    Math.min(object.x - 2, 98 - object.x) * width / 100,
    Math.min(object.y - 2, 98 - object.y) * height / 100,
  );
  return Math.min(1, clearance / radius);
}


/** Fit generated geometry to the canvas before it can be approved. Saved plans are validated as written. */
export function fitGeneratedIllustration(value) {
  if (isDrawing(value)) return value;
  if (!value || typeof value !== 'object') return null;
  const plan = /** @type {Drawing} */ (value);
  if (!Array.isArray(plan.objects) || plan.objects.length > 14) return null;
  if (plan.objects.some(object => !object || !within(object.width, 2, 100) || !within(object.height, 2, 100) ||
      !within(object.x, 0, 100) || !within(object.y, 0, 100) ||
      !within(object.dx ?? 0, -100, 100) || !within(object.dy ?? 0, -100, 100))) return null;

  const objects = plan.objects.map(object => ({...object}));
  /** @type {Map<string | number, IllustrationObject[]>} */
  const groups = new Map();
  objects.forEach((object, index) => {
    // Equal displacement and delay are the generated plan's convention for parts that move together.
    const key = translates(object.action) ? [object.action, object.dx ?? 0, object.dy ?? 0, object.delay ?? 0].join(',') : index;
    const group = groups.get(key) ?? [];
    group.push(object);
    groups.set(key, group);
  });
  for (const group of groups.values()) {
    if (group.length === 1) {
      group[0].width = Math.min(92, group[0].width);
      group[0].height = Math.min(92, group[0].height);
    }
    const horizontal = translationRange(group, 'x', 'width');
    const vertical = translationRange(group, 'y', 'height');
    if (horizontal.min > horizontal.max || vertical.min > vertical.max) return null;
    const startX = clampToRange(0, horizontal);
    const startY = clampToRange(0, vertical);
    const endX = clampToRange(group[0].dx ?? 0, horizontal);
    const endY = clampToRange(group[0].dy ?? 0, vertical);
    for (const object of group) {
      object.x += startX;
      object.y += startY;
      if (translates(object.action)) {
        object.dx = endX - startX;
        object.dy = endY - startY;
      }
    }
  }
  const fitted = {...plan, objects};
  if (isIllustration(fitted)) return fitted;

  // Clamping an outward move at the edge can erase it. Reframe the whole shot
  // using both endpoints so connected parts keep their position and travel.
  if (!plan.objects.some(object => translates(object.action))) return null;
  const endpoints = plan.objects.flatMap(object => translates(object.action)
    ? [object, {...object, x: object.x + (object.dx ?? 0), y: object.y + (object.dy ?? 0)}]
    : [object]);
  const horizontal = translationRange(endpoints, 'x', 'width');
  const vertical = translationRange(endpoints, 'y', 'height');
  if (horizontal.min > horizontal.max || vertical.min > vertical.max) return null;
  const x = clampToRange(0, horizontal);
  const y = clampToRange(0, vertical);
  const reframed = {...plan, objects: plan.objects.map(o => ({...o, x: o.x + x, y: o.y + y}))};
  return isIllustration(reframed) ? reframed : null;
}

/** Stage a static generated drawing in layer order only when a redraw cannot provide motion.
 * @param {unknown} value
 */
export function stageStaticIllustration(value) {
  if (!value || typeof value !== 'object') return null;
  const plan = /** @type {Drawing} */ (value);
  if (!Array.isArray(plan.objects) || plan.objects.length < 2 || plan.objects.length > 14 ||
      !plan.objects.every(object => object?.action === 'still')) return null;
  return fitGeneratedIllustration({...plan, objects: plan.objects.map((object, index) => ({
    ...object, action: 'reveal', delay: Math.round(70 * index / (plan.objects.length - 1)),
  }))});
}

/** @param {IllustrationObject[]} group @param {'x' | 'y'} axis @param {'width' | 'height'} size */
function translationRange(group, axis, size) {
  let min = -Infinity;
  let max = Infinity;
  for (const object of group) {
    const margin = 2 + Math.ceil(object[size] / 2);
    min = Math.max(min, margin - object[axis]);
    max = Math.min(max, 100 - margin - object[axis]);
  }
  return {min, max};
}

function clampToRange(value, {min, max}) {
  return Math.max(min, Math.min(max, value));
}

/** @param {IllustrationObject} object */
export function illustrationPose(object, elapsed, availableFrames) {
  const window = Math.max(1, Math.min(illustrationMotionFrames, availableFrames));
  const time = Math.max(0, Math.min(1, elapsed / window));
  const progress = Math.max(0, Math.min(1, (time - (object.delay ?? 0) / 100) / .28));
  const eased = progress * progress * (3 - 2 * progress);
  // Repeat only processes that explicitly request continuous motion. Clock is 30 fps.
  const frames = Math.max(0, Math.min(elapsed, availableFrames) - window * (object.delay ?? 0) / 100);
  const travel = object.action === 'shuttle' ? (1 - Math.cos(frames * Math.PI / 60)) / 2 : eased;
  let scale = 1;
  if (object.action === 'beat') scale = 1 - .14 * Math.sin(frames * Math.PI / 36) ** 2;
  if (object.action === 'turn' || object.action === 'spin') scale = rotationScale(object);
  if (object.action === 'grow') scale = .15 + .85 * eased;
  if (object.action === 'pulse') scale = 1 - .22 * Math.sin(progress * Math.PI);
  return {
    x: object.x + (translates(object.action) ? (object.dx ?? 0) * travel : 0),
    y: object.y + (translates(object.action) ? (object.dy ?? 0) * travel : 0),
    scale,
    flowOffset: object.action === 'flow' ? -frames / 2 : 0,
    angle: object.action === 'spin' ? frames * 3 : object.action === 'turn' ? 360 * eased : 0,
    opacity: object.action === 'reveal' ? eased : 1,
  };
}
