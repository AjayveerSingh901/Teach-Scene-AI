import type { RenderJob } from "./render-types.js";
import type { StoryboardJob } from "./storyboard-types.js";

export type ProjectInput = { kind: "topic" | "notes" | "script"; text: string };

export type ProjectDraft = { title: string; input: ProjectInput; notes: string };

export type ProjectSummary = {
  id: string;
  title: string;
  updatedAt: string;
  latestReadyVideoVersionId: string | null;
  recentJobStatus: RenderJob["status"] | null;
  hasCurrentStoryboard: boolean;
};

export type ProjectPage = { items: ProjectSummary[]; nextCursor: string | null };

export type Project = Omit<ProjectSummary, "recentJobStatus"> & ProjectDraft & {
  draftRevision: number;
  format: null;
  currentStoryboardVersionId: string | null;
  storyboardMode: "live";
  recentJobs: StoryboardJob[];
  earlierStoryboardVersionIds: string[];
  recentRenderJob: RenderJob | null;
};

export const projectIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
