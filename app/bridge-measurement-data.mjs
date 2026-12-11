export const bridgeUnits = /** @type {const} */ ([
  "coin", "penny", "nickel", "dime", "quarter", "washer", "weight", "book",
  "mm", "cm", "m", "inch", "ft", "mg", "g", "kg", "oz", "lb", "N",
]);
export const bridgeMeasurementKinds = /** @type {const} */ ([
  "load", "deflection", "span", "weight", "height", "width", "length", "thickness", "count",
]);

/** @typedef {typeof bridgeUnits[number]} BridgeUnit */
/** @typedef {typeof bridgeMeasurementKinds[number]} BridgeMeasurementKind */
/** @typedef {{bridgeId: string, unit: BridgeUnit, kind?: BridgeMeasurementKind} & (
 * {value: number, range?: never} | {value?: never, range: {min: number, max: number, maxUnit?: BridgeUnit}}
 * )} BridgeMeasurement */

/** @type {Partial<Record<BridgeUnit, string>>} */
const countPlurals = {
  coin: "coins", penny: "pennies", nickel: "nickels", dime: "dimes", quarter: "quarters",
  washer: "washers", weight: "weights", book: "books", inch: "inches",
};

const lengthsInMm = {mm: 1, cm: 10, m: 1000, inch: 25.4, ft: 304.8};
const massesInGrams = {mg: .001, g: 1, kg: 1000, oz: 28.349523125, lb: 453.59237};

/** @param {number} value @param {BridgeUnit} unit */
function unitLabel(value, unit) {
  return Math.abs(value) === 1 ? unit : countPlurals[unit] ?? unit;
}

/** @param {BridgeMeasurement} measurement */
function measurementLabel(measurement) {
  const { bridgeId, unit, value, range, kind } = measurement;
  const bridge = bridgeId === "flat" ? "Flat" : bridgeId === "folded" ? "Folded" :
    bridgeId === "single" ? "Bridge" : `Bridge ${bridgeId}`;
  const subject = kind ? (bridgeId === "both" ? `${kind[0].toUpperCase()}${kind.slice(1)} per bridge` : `${bridge} ${kind}`)
    : bridgeId === "both" ? "Per bridge" : bridgeId === "flat" || bridgeId === "folded" ? `${bridge} bridge` : bridge;
  if (!range) return `${subject}: ${value} ${unitLabel(value, unit)}`;
  if (range.maxUnit) return `${subject}: ${range.min} ${unitLabel(range.min, unit)}–${range.max} ${unitLabel(range.max, range.maxUnit)}`;
  return `${subject}: ${range.min}–${range.max} ${countPlurals[unit] ?? unit}`;
}

/** @param {{bridgeMeasurements?: BridgeMeasurement[], labels?: string[]}} parameters */
export function bridgeVisualLabels(parameters) {
  return parameters.bridgeMeasurements?.map(measurementLabel) ?? parameters.labels;
}

/** @param {unknown} value @returns {value is number} */
function finite(value) {
  return typeof value === "number" && Number.isFinite(value);
}

/** @param {number} min @param {BridgeUnit} unit @param {number} max @param {BridgeUnit} maxUnit */
function orderedRange(min, unit, max, maxUnit) {
  if (unit === maxUnit) return min <= max;
  return [lengthsInMm, massesInGrams].some(scale => {
    const lowerScale = scale[unit];
    const upperScale = scale[maxUnit];
    return lowerScale && upperScale && min * lowerScale <= max * upperScale;
  });
}

/** @param {unknown} value @returns {BridgeMeasurement[] | undefined} */
export function readBridgeMeasurements(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 4) return;
  /** @type {BridgeMeasurement[]} */
  const measurements = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return;
    const { bridgeId, unit, kind, value: amount, range } = item;
    if (typeof bridgeId !== "string" || !bridgeUnits.includes(unit) ||
        (kind !== undefined && !bridgeMeasurementKinds.includes(kind))) return;
    const id = bridgeId.trim().toLowerCase();
    if (!/^(?:single|flat|folded|both|[a-z]|\d+)$/.test(id)) return;
    const canonicalId = id.replace(/^0+(?=\d)/, "").replace(/^[a-z]$/, letter => letter.toUpperCase());
    const fact = {bridgeId: canonicalId, unit, ...(kind ? {kind} : {})};
    if (range === undefined && finite(amount)) {
      measurements.push({ ...fact, value: amount });
    } else if (amount === undefined && range && typeof range === "object" &&
        finite(range.min) && finite(range.max) &&
        (range.maxUnit === undefined || bridgeUnits.includes(range.maxUnit)) &&
        orderedRange(range.min, unit, range.max, range.maxUnit ?? unit)) {
      const maxUnit = range.maxUnit === unit ? undefined : range.maxUnit;
      measurements.push({ ...fact, range: { min: range.min, max: range.max, ...(maxUnit ? {maxUnit} : {}) } });
    } else {
      return;
    }
  }
  const labels = measurements.map(measurementLabel);
  if (labels.some(label => label.length > 34) || new Set(labels).size !== labels.length) return;
  return measurements;
}
