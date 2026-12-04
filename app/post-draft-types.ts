export const POST_CAPTION_LIMIT = 2200;

export type PostDraft = { revision: number; caption: string };
export type PostCaptionSuggestion = { videoVersionId: string; suggestedCaption: string };
