import { bridgeUnits, type BridgeMeasurement, type BridgeMeasurementKind, type BridgeUnit } from "./bridge-measurement-data.mjs";

const numberWords: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14,
  fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

const aliases: Record<BridgeUnit, string> = {
  coin: "coins?", penny: "penn(?:y|ies)", nickel: "nickels?", dime: "dimes?", quarter: "quarters?",
  washer: "washers?", weight: "weights?", book: "books?", mm: "mm|millimet(?:er|re)s?",
  cm: "cm|centimet(?:er|re)s?", m: "m|met(?:er|re)s?", inch: "inches|inch|in\\.", ft: "feet|foot|ft",
  mg: "mg|milligrams?", g: "g|grams?", kg: "kg|kilograms?", oz: "ounces?|oz", lb: "pounds?|lbs?", N: "newtons?|N",
};
const units = bridgeUnits.map(unit => aliases[unit]);
const unitPatterns = units.map(unit => new RegExp(`^(?:${unit})$`, "i"));
const digits = Object.keys(numberWords).slice(0, 10).join("|");
const ones = Object.keys(numberWords).slice(1, 10).join("|");
const teens = Object.keys(numberWords).slice(10, 20).join("|");
const tens = Object.keys(numberWords).slice(20).join("|");
const underHundred = `(?:(?:${tens})(?:[ -](?:${ones}))?|${teens}|${digits})`;
const underThousand = `(?:(?:${ones}) hundred(?:(?: and)? ${underHundred})?|${underHundred})`;
const wholeWords = `(?:${underThousand} thousand(?:(?: and)? ${underThousand})?|${underThousand})`;
const signPattern = "(?:[+−-]\\s*|(?:minus|negative|plus|positive)\\s+)";
const leadingSign = new RegExp("^" + signPattern);
const amountPattern = `${signPattern}?(?:\\d+(?:,\\d{3})*(?:\\.\\d+|/\\d+)?|\\.\\d+|${wholeWords}(?: point (?:${digits})(?: (?:${digits}))*)?)`;
const spokenTensHyphen = new RegExp("\\b(" + tens + ")-(?=(?:" + ones + ")\\b)", "gi");

function amountValue(amount: string): number {
  const signed = amount.toLowerCase().replaceAll(",", "");
  const sign = signed.match(leadingSign)?.[0].trim();
  const multiplier = sign && /^(?:[-−]|minus|negative)$/.test(sign) ? -1 : 1;
  const normalized = signed.replace(leadingSign, "");
  if (/^[\d.]/.test(normalized)) {
    const [numerator, denominator = "1"] = normalized.split("/");
    return multiplier * Number(numerator) / Number(denominator);
  }
  const [whole, decimal] = normalized.split(" point ");
  let total = 0;
  let group = 0;
  for (const word of whole.split(/[ -]/)) {
    if (word === "hundred") group *= 100;
    else if (word === "thousand") { total += group * 1000; group = 0; }
    else if (word !== "and") group += numberWords[word];
  }
  const fraction = decimal ? Number("0." + decimal.split(" ").map(word => numberWords[word]).join("")) : 0;
  return multiplier * (total + group + fraction);
}

const unitAlternatives = units.map(unit => "(?:" + unit + ")").join("|");
const lowerBound = "(" + amountPattern + ")(?:[\\s-]*(" + unitAlternatives + ")(?![\\p{L}\\p{N}]))?";
const measurementPattern = new RegExp(
  "(?<![\\p{L}\\p{N}.])(?:(?:between\\s+" + lowerBound + "\\s+and\\s+)|" +
  "(?:(?:from\\s+)?" + lowerBound + "(?:\\s+to\\s+|\\s*[-–—]\\s*)))?" +
  lowerBound + "(?![\\p{L}\\p{N}])",
  "giu",
);

