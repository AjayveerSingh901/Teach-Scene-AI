import { coinOperations } from "../prototype/lesson-motion.mjs";
import type { CoinTransaction } from "./storyboard-types.js";

type Step = Pick<CoinTransaction, "operation" | "amount">;

// Only narration establishes or changes a balance. A drawing is an output of
// the ledger, including on revisions of boards with old inferred transactions.
export function ledger(scenes: { narration?: unknown }[], invalid?: (scene: number) => never) {
  let balance: number | undefined;
  return scenes.map((scene, i) => {
    const steps: Step[] = coinOperations(scene, balance === undefined) as Step[];
    if (!steps.length && balance !== undefined) steps.push({ operation: "hold", amount: 0 });
    const transactions: CoinTransaction[] = [];
    for (const {operation, amount} of steps) {
      if (balance === undefined && operation !== "set" && !(i === 0 && operation === "add")) continue;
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
