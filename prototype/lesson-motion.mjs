import {amountPattern, amountValue} from './spoken-numbers.mjs';

// Match the whole subject after removing common lesson framing. A noun used
// as a modifier in a longer title is insufficient evidence for a fixed circuit.
function circuitTopic(subject) {
  return new RegExp('^(?:(?:how(?: does| do)?|explain|understanding) )?(?:(?:a|an|the) )?(?:' +
    subject.source + ')(?: explained| basics| for beginners| for kids)?$', 'i');
}

// Without "blood", only accept pump as a verb in an explicit how-question.
// Standalone noun phrases such as "a heart pump" may describe a device.
const heartSubject = circuitTopic(/(?:human )?heart(?: works?| beats?| circulates?| (?:pumps?|circulates?) blood(?: (?:through|around) the body)?)?|blood (?:flows?|circulation) through (?:the |a )?(?:human )?heart|(?:cardiac cycle|pulmonary circulation)(?: works?)?/);
const pumpingQuestion = /^how (?:does (?:the |a )?(?:human )?heart pump|(?:the |a )?(?:human )?heart pumps)$/i;

// Named shots carry the same geometry through preview, approval and export.
export const lessons = {
  lift: {
    topic: /\bhydraulic (?:car |vehicle |auto |garage )?(?:jack|lift)s?\b/i,
    actions: {
      setup: 'Trace the connected fluid chambers beneath the car and identify both pistons.',
      press: 'Press the narrow piston. The fluid level drops on the left and lifts the platform slightly.',
      rise: 'Continue the stroke. The wider piston raises the platform and car together.',
      lower: 'Lower the platform and car together as fluid returns to the narrow cylinder.',
    },
  },
  water: {
    topic: /\b(?:water|hydrologic(?:al)?) cycle\b/i,
    actions: {
      evaporate: 'Trace rising water vapor above the sunlit lake.',
      condense: 'Cool the rising vapor and form a cloud of tiny droplets.',
      rain: 'Show precipitation from the cloud onto the mountain.',
      collect: 'Follow runoff downhill along the stream into the lake.',
    },
  },
  dns: {
    topic: /\b(?:DNS|domain name system)\b/i,
    actions: {
      query: 'Send a domain lookup from the browser to the resolver.',
      lookup: 'Follow an uncached query from the resolver to the name server.',
      reply: 'Send the address back through the resolver to the browser.',
      connect: 'Use the address to connect directly to the web server.',
    },
  },
  compound: {
    topic: /\bcompound(?:ing)? interest\b/i,
    actions: {
      principal: 'Start a stack of coins representing the original deposit.',
      earn: 'Add the first interest coins above the original deposit.',
      reinvest: 'Keep the earned coins in the balance as the next period begins.',
      grow: 'Highlight interest earned on earlier interest in the growing stack.',
    },
  },
  fridge: {
    topic: circuitTopic(/(?:fridges?|refrigerators?)(?: works?| cools?(?: food)?| keeps? food cold)?|(?:refrigeration cycle|vapou?r[ -]compression refrigeration)(?: works?)?/),
    actions: {
      absorb: 'Follow cold refrigerant through the inside coil as it absorbs heat from the food compartment.',
      compress: 'Follow vapor into the compressor at the bottom, where pressure and temperature rise.',
      release: 'Trace the hot refrigerant through the outside coil as heat escapes into the room.',
      expand: 'Pass liquid through the top expansion valve and follow the cooled mixture into the inside coil.',
    },
  },
  heart: {
    topic: new RegExp(heartSubject.source + '|' + pumpingQuestion.source, 'i'),
    actions: {
      return: 'Follow oxygen-poor blood from the body into the right atrium and down to the right ventricle.',
      lungs: 'Trace blood from the right ventricle to the lungs where it picks up oxygen.',
      fill: 'Follow oxygen-rich blood from the lungs into the left atrium and down to the left ventricle.',
      pump: 'Watch the left ventricle contract and drive blood through the aorta to the body.',
    },
  },
  zipper: {
    topic: /^(?:how (?:does )?)?(?:a |the )?(?:zipper|zip fastener)s?(?: works?| joins? (?:two rows of )?teeth| closes?| opens? and closes?)?$/i,
    actions: {
      separate: 'Show two separated rows of alternating teeth above a zipper slider.',
      guide: 'Move the slider upward and guide the fabric edges toward one another.',
      lock: 'Continue upward as alternating teeth interlock behind the slider.',
      unzip: 'Reverse the slider to separate the joined rows with the wedge.',
    },
  },
  pinhole: {
    topic: /^(?:(?:why|how) (?:does )?)?(?:a |the )?pinhole cameras?(?: works?| (?:flips?|inverts?) (?:an? |the )?images?)?$/i,
    actions: {
      box: 'Show a two-color upright arrow facing a dark camera box with one tiny opening.',
      top: 'Trace the golden ray from the top of the arrow through the opening to the lower screen.',
      bottom: 'Trace the cyan ray from the bottom through the same opening to the upper screen.',
      image: 'Reveal the inverted arrow on the screen where the two rays arrive.',
    },
  },
  pendulum: {
    topic: /^(?:how (?:does )?)?(?:a |the )?(?:simple )?pendulums?(?: works?| swings?| transfers? energy| converts? energy)?$/i,
    actions: {
      raise: 'Raise the bob leftward on a taut string, increasing potential energy.',
      fall: 'Release the bob and follow its arc to the lowest point as kinetic energy increases.',
      climb: 'Follow the bob to the right turning point as it slows down.',
      swing: 'Watch an ideal frictionless pendulum exchange potential and kinetic energy over repeated swings.',
    },
  },
  pulley: {
    topic: /^(?:how (?:does )?)?(?:a |the )?(?:single )?fixed pulleys?(?: works?| changes? (?:the )?direction of force)?$/i,
    actions: {
      setup: 'Show a rope over a fixed wheel, connecting a box on the left to a handle on the right.',
      pull: 'Pull the right handle down as the wheel rotates clockwise and the load rises.',
      lift: 'Continue pulling, highlighting equal travel in opposite directions.',
      lower: 'Let the handle rise under control as the load descends and the wheel reverses.',
    },
  },
};

