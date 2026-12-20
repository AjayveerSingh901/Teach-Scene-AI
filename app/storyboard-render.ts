import { CompoundAmountError } from "../prototype/lesson-motion.mjs";
import { hasCoinLedger, ledger, accountLabels, describeCoins } from "./coin-ledger.js";
import { isCustomVisualType, MODES, validateStoryboard } from "../prototype/timeline.mjs";
import type { StoryboardContent } from "./storyboard-types.js";
import { bridgeVisualLabels } from "./bridge-measurement-data.mjs";

class CoinReviewError extends Error {}
function invalidCoinScene(scene: number): never {
  throw new CoinReviewError("Revise scene " + scene + " using the coin plan and supported teaching prompts. Check the amounts and any older free-form wording.");
}

const circuitMotion: Record<string, string> = {
  open: "Highlight the gap in the switch. Leave the bulb dark.",
  close: "Close the switch when the narrator says the cue. Light the bulb.",
  battery: "Highlight the battery terminals and their positive and negative labels.",
  flow: "Trace conventional current from the positive terminal around the loop.",
  recap: "Open the switch again at the cue and turn off the bulb.",
};

export function checkStoryboardRender(board: StoryboardContent) {
  if (board.scenes.some(scene => scene.reviewFlags.some(flag => flag.blocking))) {
    return { failure: { code: "UNRESOLVED_REVIEW_FLAGS", message: "Resolve the storyboard review flags before generating a video." } };
  }
  return checkStoryboardVisuals(board);
}

export function checkStoryboardVisuals(board: StoryboardContent, draft = false) {
  if (board.scenes.every(scene => isCustomVisualType(scene.visual.type))) {
    const input = {
      title: board.title,
      kind: "custom" as const,
      scenes: board.scenes.map((scene, index) => ({
        id: "scene_" + (index + 1), title: scene.title, narration: scene.narration,
        visualType: scene.visual.type, labels: bridgeVisualLabels(scene.visual.parameters),
        motion: scene.visual.parameters.description, brakingPhase: scene.visual.parameters.brakingPhase,
        eclipsePhase: scene.visual.parameters.eclipsePhase, paperBridgePhase: scene.visual.parameters.paperBridgePhase,
        illustration: scene.visual.parameters.illustration,
        cue: scene.cues[0]?.phrase, cueAction: scene.cues[0]?.action,
      })),
    };
    try {
      validateStoryboard(input);
      if (hasCoinLedger(board.scenes.map(scene => ({narration: scene.narration, ...scene.visual.parameters})))) {
        const transactions = ledger(board.scenes.map(scene => {
          const {coinTemplate, transactions} = scene.visual.parameters;
          return coinTemplate === undefined ? {narration: scene.narration, bridgeMeasurements: scene.visual.parameters.bridgeMeasurements} : {
            narration: coinTemplate, coinSteps: transactions ?? [], coinSource: scene.visual.parameters.coinSource,
          };
        }), invalidCoinScene, draft ? number => {
          const flags = board.scenes[number - 1].reviewFlags;
          if (!flags.some(flag => flag.code === "COIN_NARRATION_REVIEW" && flag.blocking)) invalidCoinScene(number);
        } : undefined);
        for (const [index, scene] of input.scenes.entries()) {
          const parameters = board.scenes[index].visual.parameters;
          const stored = parameters.transactions;
          const computed = transactions[index];
          const mismatch = stored && (stored.length !== computed.length || computed.some((entry, i) =>
            entry.amount !== stored[i]?.amount || entry.operation !== stored[i]?.operation ||
            entry.startingBalance !== stored[i]?.startingBalance || entry.resultingBalance !== stored[i]?.resultingBalance));
          const entries = stored ?? computed;
          const expected = entries.at(-1)?.resultingBalance;
          const account = scene.visualType === "diagram" &&
            (parameters.balanceDependent || scene.labels?.[0] === "Account balance");
          if ((parameters.coinTemplate !== undefined && !account &&
              (!scene.illustration || !("objects" in scene.illustration) ||
               scene.illustration.objects.filter(item => item.shape === "coin").length !== expected)) ||
              mismatch || (parameters.coinTemplate !== undefined &&
              describeCoins(parameters.coinTemplate, entries) !== scene.narration) ||
              (account && (expected === undefined || JSON.stringify(scene.labels) !== JSON.stringify(accountLabels(expected))))) {
            return { failure: { code: "UNSUPPORTED_RENDER_STORYBOARD",
              message: "Revise scene " + (index + 1) + ". Its coin transactions, narration and account labels must agree." } };
          }
          const drawing = scene.illustration;
          if (expected === undefined || !drawing || !("objects" in drawing)) continue;
          const coins = drawing.objects.filter(item => item.shape === "coin").length;
          if (coins && coins !== expected) {
            return { failure: { code: "UNSUPPORTED_RENDER_STORYBOARD",
              message: `Revise scene ${index + 1}. Its drawing shows ${coins} coins but the narrated balance is ${expected}.` } };
          }
        }
      }
      return { input };
    } catch (error) {
      if (error instanceof CompoundAmountError || error instanceof CoinReviewError) {
        return { failure: { code: "UNSUPPORTED_RENDER_STORYBOARD", message: error.message } };
      }
      return { failure: { code: "UNSUPPORTED_RENDER_STORYBOARD", message: "Use three to eight supported scenes with valid narration cues and motion phases." } };
    }
  }
  const scenes = board.scenes.map(scene => {
    const { description, mode } = scene.visual.parameters;
    return {
      id: mode, mode, title: scene.title, narration: scene.narration,
      cue: scene.cues[0]?.phrase,
      supported: scene.visual.type === "circuit" && Boolean(mode && description === circuitMotion[mode]) &&
        scene.cues.length === 1 && scene.cues[0].action === description,
    };
  });
  if (scenes.length !== MODES.length || scenes.some((scene, i) => !scene.supported || scene.mode !== MODES[i])) {
    return { failure: { code: "UNSUPPORTED_RENDER_STORYBOARD", message: "This storyboard uses visuals that can’t be exported yet. Request a revision to use animated illustrations." } };
  }
  const input = { title: board.title, scenes: scenes.map(({ id, mode, title, narration, cue }) => ({ id, mode, title, narration, cue })) };
  try {
    validateStoryboard(input);
  } catch {
    return { failure: { code: "UNSUPPORTED_RENDER_STORYBOARD", message: "The storyboard has a motion cue that cannot be rendered." } };
  }
  return { input };
}
