import type { RenderJob } from "./render-types.js";
import type { StoryboardJob } from "./storyboard-types.js";

export type ProjectInput = { kind: "topic" | "notes" | "script"; text: string };

export type TeachingBeat = "introduce" | "explain" | "demonstrate" | "compare" | "recap";
export type ExplainerFormat = { sourceStoryboardVersionId: string; beats: TeachingBeat[] };
export type FormatPage = { items: (ExplainerFormat & { title: string })[]; nextCursor: string | null };
export type ProjectDraft = { title: string; input: ProjectInput; notes: string; format?: ExplainerFormat | null };
export type DraftWrite = Omit<ProjectDraft, "format"> & { formatSourceStoryboardVersionId?: string | null };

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
  format: ExplainerFormat | null;
  currentStoryboardVersionId: string | null;
  storyboardMode: "live";
  recentJobs: StoryboardJob[];
  earlierStoryboardVersionIds: string[];
  recentRenderJob: RenderJob | null;
};

export const projectIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