/** @typedef {{lesson: keyof typeof lessons, step: string}} Simulation */
/** @param {unknown} value @returns {value is Simulation} */
export function isSimulation(value) {
  if (!value || typeof value !== 'object') return false;
  const {lesson, step} = /** @type {Simulation} */ (value);
  return typeof lesson === 'string' && Object.hasOwn(lessons, lesson) &&
    typeof step === 'string' && Object.hasOwn(lessons[lesson].actions, step);
}

function matchLesson(title) {
  const normalized = title.trim().replace(/[.!?]+$/, '').trim().replace(/\s+/g, ' ');
  return Object.entries(lessons).find(([, lesson]) => lesson.topic.test(normalized));
}

export function lessonFor(title) {
  return matchLesson(title)?.[1];
}

export function lessonPrompt(title) {
  const lesson = lessonFor(title);
  if (!lesson) return '';
  const limit = lesson === lessons.compound
    ? 'Use the coin stack only for qualitative explanations. If any scene gives an amount, choose custom throughout the lesson and keep balances consistent across scenes. ' : '';
  return limit + 'For this subject use illustrated scenes. When compatible with the brief, teach these four shots in order, one per scene. Set shot to its key. Use shot custom for unrelated scenes or incompatible visuals. Use a short unique cue just before each action. ' + JSON.stringify(lesson.actions);
}

export function selectedShot(title, shot) {
  const entry = matchLesson(title);
  if (!entry) return;
  const illustration = {lesson: entry[0], step: shot};
  if (!isSimulation(illustration)) return;
  return {illustration, motion: Object.entries(entry[1].actions).find(([key]) => key === shot)?.[1]};
}

export const clamp = n => Math.min(1, Math.max(0, n));
export function ease(t) {
  const u = clamp(t);
  return u * u * (3 - 2 * u);
}

// Match amounts rather than every number in the script. A scene number,
// a person count or "one important idea" doesn't describe the balance.
const amount = '(?:' + amountPattern + '|dozen|half|quarter)';
const units = /(?:coins?|dollars?|penn(?:y|ies)|cents?|rupees?|pounds?|euros?|usd|inr|percent(?:age points?)?|per cent)\b/.source;
const financialQuantity = new RegExp([
  '[$\u20ac\u00a3\u20b9]\\s*' + amount,
  '\\b' + amount + '\\s*%',
  '\\b(?:' + amount + '|a|an|another|single)\\s+(?:(?:extra|additional|original|initial|more|new|gold|silver|earned)\\s+)*' + units,
  '\\b(?:deposit|invest|save|earn|contribute|withdraw|balance|principal|interest|rate|amount|total|coins?)\\s+(?:(?:of|is|was|to|becomes|equals|grows to|rises to|starts at)\\s+)?' +
    amount + '\\b(?=\\s*(?:[.,!?;:]|$|and\\b|in\\b|at\\b|from\\b|to\\b|per\\b))',
  '\\b(?:balance|deposit|money|principal|investment)\\s+(?:doubles?|triples?)\\b',
].join('|'), 'g');

