import type { BRAKING_PHASES } from "../prototype/braking-motion.mjs";
import type { ECLIPSE_PHASES } from "../prototype/eclipse-motion.mjs";
import type { PAPER_BRIDGE_PHASES } from "../prototype/paper-bridge-motion.mjs";

import type { Illustration } from "../prototype/illustrated-motion.mjs";
import type { BridgeMeasurement } from "./bridge-measurement-data.mjs";

export const visualTypes = ["circuit", "diagram", "process", "comparison", "chart", "callout", "braking-distance", "solar-eclipse", "paper-bridge", "illustrated"] as const;
export type VisualType = typeof visualTypes[number];
export type ReviewFlag = { code: string; message: string; blocking: boolean };
export type CoinTransaction = {
  startingBalance: number;
  operation: "set" | "add" | "subtract" | "multiply" | "hold";
  amount: number;
  resultingBalance: number;
};

export type Scene = {
  id: string; title: string; narration: string; estimatedDurationMs: number;
  visual: {
    type: VisualType;
    parameters: {
      description: string;
      mode?: string;
      labels?: string[];
      bridgeMeasurements?: BridgeMeasurement[];
      brakingPhase?: keyof typeof BRAKING_PHASES;
      eclipsePhase?: keyof typeof ECLIPSE_PHASES;
      illustration?: Illustration;
      balanceDependent?: boolean;
      coinTemplate?: string;
      coinSource?: { narration: string; startingBalance: number };
      transactions?: CoinTransaction[];
      paperBridgePhase?: keyof typeof PAPER_BRIDGE_PHASES;
    };
  };
  cues: { id: string; phrase: string; action: string }[];
  reviewFlags: ReviewFlag[];
};
export type StoryboardContent = { title: string; estimatedDurationMs: number; scenes: Scene[] };
export type Storyboard = StoryboardContent & {
  id: string; projectId: string; sourceDraftRevision: number; schemaVersion: 1;
  parentVersionId: string | null; changedSceneIds: string[];
};

export type StoryboardGeneration = { baseDraftRevision: number; expectedStoryboardVersionId: string | null };
export type StoryboardRevision = { baseStoryboardVersionId: string; expectedCurrentStoryboardVersionId?: string | null;
  instruction: string; targetSceneId: string | null };
export type StoryboardJob = {
  id: string; projectId: string; type: "storyboard" | "storyboard_revision";
  status: "queued" | "running" | "succeeded" | "failed";
  stage: "queued" | "generating" | "ready" | "failed";
  input: { sourceDraftRevision: number; expectedStoryboardVersionId: string | null; mode: "sample" | "live"; targetSceneId?: string; instruction?: string; revisionBaseStoryboardVersionId?: string };
  result: { storyboardVersionId: string; becameCurrent: boolean } | null;
  failure: { code: string; message: string; retryable: boolean } | null;
};
