import { coinOperations } from "../prototype/lesson-motion.mjs";
import { isIllustration } from "../prototype/illustrated-motion.mjs";
import type { CoinTransaction } from "./storyboard-types.js";

type RawScene = Record<string, unknown>;
type Step = Pick<CoinTransaction, "operation" | "amount">;

function stack(scene?: RawScene) {
  const drawing = scene?.illustration;
  if (!isIllustration(drawing) || !("objects" in drawing)) return;
  if (drawing.objects.every(item => item.shape === "coin")) return drawing.objects.length;
}

// A qualitative transition can carry a previous stack forward or add interest.
// Preserve its delta, never its absolute balance, when an earlier scene changes.
export function ledger(scenes: RawScene[], previous: RawScene[] = [], invalid?: (scene: number) => never) {
  let balance: number | undefined;
  return scenes.map((scene, i) => {
    const old = previous[i];
    const steps: Step[] = coinOperations(scene, i === 0) as Step[];
    if (!steps.length && balance !== undefined) {
      const unchanged = old && !coinOperations(old).length;
      const saved = unchanged && Array.isArray(old.transactions) ? old.transactions as CoinTransaction[] : undefined;
      if (saved?.length) steps.push(...saved);
      else {
        const source = unchanged && stack(old) !== undefined && stack(previous[i - 1]) !== undefined ? previous : scenes;
        const before = stack(source[i - 1]);
        const after = stack(source[i]);
        if (before === undefined || after === undefined) return [];
        const delta = after - before;
        steps.push({ operation: delta > 0 ? "add" : delta < 0 ? "subtract" : "hold", amount: Math.abs(delta) });
      }
    }
    const transactions: CoinTransaction[] = [];
    for (const {operation, amount} of steps) {
      if (balance === undefined && operation !== "set" && !(i === 0 && operation === "add")) break;
      const startingBalance: number = balance ?? 0;
      const resultingBalance: number = operation === "set" ? amount :
        startingBalance + (operation === "subtract" ? -amount : amount);
      if (amount < 0 || !Number.isSafeInteger(resultingBalance) || resultingBalance < 0) {
        invalid?.(i + 1);
        balance = undefined;
        return [];
      }
      transactions.push({ startingBalance, operation, amount, resultingBalance });
      balance = resultingBalance;
    }
    return transactions;
  });
}
