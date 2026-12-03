export type VideoVersion = {
  id: string; projectId: string; storyboardVersionId: string; renderJobId: string;
  parentVideoVersionId: string | null; durationMs: number; width: number; height: number;
  fps: number; bytes: number; approvedAt: string; mimeType: "video/mp4"; streamUrl: string; downloadUrl: string;
};
export type VideoPage = { items: VideoVersion[]; nextCursor: string | null };

export const CAPTION_TEXT_LIMIT = 96;

export type CaptionSegment = { id: string; text: string; sceneTitle: string; startMs: number; endMs: number };
export type CaptionEdit = { segmentId: string; text: string };

export type RenderStage = "queued" | "narrating" | "timing" | "rendering" | "verifying" | "ready";

export type RenderJob = {
  id: string;
  projectId: string;
  type: "render" | "caption_render";
  attempt: number;
  status: "queued" | "running" | "succeeded" | "failed";
  stage: RenderStage;
  progressPercent: number | null;
  input: { storyboardVersionId: string; voicePreset: "windows"; baseVideoVersionId?: string };
  result: { videoVersionId: string; becameLatestReady: boolean } | null;
  failure: { code: string; message: string; retryable: boolean } | null;
};
