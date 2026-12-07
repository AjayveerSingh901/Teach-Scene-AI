import type { RenderJob, RenderStage } from "./render-types.js";
import type { StoryboardJob } from "./storyboard-types.js";

export const MAX_EXPLANATION_LENGTH = 40002;

export type ProjectInput = { kind: "topic" | "notes" | "script"; text: string };

export type TeachingBeat = "introduce" | "explain" | "demonstrate" | "compare" | "recap";
export type ExplainerFormat = { sourceStoryboardVersionId: string; beats: TeachingBeat[]; title?: string };
export type FormatPage = { items: (ExplainerFormat & { title: string })[]; nextCursor: string | null };
export type ProjectDraft = { title: string; input: ProjectInput; notes: string; explanation?: string; format?: ExplainerFormat | null };
export type DraftWrite = Omit<ProjectDraft, "format"> & { formatSourceStoryboardVersionId?: string | null };

export type ProjectSummary = {
  id: string;
  title: string;
  updatedAt: string;
  latestReadyVideoVersionId: string | null;
  recentJobStatus: RenderJob["status"] | null;
  hasCurrentStoryboard: boolean;
};

export const projectStages = ["draft", "storyboard", "queued", "rendering", "ready", "attention"] as const;
export type ProjectStage = typeof projectStages[number];
export type ProjectListingItem = ProjectSummary & {
  stage: ProjectStage; renderStage: RenderStage | null; progressPercent: number | null;
  renderFailure: string | null; durationMs: number | null;
};
export type ProjectPage = { items: ProjectListingItem[]; nextCursor: string | null; total: number };
export type TemplateSettings = { defaultFormat: (ExplainerFormat & { title: string }) | null };

export type Project = Omit<ProjectSummary, "recentJobStatus"> & ProjectDraft & {
  draftRevision: number;
  format: ExplainerFormat | null;
  currentStoryboardVersionId: string | null;
  storyboardMode: "live";
  ideaToolsAvailable?: false;
  recentJobs: StoryboardJob[];
  earlierStoryboardVersionIds: string[];
  recentRenderJob: RenderJob | null;
};

export const projectIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