// Include the operation even when a spoken quantity omits "coins" ("earn 2 more").
const balanceStatement = /(?:balance|total)\s+(?:(?:is|was|equals|becomes|reaches|stands at|grows to|rises to|falls to|drops to|of)\s+(?:now\s+)?|now\s+(?:is|stands at|equals)\s+)|(?:now\s+)?(?:have|has)\s+(?:now\s+)?/.source;
const statedBalance = new RegExp('\\b(?:' + balanceStatement + ')(' + amount + '|a)\\s+coins?\\b', 'gi');
const coinAction = new RegExp('\\b(start(?:s)? with|deposit|add|earn|receive|gain|remove|withdraw|spend|lose|subtract)s?\\s+(' +
  amount + '|a|another)\\s+(?:(?:original|extra|additional|new|gold|silver|more)\\s+)*' +
  '(?:coins?\\b|more\\b(?!\\s+(?:years?|months?|days?|percent|dollars?)\\b))', 'gi');

function coinCount(value) {
  if (value === 'a' || value === 'another') return 1;
  if (value === 'dozen') return 12;
  return amountValue(value);
}

// Preserve source ranges for scoped legacy edits. Consumers that only need
// arithmetic use coinOperations so offsets never become transaction metadata.
export function coinOperationRanges(scene, opening = false) {
  const text = String(scene.narration ?? '').toLowerCase();
  const matches = [...text.matchAll(coinAction)];
  const balances = [...text.matchAll(statedBalance)];
  /** @type {Array<{index:number, end:number, operation:'set'|'add'|'subtract'|'multiply', amount:number, statement?:boolean}>} */
  const steps = matches.map(({0: phrase, 1: verb, 2: number, index}) => ({
    index, end: index + phrase.length,
    operation: /^(remove|withdraw|spend|lose|subtract)/.test(verb) ? 'subtract' :
      verb.startsWith('start') ? 'set' : 'add',
    amount: coinCount(number),
  }));
  const multiplier = /\b(?:(?:balance|deposit|money|principal|investment|coins?|total)\s+(?:now\s+)?(doubles?|triples?)|(double|triple)\s+(?:(?:the|your|our|my)\s+)?(?:balance|deposit|money|principal|investment|coins?|total))\b/g;
  for (const match of text.matchAll(multiplier)) {
    if (/\b(?:not|never|don’t|don't|avoid)\s+(?:ever\s+)?$/.test(text.slice(0, match.index))) continue;
    steps.push({index: match.index, end: match.index + match[0].length, operation: 'multiply', amount: (match[1] ?? match[2]).startsWith('d') ? 2 : 3});
  }
  const result = new RegExp('\\b(?:doubles?|triples?)\\s+to\\s+(' + amount + ')\\s+coins?\\b', 'gi');
  for (const match of text.matchAll(result)) balances.push(match);
  for (const match of balances) {
    steps.push({index: match.index, end: match.index + match[0].length, statement: true, operation: 'set', amount: coinCount(match[1])});
  }
  steps.sort((a, b) => a.index - b.index);
  if (opening) {
    const initial = text.slice(0, steps[0]?.index ?? text.length)
      .match(new RegExp('\\b(' + amount + ')\\s+(?:(?:original|initial)\\s+)?coins?\\b'));
    if (initial) steps.unshift({index: initial.index, end: initial.index + initial[0].length, operation: 'set', amount: coinCount(initial[1])});
    else if (steps.length && steps[0].index === matches[0]?.index && matches[0][1] === 'deposit') {
      steps[0].operation = 'set';
    }
  }
  return steps;
}

export function coinOperations(scene, opening = false) {
  return coinOperationRanges(scene, opening).map(({index, end, ...step}) => step);
}

export function amountSignature(scene) {
  const amounts = [scene.title, scene.narration].map(text =>
    (String(text ?? '').toLowerCase().replace(/\s+/g, ' ').match(financialQuantity) ?? []).join('|')
  ).filter(Boolean).join('|');
  const operations = coinOperations(scene);
  return operations.length ? JSON.stringify({amounts, operations}) : amounts;
}

export function needsCustomAmounts(title, scenes) {
  return Boolean(amountSignature({title})) || scenes.some(scene => amountSignature(scene));
}

export class CompoundAmountError extends Error {
  constructor() {
    super('This coin animation is illustrative. Request a revision with a custom drawing for the exact amounts.');
  }
}

export const inputCylinder = {opening: 362, handleHeight: 23, handleOffset: 210};

export function liftPose(step, time) {
  const p = ease(time);
  const stroke = step === 'lower' ? 1 - p : step === 'rise' ? .25 + .75 * p : step === 'press' ? .25 * p : 0;
  // Illustrative 3:1 piston area ratio. The swept volumes must agree.
  const small = 390 + stroke * 150;
  return {small, large: 390 - stroke * 50, handle: small - inputCylinder.handleOffset};
}
