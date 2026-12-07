import { previewElevenLabs } from "../prototype/providers.mjs";
import { voiceLabels, type VoicePreset } from "./render-types.js";

const voiceIds = {
  sarah: "EXAVITQu4vr4xnSDxMaL",
  george: "JBFqnCBsd6RMkjVDRZzb",
} as const;

export type NarrationSettings = { voiceId: string; voiceModel: string };
const sampleText = "Let us see how this works, one step at a time.";
const previews = new Map<keyof typeof voiceIds, Promise<Buffer>>();

export function narrationSettings(preset: VoicePreset): NarrationSettings | null {
  if (preset === "windows" || !process.env.ELEVENLABS_API_KEY?.trim()) return null;
  return { voiceId: voiceIds[preset], voiceModel: process.env.ELEVENLABS_MODEL?.trim() || "eleven_multilingual_v2" };
}

export function narrationOptions(includeWindows = true) {
  const cloudVoices = (Object.keys(voiceIds) as Array<keyof typeof voiceIds>).filter(narrationSettings);
  const presets: VoicePreset[] = includeWindows ? [...cloudVoices, "windows"] : cloudVoices;
  return { defaultVoice: presets[0] ?? null, voices: presets.map(id => ({
    id, label: voiceLabels[id], previewUrl: id === "windows" ? null : "/api/v1/narration-voices/" + id + "/preview",
  })) };
}

export function narrationPreview(preset: Exclude<VoicePreset, "windows">) {
  const settings = narrationSettings(preset);
  if (!settings) return;
  let preview = previews.get(preset);
  if (!preview) {
    preview = previewElevenLabs({ ...settings, elevenKey: process.env.ELEVENLABS_API_KEY!.trim() }, sampleText).catch(error => {
      previews.delete(preset);
      throw error;
    });
    previews.set(preset, preview);
  }
  return preview;
}