const bridgeIdentifier = "\\b(?:\\d+|" + wholeWords + "|[a-z])\\b";
const identifier = new RegExp(bridgeIdentifier, "giu");
const sharedNamedBridges = new RegExp(
  "\\b(?:bridges|decks)\\s+(" + bridgeIdentifier + "(?:\\s*(?:,\\s*(?:and\\s+)?|and\\s+)" +
    bridgeIdentifier + ")+)",
  "giu",
);
const subjects = new RegExp(
  "\\b(?:(?<flat>flat|unfolded|plain)(?:\\s+(?:paper\\s+)?(?:bridges?|decks?|sheets?))?|" +
  "(?<folded>folded|accordion(?:[- ]folded)?|zig[- ]?zag)(?:\\s+(?:paper\\s+)?(?:bridges?|decks?|sheets?))?|" +
  "(?:bridge|deck)\\s+(?:(?:number|no\\.?)\\s+)?(?=(?<name>\\d+|" + wholeWords + "|[a-z])\\b)\\k<name>" +
  "(?![\\s-]*(?:" + unitAlternatives + ")(?![\\p{L}\\p{N}]))|" +
  "(?<shared>(?:both|each)\\s+(?:paper\\s+)?bridges?|per\\s+bridge))\\b",
  "giu",
);
const comparisonConnector = "and|but|while|whereas|versus|compared (?:with|to)";
const comparison = new RegExp(";|\\b(?:" + comparisonConnector + ")\\b", "i");
const clauseEnd = new RegExp("^\\s*(?:[,.!?;]|$|(?:" + comparisonConnector + ")\\b)", "i");
const sentenceEnd = /[!?\n]|\.(?=\s|$)/;
const reference = /\b(?:fig(?:ure)?\.?|table|diagram|illustration|photo|page|section|step|example)\s*(?:number\s+|no\.\s*|#\s*)?$/i;
const measurementVerbs = {
  load: "holds?|held|supports?|supported|carr(?:y|ies|ied)|bears?|bore|sustains?|sustained|takes?|took|withstands?|withstood|handles?|handled",
  deflection: "bends?|bent|deflects?|deflected|flex(?:es|ed)?|sags?|sagged|(?:bend|deflection) (?:is|was)",
  span: "spans?|spanned|stretches?|stretched|span (?:is|was)",
  weight: "weighs?|weighed|(?:weight|mass) (?:is|was)",
  height: "height (?:is|was)|stands?",
  width: "width (?:is|was)",
  length: "length (?:is|was)",
  thickness: "thickness (?:is|was)",
  count: "uses?|used",
  general: "measures?|measured",
  placement: "put|puts|places?|placed|adds?|added|sets?|stack(?:s|ed)?|loads?|loaded",
} as const;
type MeasurementOperation = keyof typeof measurementVerbs;
const measurementPredicates = Object.entries(measurementVerbs).map(([kind, verbs]) => [
  kind as MeasurementOperation, new RegExp("\\b(?:" + verbs + ")\\s+(?:(?:by|up to|at least|at most|about|around|roughly|exactly)\\s+)*$", "i"),
] as const);
const loadCountUnits = new Set<BridgeUnit>(["coin", "penny", "nickel", "dime", "quarter", "washer", "weight"]);
function operationAt(text: string, start: number) {
  const prefix = text.slice(0, start);
  return measurementPredicates.find(([, pattern]) => pattern.test(prefix))?.[0];
}
const labelDash = /^(?:\s*[–—]\s*|\s+-\s+|-\s*)/;
const spacedLabelDash = /^\s+-\s+/;
const listSeparator = /^\s*(?:,\s*(?:and\s+)?|and\s+)$/i;
const recipient = /^\s*(?:(?:go|goes|went|sit|sits|rest|rests|(?:was|were|is|are)\s+(?:placed|put|set|stacked|added))\s+)?(?:on|onto|to|for|under|with|across|by)\s+(?:the\s+)?$/i;

type Span = { start: number; end: number };
type Subject = Span & { subject: string };
type Amount = Span & { high: string; upperUnit?: string; lower?: string; lowerUnit?: string };

function adjacentList<T extends Span>(text: string, items: T[], start: number, end: number): T[] {
  const matches = items.filter(item => item.start >= start && item.end <= end);
  let first = matches.length - 1;
  while (first > 0 && listSeparator.test(text.slice(matches[first - 1].end, matches[first].start))) first--;
  return matches.slice(Math.max(0, first));
}

function respectiveMeasurements(text: string, subjects: Subject[], amounts: Amount[]) {
  const pairs = new Map<number, { subject: string; unit?: string; operation?: MeasurementOperation }>();
  const named = subjects.filter(mention => mention.subject !== "shared");
  let previous = 0;
  for (const marker of text.matchAll(/\brespectively\b/gi)) {
    const end = marker.index;
    const lastBreak = [...text.slice(previous, end).matchAll(/[!?;\n]|\.(?=\s)/g)]
      .filter(match => !amounts.some(amount => amount.start <= previous + match.index && previous + match.index < amount.end)).at(-1);
    const start = lastBreak ? previous + lastBreak.index + 1 : previous;
    previous = end + marker[0].length;
    let names = adjacentList(text, named, start, end);
    let values = adjacentList(text, amounts, start, end);
    if (!names.length || !values.length) continue;
    const namesLast = names.at(-1)!.end > values.at(-1)!.end;
    const last = namesLast ? names.at(-1)! : values.at(-1)!;
    if (!/^[\s,]*$/.test(text.slice(last.end, end))) continue;
    if (namesLast) {
      values = adjacentList(text, amounts, start, names[0].start);
      if (!values.length || !recipient.test(text.slice(values.at(-1)!.end, names[0].start))) continue;
    } else {
      names = adjacentList(text, named, start, values[0].start);
    }
    if (names.length < 2 || names.length !== values.length || new Set(names.map(name => name.subject)).size !== names.length) continue;
    const explicitUnits = values.flatMap(value => [value.lowerUnit, value.upperUnit]).filter(unit => unit !== undefined);
    const sharedUnit = new Set(explicitUnits.map(unitIndex)).size === 1 ? explicitUnits[0] : undefined;
    const operation = operationAt(text, values[0].start);
    values.forEach((value, index) => pairs.set(value.start, { subject: names[index].subject, unit: sharedUnit, operation }));
  }
  return pairs;
}

function bridgeName(name: string) {
  if (/^\d+$/.test(name)) return name.replace(/^0+(?=\d)/, "");
  return /^[a-z]$/i.test(name) ? name.toLowerCase() : String(amountValue(name));
}

function measurementCandidates(text: string, label: boolean) {
  // Distinguish a compound number such as twenty-three from a written range.
  text = text.replace(spokenTensHyphen, "$1 ");
  const mentions = Array.from(text.matchAll(subjects), match => {
    const { name, flat, folded } = match.groups ?? {};
    const subject = name ? bridgeName(name)
      : flat ? "flat" : folded ? "folded" : "shared";
    return { start: match.index, end: match.index + match[0].length, subject, named: Boolean(name) };
  });
  for (const match of text.matchAll(sharedNamedBridges)) {
    const names = match[1];
    const start = match.index + match[0].length - names.length;
    for (const name of names.matchAll(identifier)) {
      const index = start + name.index;
      mentions.push({ start: index, end: index + name[0].length, subject: bridgeName(name[0]), named: true });
    }
  }
  mentions.sort((a, b) => a.start - b.start);
  // Mask numbered or lettered identifiers and their label separators without moving the surrounding offsets.
  let offset = 0;
  let search = "";
  for (const mention of mentions) {
    const separator = mention.named ? labelDash : label ? spacedLabelDash : undefined;
    const dash = separator ? text.slice(mention.end).match(separator)?.[0] ?? "" : "";
    if (!mention.named && !dash) continue;
    const start = mention.named ? mention.start : mention.end;
    const end = mention.end + dash.length;
    search += text.slice(offset, start) + " ".repeat(end - start);
    offset = end;
  }
  search += text.slice(offset);
  const amounts: Amount[] = Array.from(search.matchAll(measurementPattern), match => {
    const [phrase, betweenLow, betweenUnit, fromLow, fromUnit, high, highUnit] = match;
    const start = match.index;
    const lowerUnit = betweenUnit ?? fromUnit;
    return { start, end: start + phrase.length, high, lower: betweenLow ?? fromLow, lowerUnit, upperUnit: highUnit ?? lowerUnit };
  });
  const ordered = respectiveMeasurements(text, mentions, amounts);
  return amounts.flatMap(amount => {
    const { start, end } = amount;
    const paired = ordered.get(start);
    if (paired) return [{ ...amount, subject: paired.subject, upperUnit: amount.upperUnit ?? paired.unit, operation: paired.operation }];
    const preceding = mentions.filter(mention => mention.end <= start).at(-1);
    const following = mentions.find(mention => mention.start >= end);
    const before = preceding ? text.slice(preceding.end, start) : "";
    const after = following ? text.slice(end, following.start) : "";
    const mentionsRecipient = following && (recipient.test(after) ||
      (following.subject === "shared" && !after.trim()));
    const newSentence = /[.!?;](?=\s)|\n/.test(before);
    const continuesSubject = /[.!?]\s+(?:it|its)\b[^.!?]*$/i.test(before);
    const subject = mentionsRecipient ? following.subject : newSentence && !continuesSubject ? "" : preceding?.subject ?? "";
    const tail = text.slice(mentionsRecipient ? following.end : end);
    const prefix = text.slice(0, start);
    const operation = operationAt(text, start) ?? (mentionsRecipient ? "placement" : undefined);
    const elliptical = preceding && !newSentence && /^\s*[:–—]?\s*$/.test(before);
    if (!amount.upperUnit && (!subject || subject === "shared" || !clauseEnd.test(tail) ||
        (!operation && !elliptical) || reference.test(prefix))) return [];
    return [{ ...amount, subject, operation }];
  });
}

function unitIndex(unit: string) {
  return unitPatterns.findIndex(pattern => pattern.test(unit));
}

type Observation = {key: string; subject: string; unit: BridgeUnit; kind?: BridgeMeasurementKind};

function observations(text: string, label = false) {
  const candidates = measurementCandidates(text, label);
  const found: Observation[] = [];
  for (const candidate of candidates) {
    const { start, end, subject, high, lower, lowerUnit } = candidate;
    let unit: string | undefined = candidate.upperUnit;
    if (!unit) {
      const possibleUnits = new Map<number, string>();
      for (const other of candidates) {
        if (!other.subject || other.subject === "shared" || subject === other.subject || !other.upperUnit) continue;
        if (candidate.operation && other.operation !== candidate.operation) continue;
        const between = other.start < start ? text.slice(other.end, start) : text.slice(end, other.start);
        if (sentenceEnd.test(between) || !comparison.test(between)) continue;
        const otherUnit = unitIndex(other.upperUnit);
        if (!other.lowerUnit || unitIndex(other.lowerUnit) === otherUnit) possibleUnits.set(otherUnit, other.upperUnit);
      }
      if (possibleUnits.size !== 1) continue;
      unit = possibleUnits.values().next().value;
    }
    if (!unit) continue;
    const upper = measurementKey(high, unit);
    const bottom = lower ? measurementKey(lower, lowerUnit ?? unit) : undefined;
    if (!upper || (lower && !bottom)) continue;
    const key = bottom ? `${bottom}–${upper}` : upper;
    const canonicalUnit = bridgeUnits[unitIndex(unit)];
    const operation = candidate.operation;
    const kind = canonicalUnit === "book" && operation !== "load" ? "count" : operation === "placement" ? "load"
      : operation && operation !== "general" ? operation : loadCountUnits.has(canonicalUnit) ? "load" : undefined;
    found.push({key, subject, unit: canonicalUnit, kind});
  }
  return found;
}

function measurementMap(facts: Pick<Observation, "key" | "subject">[]) {
  const result = new Map<string, Set<string>>();
  for (const {key, subject} of facts) {
    const assigned = result.get(key) ?? new Set<string>();
    assigned.add(subject);
    result.set(key, assigned);
  }
  return result;
}

function measurementKey(amount: string, unit: string) {
  const value = amountValue(amount);
  if (Number.isFinite(value)) return `${value}:${unitIndex(unit)}`;
}

export function labelsMatchBridgeMeasurements(narration: string, labels: string[]) {
  return measurementMapsMatch(measurementMap(observations(narration)), measurementMap(labels.flatMap(label => observations(label, true))));
}

export function hasNarratedBridgeMeasurements(narration: string, resultsOnly = false) {
  return observations(narration).some(fact => !resultsOnly || fact.kind === "load" || (fact.subject && fact.unit !== "book"));
}

export function narratedBridgeMeasurementsMatch(narration: string, facts: BridgeMeasurement[]) {
  const expected = observations(narration);
  const actual = facts.map(fact => {
    const unit = bridgeUnits.indexOf(fact.unit);
    const key = fact.range ? `${fact.range.min}:${unit}–${fact.range.max}:${bridgeUnits.indexOf(fact.range.maxUnit ?? fact.unit)}` :
      `${fact.value}:${unit}`;
    const subject = fact.bridgeId === "both" ? "shared" : fact.bridgeId === "single" ? "" : fact.bridgeId.toLowerCase();
    return {key, subject, kind: fact.kind};
  });
  if (!measurementMapsMatch(measurementMap(expected), measurementMap(actual))) return false;
  const relates = (observed: Observation, fact: typeof actual[number]) =>
    observed.key === fact.key && (!observed.subject || observed.subject === fact.subject ||
      (observed.subject === "shared" && (fact.subject === "flat" || fact.subject === "folded")));
  return expected.every(observed => !observed.kind ||
    actual.some(fact => relates(observed, fact) && (!fact.kind || observed.kind === fact.kind))) &&
    actual.every(fact => {
      const related = expected.filter(observed => relates(observed, fact));
      return !fact.kind || !related.some(observed => observed.kind) || related.some(observed => observed.kind === fact.kind);
    });
}

function measurementMapsMatch(expected: Map<string, Set<string>>, actual: Map<string, Set<string>>) {
  if (!expected.size) return true;
  return expected.size === actual.size && [...expected].every(([value, assigned]) => {
    const labeled = actual.get(value);
    if (!labeled) return false;
    if (assigned.has("shared") && !labeled.has("shared") && !(labeled.has("flat") && labeled.has("folded"))) return false;
    return [...assigned].every(subject => !subject || subject === "shared" || labeled.has(subject)) &&
      (assigned.has("") || assigned.has("shared") || [...labeled].every(subject => assigned.has(subject)));
  });
}
