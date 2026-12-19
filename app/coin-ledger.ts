import { allowedTemplate, coinMarker } from "./coin-narration.js";
import { coinOperationRanges, coinOperations } from "../prototype/lesson-motion.mjs";
import { amountPattern } from "../prototype/spoken-numbers.mjs";
import type { CoinTransaction } from "./storyboard-types.js";

type Step = Pick<CoinTransaction, "operation" | "amount"> & { statement?: boolean };
type Input = { coinSource?: unknown; narration?: unknown; coinSteps?: unknown; transactions?: unknown; bridgeMeasurements?: unknown };

const quantity = new RegExp("\\b" + amountPattern + "\\b|\\d|[=+×÷%$€£₹]", "i");
// Counted people, teaching points and time spans do not state a balance.
const contextualCounts = new RegExp("\\b" + amountPattern +
  "\\s+(?:(?:important|simple|key|helpful|useful|different)\\s+)?(?:ideas?|lessons?|examples?|steps?|points?|rules?|reasons?|friends?|people|students?|days?|weeks?|months?|years?)\\b", "gi");
const arithmetic = /\b(?:doubl(?:e[sd]?|ing)|tripl(?:e[sd]?|ing)|twice|half|halv\w+|multipl(?:y|ies|ied|ying|ication)|divid\w+|subtract\w*|add(?:s|ed|ing)?|minus|plus|equals?|unchanged|stays? the same)\b/i;
const financialSubject = /\b(?:balances?|accounts?|totals?|coins?|savings?|money|funds?|wallet|amount|cash|left|leaves|remain\w*|worth|owe\w*)\b/i;
const outcome = /\b(?:empty|emptied|nothing|none|gone|depleted|exhausted|broke|richer|poorer|fewer|more|less|larger|smaller|lower|higher|greater|lost|gained|spent|removed|deposited|withdrew|unchanged)\b/i;
const assertedChange = /\b(?:balance|account|total|savings|amount|funds?|coins?)\s+(?:(?:now|has|have|will|still|just)\s+)*(?:falls?|drops?|rises?|decreases?|increases?|grows|grew|rose|risen|fell|fallen|dropped|grown|increased|decreased|shrinks?|shrank|vanishes?|went (?:up|down))\b/i;

// The plan and the content identify an account, independently of the lesson title.
// A coin used as a physical load is not an account transaction.
export function hasCoinLedger(scenes: Input[]) {
  if (scenes.some(s => s.transactions !== undefined ||
      (s.coinSteps !== undefined && (!Array.isArray(s.coinSteps) || s.coinSteps.length)))) return true;
  const text = scenes.filter(s => !s.bridgeMeasurements).map(s => String(s.narration ?? "")).join(" ");
  return text.includes(coinMarker) || (/\bcoins?\b/i.test(text) &&
    (/\b(?:balance|account|savings?|deposit\w*|withdraw\w*|earn\w*|spend\w*|interest|money)\b/i.test(text) ||
      scenes.some(s => !s.bridgeMeasurements && coinOperations(s).length)));
}

// A result may be expressed without any amount ("didn't change", "have
// nothing"). Keep result predicates in the generated part of the narration.
const statePredicate = /\b(?:balance|account|total|savings|funds?|money|amount|it)\s+(?:(?:now|still|just|already|has|have|had|did|does|will|would|is|was|are|were|remains?|remained|stays?|stayed|not|never|exactly|the|as|before|completely)\s+)*(?:same|constant|unchanged|equal|different|stable|changed?|changes|changing|intact|identical)\b/i;
const ownership = /\b(?:you|we|they|i|he|she)\s+(?:(?:now|still|only|already|just|currently|have|has|had|are|is|am|own|owns|got|hold|holds|left|with)\s+)+(?:nothing|none|broke|less|more|fewer|no money|no coins?)\b/i;

