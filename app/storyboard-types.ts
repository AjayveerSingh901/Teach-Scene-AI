export const circuitExample = "Explain how a simple circuit works.";
export const sampleRevisionInstruction = "Make the opening sentence easier for a beginner.";
export const visualTypes = ["circuit", "diagram", "process", "comparison", "chart", "callout"] as const;
export type VisualType = typeof visualTypes[number];
export type ReviewFlag = { code: string; message: string; blocking: boolean };
export type Scene = {
  id: string; title: string; narration: string; estimatedDurationMs: number;
  visual: { type: VisualType; parameters: { description: string; mode?: string } };
  cues: { id: string; phrase: string; action: string }[];
  reviewFlags: ReviewFlag[];
};
export type StoryboardContent = { title: string; estimatedDurationMs: number; scenes: Scene[] };
export type Storyboard = StoryboardContent & {
  id: string; projectId: string; sourceDraftRevision: number; schemaVersion: 1;
  parentVersionId: string | null; changedSceneIds: string[];
};
export type StoryboardJob = {
  id: string; projectId: string; type: "storyboard" | "storyboard_revision";
  status: "queued" | "running" | "succeeded" | "failed";
  stage: "queued" | "generating" | "ready" | "failed";
  input: { sourceDraftRevision: number; expectedStoryboardVersionId: string | null; mode: "sample" | "live"; targetSceneId?: string };
  result: { storyboardVersionId: string; becameCurrent: boolean } | null;
  failure: { code: string; message: string; retryable: boolean } | null;
};
