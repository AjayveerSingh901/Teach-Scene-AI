import { allowedTemplate, coinMarker } from "./coin-narration.js";
import { coinOperationRanges, coinOperations } from "../prototype/lesson-motion.mjs";
import type { CoinTransaction } from "./storyboard-types.js";

type Step = Pick<CoinTransaction, "operation" | "amount"> & { statement?: boolean };
type Input = { coinSource?: unknown; narration?: unknown; coinSteps?: unknown; transactions?: unknown; bridgeMeasurements?: unknown };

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
export function legacyCoinPlan(narration: string, rows: CoinTransaction[], opening = false) {
  // The qualitative animation's growth cue cannot describe a carried balance.
  narration = narration.replaceAll("Watch the balance grow.", "Watch the account closely.")
    .replaceAll("Do not double the balance.", "Keep this balance.")
    .replaceAll("Do not triple the balance.", "Keep this balance.");
  const matches = coinOperationRanges({narration}, opening);
  if (!matches.length) {
    return {narration: coinMarker + " " + narration, coinSteps: [{operation: "hold" as const, amount: 0}]};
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
  const [rows] = replay([{narration}], startingBalance, undefined, () => {});
  if (!rows.length) return false;
  const plan = legacyCoinPlan(narration, rows);
  return plan?.narration.trim() === template && plan.coinSteps.length === steps.length &&
    plan.coinSteps.every((step, i) => step.operation === steps[i]?.operation && step.amount === steps[i]?.amount);
}

// Structured plans supply operations only. Compute every opening and closing balance here.
// Older boards without a template are imported from narration and checked against saved rows.
export function ledger(scenes: Input[], invalid?: (scene: number) => never, review?: (scene: number) => void) {
  return replay(scenes, undefined, invalid, review);
}

function replay(scenes: Input[], balance: number | undefined, invalid?: (scene: number) => never, review?: (scene: number) => void) {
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
      if (scene.coinSource !== undefined && !matchesSource(scene.coinSource, text, steps)) return reject();
      if (!allowedTemplate(text, steps)) {
        if (!review || scene.coinSource === undefined) return reject();
        review(i + 1);
      }
    }
    if (!planned && text.includes(coinMarker)) return reject();
    const opening = balance === undefined;
    const ranges = planned ? [] : coinOperationRanges(scene, balance === undefined);
    const steps: Step[] = planned ? scene.coinSteps as Step[] : ranges;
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
    if (!planned && transactions.length) {
      // Import operations, then check the complete remaining template against
      // the same catalog as a new plan. Unknown prose is draft-only.
      const plan = legacyCoinPlan(text, transactions, opening);
      if (!plan) return reject();
      if (!allowedTemplate(plan.narration, plan.coinSteps)) {
        if (!review) return reject();
        review(i + 1);
      }
    }
    return transactions;
  });
}
