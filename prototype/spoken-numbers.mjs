/** @type {Record<string, number>} */
const numberWords = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14,
  fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

const digits = Object.keys(numberWords).slice(0, 10).join("|");
const ones = Object.keys(numberWords).slice(1, 10).join("|");
const teens = Object.keys(numberWords).slice(10, 20).join("|");
const tens = Object.keys(numberWords).slice(20).join("|");
const underHundred = `(?:(?:${tens})(?:[ -](?:${ones}))?|${teens}|${digits})`;
const underThousand = `(?:(?:${ones}) hundred(?:(?: and)? ${underHundred})?|${underHundred})`;
/** @type {Record<string, number>} */
const scales = {trillion: 1e12, billion: 1e9, million: 1e6, thousand: 1e3};
export const wholeWords = `(?:${underThousand} (?:${Object.keys(scales).join("|")})(?: and)? )*${underThousand}(?: (?:${Object.keys(scales).join("|")}))?`;
const signPattern = "(?:[+−-]\\s*|(?:minus|negative|plus|positive)\\s+)";
const leadingSign = new RegExp("^" + signPattern);
export const amountPattern = `${signPattern}?(?:\\d+(?:,\\d{3})*(?:\\.\\d+|/\\d+)?|\\.\\d+|${wholeWords}(?: point (?:${digits})(?: (?:${digits}))*)?)`;
export const spokenTensHyphen = new RegExp("\\b(" + tens + ")-(?=(?:" + ones + ")\\b)", "gi");

/** @param {string} amount */
export function amountValue(amount) {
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
  let lastScale = Infinity;
  for (const word of whole.split(/[ -]/)) {
    if (word === "hundred") group *= 100;
    else if (Object.hasOwn(scales, word)) {
      const scale = scales[word];
      if (scale >= lastScale) return NaN;
      total += group * scale;
      lastScale = scale;
      group = 0;
    }
    else if (word !== "and") group += numberWords[word];
  }
  const fraction = decimal ? Number("0." + decimal.split(" ").map(word => numberWords[word]).join("")) : 0;
  return multiplier * (total + group + fraction);
}
