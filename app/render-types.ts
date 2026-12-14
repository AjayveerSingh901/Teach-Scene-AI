export const voiceLabels = { sarah: "Sarah", george: "George", windows: "Windows narrator" } as const;
export type VoicePreset = keyof typeof voiceLabels | `custom-${string}`;

export function narrationLabel(preset: VoicePreset, savedLabel?: string): string {
  // Older exports stored the accent, gender and provider alongside the name.
  return savedLabel?.replace(/ \u00b7 (?:US|UK) (?:Male|Female) \u00b7 Kokoro$/, "") ?? (isLegacyVoice(preset) ? voiceLabels[preset] : "Custom narrator");
}

function isLegacyVoice(preset: string): preset is keyof typeof voiceLabels {
  return Object.hasOwn(voiceLabels, preset);
}
export type NarrationOptions = {
  defaultVoice: VoicePreset | null;
  voices: { id: VoicePreset; label: string; browserVoice?: string; previewUrl: string | null }[];
};

export function isVoicePreset(value: unknown): value is VoicePreset {
  return typeof value === "string" && (isLegacyVoice(value) || /^custom-[a-f0-9]{24}$/.test(value));
}

export type VideoVersion = {
  id: string; projectId: string; storyboardVersionId: string; renderJobId: string;
  parentVideoVersionId: string | null; durationMs: number; width: number; height: number;
  voicePreset: VoicePreset; voiceLabel?: string; fps: number; bytes: number; approvedAt: string; mimeType: "video/mp4"; streamUrl: string; downloadUrl: string;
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
  browserVoice?: string;
  browserExport?: boolean;
  progressPercent: number | null;
  input: { storyboardVersionId: string; voicePreset: VoicePreset; voiceLabel?: string; baseVideoVersionId?: string; sourceVideoVersionId?: string };
  result: { videoVersionId: string; becameLatestReady: boolean } | null;
  failure: { code: string; message: string; retryable: boolean } | null;
};
