import type { Storyboard } from "./storyboard-types.js";
import type { ExplainerFormat, TeachingBeat } from "./project-types.js";

export function formatFromBoard(board: Storyboard): ExplainerFormat | null {
  if (board.scenes.length < 3 || board.scenes.length > 8) return null;
  const beats = board.scenes.map((scene, i): TeachingBeat => {
    if (i === 0) return "introduce";
    if (i === board.scenes.length - 1) return "recap";
    if (scene.visual.type === "comparison") return "compare";
    return scene.visual.type === "process" || scene.visual.type === "circuit" ? "demonstrate" : "explain";
  });
  return { sourceStoryboardVersionId: board.id, beats };
}
