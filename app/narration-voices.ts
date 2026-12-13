import { kokoroEnabled, kokoroVoices } from "../prototype/kokoro.mjs";
import { createHash } from "node:crypto";
import { azureCredentials } from "../prototype/azure-speech.mjs";
import { previewNarration, studioSpeechConfig } from "../prototype/providers.mjs";
import { narrationLabel, type VoicePreset } from "./render-types.js";

type NamedPreset = Exclude<VoicePreset, "windows">;
export type NarrationSettings =
  | { speechProvider: "browser"; voiceModel: string; label: string }
  | { speechProvider: "kokoro"; voiceModel: string; label: string }
  | { speechProvider: "azure"; voiceModel: string; label: string }
  | { speechProvider?: "elevenlabs"; voiceId: string; voiceModel: string; label?: string };
const legacyVoiceIds = { sarah: "EXAVITQu4vr4xnSDxMaL", george: "JBFqnCBsd6RMkjVDRZzb" };
const sampleText = "Let us see how this works, one step at a time.";
const previews = new Map<NamedPreset, Promise<Buffer>>();

function configuredVoices() {
  const browser = process.env.TEACHSCENE_STORAGE === "atlas";
  if (browser || kokoroEnabled()) {
    const voices = new Map<NamedPreset, NarrationSettings>();
    for (const voiceModel of kokoroVoices) {
      const key = createHash("sha256").update("kokoro:" + voiceModel).digest("hex").slice(0, 24);
      const name = voiceModel[3].toUpperCase() + voiceModel.slice(4);
      const label = name + " · " + (voiceModel[0] === "a" ? "US" : "UK") + (voiceModel[1] === "f" ? " Female" : " Male") + " · Kokoro";
      voices.set(`custom-${key}`, { speechProvider: browser ? "browser" : "kokoro", voiceModel, label });
    }
    return voices;
  }
  if (azureCredentials()) {
    const voices = new Map<NamedPreset, NarrationSettings>();
    for (const [label, voiceModel] of [["Neerja", "en-IN-NeerjaNeural"], ["Prabhat", "en-IN-PrabhatNeural"]]) {
      const key = createHash("sha256").update("azure:" + voiceModel).digest("hex").slice(0, 24);
      voices.set(`custom-${key}`, { speechProvider: "azure", voiceModel, label });
    }
    return voices;
  }

  if (!process.env.ELEVENLABS_API_KEY?.trim()) return new Map<NamedPreset, NarrationSettings>();
  const voices = new Map<NamedPreset, NarrationSettings>();
  const voiceModel = process.env.ELEVENLABS_MODEL?.trim() || "eleven_multilingual_v2";
  const slots = Array.from({ length: 5 }, (_, index) => process.env["TEACHSCENE_VOICE_" + (index + 1)]?.trim());
  if (!slots.some(Boolean)) {
    for (const preset of ["sarah", "george"] as const) {
      voices.set(preset, { voiceId: legacyVoiceIds[preset], voiceModel });
    }
    return voices;
  }
  for (const slot of slots) {
    const match = slot?.match(/^([^|\r\n]{1,80})\|\s*([A-Za-z0-9_-]{1,100})$/);
    if (!match) continue;
    const label = match[1].trim();
    if (!label) continue;
    const voiceId = match[2];
    // Bind selections to the provider voice so a stale tab cannot approve a replacement.
    const key = createHash("sha256").update(voiceId).digest("hex").slice(0, 24);
    const preset = ("custom-" + key) as NamedPreset;
    if (!voices.has(preset)) voices.set(preset, { voiceId, voiceModel, label });
  }
  return voices;
}

export function narrationSettings(preset: VoicePreset): NarrationSettings | null {
  if (preset === "windows") return null;
  return configuredVoices().get(preset) ?? null;
}

export function narrationOptions(includeWindows = true) {
  const catalog = configuredVoices();
  const presets: VoicePreset[] = [...catalog.keys()];
  if (includeWindows && process.env.TEACHSCENE_STORAGE !== "atlas") presets.push("windows");
  return { defaultVoice: presets[0] ?? null, voices: presets.map(id => ({
    id, label: narrationLabel(id, id === "windows" ? undefined : catalog.get(id)?.label),
    browserVoice: id !== "windows" && catalog.get(id)?.speechProvider === "browser" ? catalog.get(id)?.voiceModel : undefined,
    previewUrl: id === "windows" || catalog.get(id)?.speechProvider === "browser" ? null : "/api/v1/narration-voices/" + id + "/preview",
  })) };
}

export function narrationPreview(preset: NamedPreset) {
  const settings = narrationSettings(preset);
  const config = settings && studioSpeechConfig(settings);
  if (!config) return;
  let preview = previews.get(preset);
  if (!preview) {
    preview = previewNarration(config, sampleText, AbortSignal.timeout(config.speechProvider === "kokoro" ? 60000 : 12000)).catch(error => {
      previews.delete(preset);
      throw error;
    });
    previews.set(preset, preview);
  }
  return preview;
}