function hasExtraClaim(text: string) {
  // Remove only the instructional modifier, never the rest of the clause:
  // "Learn more about why the balance fell" still contains an outcome.
  const prose = text.replaceAll(coinMarker, ".")
    .replace(/[’']/g, "'").replace(/n't\b/gi, " not")
    .replace(/\b(learn|read|find out|discover|explore|understand|teach|explain)\s+more\s+about\b/gi, "$1 about");
  return prose.split(/[.!?;\n]+/).some(clause => {
    const financial = financialSubject.test(clause);
    const numeric = quantity.test(clause.replace(contextualCounts, ""));
    return statePredicate.test(clause) || ownership.test(clause) || assertedChange.test(clause) ||
      (financial && (outcome.test(clause) || /\bno\s+(?:money|coins?|funds?|change)\b/i.test(clause))) ||
      /\b(?:nothing left|all gone|nothing remains|no change in)\b/i.test(clause) ||
      (numeric && (financial || /\b(?:times|makes?|leaves?|results?|gives?|have|has|had)\b|[=+×÷]/i.test(clause))) ||
      (arithmetic.test(clause) && (numeric || financial || /\b(?:it|that|this|them|unchanged|same)\b/i.test(clause)));
  });
}

export function accountLabels(n: number) {
  return ["Account balance", n + (n === 1 ? " coin" : " coins")];
}

export function describeCoins(template: string, entries: CoinTransaction[]) {
  const words = entries.map(({operation, amount, resultingBalance}) => {
    const quantity = accountLabels(amount)[1];
    const result = "The balance is now " + accountLabels(resultingBalance)[1] + ".";
    switch (operation) {
      case "set": return "Start with " + quantity + ".";
      case "hold": return result;
      case "multiply": return "Multiply the balance by " + amount + ". " + result;
      case "add": return "Add " + quantity + ". " + result;
      case "subtract": return "Remove " + quantity + ". " + result;
    }
  });
  const parts = template.split(coinMarker);
  const phrases = parts.length === 2 ? [words.join(" ")] : words;
  return phrases.reduce((spoken, phrase, index) => {
    let following = parts[index + 1];
    // Keep the purpose of an addition or withdrawal with the amount it
    // describes, before the generated balance sentence.
    const purpose = following.match(/^\s+(?:for|from|to|on)\s+[^.!?;]+(?=\.|$)/);
    if (purpose && /^(?:Add|Remove) /.test(phrase)) {
      phrase = phrase.replace(". The balance", () => purpose[0] + ". The balance");
      following = following.slice(purpose[0].length);
    }
    const continues = /^(?:[.,;:!?]|\s+(?:because|since|when|if|as|so|and|but|while|after|before|for|from|to|by|with|during|in|on)\b)/;
    if (continues.test(following)) phrase = phrase.replace(/\.$/, "");
    return spoken + phrase + following;
  }, parts[0]);
}

// Upgrade only the unchanged suffix of a scoped edit. Replay actions, never
// the old calculated result. A repeated result is an assertion, not a reset.
export function legacyCoinPlan(narration: string, rows: CoinTransaction[]) {
  // The qualitative animation's growth cue cannot describe a carried balance.
  narration = narration.replaceAll("Watch the balance grow.", "Watch the account closely.");
  const matches = coinOperationRanges({narration});
  if (!matches.length) {
    return {narration: coinMarker + " " + narration, coinSteps: [{operation: "hold", amount: 0}]};
  }
  const steps: Step[] = [];
  let template = "";
  let cursor = 0;
  for (const [index, match] of matches.entries()) {
    // "doubles to six coins" has overlapping action and result ranges.
    if (match.index < cursor) {
      cursor = Math.max(cursor, match.end);
      continue;
    }
    const row = rows[index];
    if (!row) return undefined;
    const prefix = narration.slice(cursor, match.index)
      .replace(/\b(?:the|your|my|our|you|we|i)\s+$/i, "");
    template += prefix + coinMarker;
    cursor = match.end;
    steps.push("statement" in match && row.amount === row.startingBalance
      ? {operation: "hold", amount: 0}
      : {operation: row.operation, amount: row.amount});
  }
  return {narration: template + narration.slice(cursor), coinSteps: steps};
}

// Only the server can attach the original prose of an untouched scene.
// Replay its old arithmetic separately so a later edit cannot turn a result
// into a reset or change the action that an explanation belongs to.
function matchesSource(source: unknown, template: string, steps: Step[]): boolean {
  if (!source || typeof source !== "object") return false;
  const { narration, startingBalance } = source as Record<string, unknown>;
  if (typeof narration !== "string" || narration.includes(coinMarker) ||
      typeof startingBalance !== "number" || !Number.isSafeInteger(startingBalance) || startingBalance < 0) return false;
  const [rows] = replay([{narration}], startingBalance);
  if (!rows.length) return false;
  const plan = legacyCoinPlan(narration, rows);
  return plan?.narration.trim() === template && plan.coinSteps.length === steps.length &&
    plan.coinSteps.every((step, i) => step.operation === steps[i]?.operation && step.amount === steps[i]?.amount);
}

// Structured plans supply operations only. Compute every opening and closing balance here.
// Older boards without a template are imported from narration and checked against saved rows.
export function ledger(scenes: Input[], invalid?: (scene: number) => never) {
  return replay(scenes, undefined, invalid);
}

function replay(scenes: Input[], balance: number | undefined, invalid?: (scene: number) => never) {
  let calculated = false;
  let structured = false;
  return scenes.map((scene, i) => {
    function reject(): CoinTransaction[] {
      invalid?.(i + 1);
      balance = undefined;
      calculated = false;
      return [];
    }
    const text = String(scene.narration ?? "");
    if (scene.bridgeMeasurements && scene.coinSteps === undefined) return [];
    const planned = scene.coinSteps !== undefined;
    if (structured && !planned) return reject();
    if (planned) {
      structured = true;
      const steps = scene.coinSteps;
      if (!Array.isArray(steps) || !steps.length || steps.length > 8) return reject();
      const valid = scene.coinSource === undefined
        ? allowedTemplate(text, steps)
        : matchesSource(scene.coinSource, text, steps);
      if (!valid) return reject();
    }
    if (!planned && text.includes(coinMarker)) return reject();
    const ranges = planned ? [] : coinOperationRanges(scene, balance === undefined);
    const steps: Step[] = planned ? scene.coinSteps as Step[] : ranges;
    if (!planned && (balance !== undefined || ranges.length)) {
      // Check commentary on old boards too, excluding arithmetic already
      // accounted for in the ledger. A range may overlap its stated result.
      let cursor = 0;
      let prose = "";
      for (const range of ranges) {
        prose += text.slice(cursor, range.index) + ".";
        cursor = Math.max(cursor, range.end);
      }
      prose += text.slice(cursor);
      if (hasExtraClaim(prose.replace(/\bdo not (?:double|triple) (?:the |your )?balance\b/gi, ""))) return reject();
    }
    if (!steps.length && balance !== undefined) steps.push({ operation: "hold", amount: 0 });
    const transactions: CoinTransaction[] = [];
    for (const step of steps) {
      if (!step || typeof step !== "object") return reject();
      const {operation, amount} = step;
      if (!Number.isSafeInteger(amount) || amount < 0 || !["set","add","subtract","multiply","hold"].includes(operation) ||
          (operation === "hold" && amount !== 0)) return reject();
      if (balance === undefined && operation !== "set" && !(i === 0 && operation === "add")) {
        if (planned) return reject();
        continue;
      }
      const startingBalance: number = balance ?? 0;
      if (!planned && step.statement && (calculated || transactions.length) && amount !== startingBalance) return reject();
      const resultingBalance: number = operation === "multiply" ? startingBalance * amount :
        operation === "set" ? amount : startingBalance + (operation === "subtract" ? -amount : amount);
      if (!Number.isSafeInteger(resultingBalance) || resultingBalance < 0) return reject();
      if (operation === "set" && !step.statement) calculated = false;
      else if (operation !== "hold" && operation !== "set") calculated = true;
      transactions.push({ startingBalance, operation, amount, resultingBalance });
      balance = resultingBalance;
    }
    return transactions;
  });
}
