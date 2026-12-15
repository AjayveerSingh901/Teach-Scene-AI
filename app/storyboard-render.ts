import { CompoundAmountError, lessonFor, lessons } from "../prototype/lesson-motion.mjs";
import { ledger } from "./coin-ledger.js";
import { isCustomVisualType, MODES, validateStoryboard } from "../prototype/timeline.mjs";
import type { StoryboardContent } from "./storyboard-types.js";
import { bridgeVisualLabels } from "./bridge-measurement-data.mjs";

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

export function checkStoryboardVisuals(board: StoryboardContent) {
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
      if (lessonFor(board.title) === lessons.compound) {
        const transactions = ledger(input.scenes);
        for (const [index, scene] of input.scenes.entries()) {
          const expected = transactions[index].at(-1)?.resultingBalance;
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
      if (error instanceof CompoundAmountError) {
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
