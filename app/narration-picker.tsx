import { browserSample } from "./browser-speech.js";
import { useEffect, useRef, useState } from "react";
import { LibraryIcon } from "./library-icons.js";
import type { NarrationOptions, VoicePreset } from "./render-types.js";
import { readApi } from "./studio-api.js";

export function NarrationPicker({ value, onChange, disabled, excludedVoice, preferredVoice }: {
  value: VoicePreset | null; onChange: (voice: VoicePreset | null) => void; disabled: boolean; excludedVoice?: VoicePreset; preferredVoice?: VoicePreset;
}) {
  const [options, setOptions] = useState<NarrationOptions>();
  const [catalogError, setCatalogError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void readApi<NarrationOptions>("/api/v1/narration-voices", {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
    }).then(catalog => {
      if (controller.signal.aborted) return;
      const voices = catalog.voices.filter(voice => voice.id !== excludedVoice);
      const defaultVoice = preferredVoice && voices.some(voice => voice.id === preferredVoice) ? preferredVoice : voices.some(voice => voice.id === catalog.defaultVoice) ? catalog.defaultVoice : voices[0]?.id ?? null;
      setOptions({ voices, defaultVoice });
      onChange(defaultVoice);
    }).catch(() => {
      if (!controller.signal.aborted) setCatalogError(true);
    });
    return () => controller.abort();
  }, [onChange, retry, excludedVoice, preferredVoice]);

  const choice = options?.voices.find(item => item.id === value);
  return <div className="board-voice-picker">
    <label htmlFor="narration-voice">Narration voice</label>
    {catalogError ? <div className="board-voice-picker-controls">
      <span role="alert">Voice options couldn’t load.</span>
      <button className="button" type="button" onClick={() => {
        setCatalogError(false);
        setRetry(attempt => attempt + 1);
      }}>Retry</button>
    </div> : options && options.voices.length === 0 ? <span role="status">{excludedVoice ? "No other narrators are available." : "Configure a speech provider to enable narration."}</span>
      : !options || !choice ? <span role="status">Loading voices…</span> : <div className="board-voice-picker-controls">
      <select id="narration-voice" value={choice.id} disabled={disabled} onChange={event => {
        const next = options.voices.find(item => item.id === event.currentTarget.value);
        if (next) onChange(next.id);
      }}>
        {options.voices.map(item => <option value={item.id} key={item.id}>{item.label}</option>)}
      </select>
      {choice.browserVoice && <small>Generated on this device. First use downloads a voice model (about 92 MB) plus runtime files.</small>}
      {(choice.previewUrl || choice.browserVoice) && <NarrationSample voice={choice.browserVoice} key={choice.id} url={choice.previewUrl} label={choice.label} disabled={disabled} />}
    </div>}
  </div>;
}

function NarrationSample({ url, label, disabled, voice }: { voice?: string; url: string | null; label: string; disabled: boolean }) {
  const pending = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState("Loading…");
  const player = useRef<HTMLAudioElement>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "playing" | "error">("idle");
  useEffect(() => {
    const audio = player.current;
    return () => {
      pending.current?.abort();
      audio?.pause();
      if (audio?.src.startsWith("blob:")) URL.revokeObjectURL(audio.src);
    };
  }, []);

  async function toggle() {
    const audio = player.current;
    if (!audio) return;
    if (status === "playing") {
      audio.pause();
      audio.currentTime = 0;
      return;
    }
    setStatus("loading");
    if (voice && (!audio.src || audio.error)) {
      const controller = new AbortController();
      pending.current = controller;
      try {
        const sample = await browserSample(voice, controller.signal, setLoading);
        if (controller.signal.aborted) return;
        if (audio.src.startsWith("blob:")) URL.revokeObjectURL(audio.src);
        audio.src = URL.createObjectURL(sample);
      } catch {
        if (!controller.signal.aborted) setStatus("error");
        return;
      }
    } else if (url && (!audio.src || audio.error)) audio.src = url;
    void audio.play().catch(error => {
      if (error instanceof Error && error.name === "AbortError") return;
      setStatus("error");
    });
  }
  return <>
    <audio ref={player} preload="none" onPlaying={() => setStatus("playing")} onPause={() => setStatus("idle")}
      onEnded={() => setStatus("idle")} onError={() => setStatus("error")} />
    <button className="button" type="button" aria-label={status === "playing" ? "Stop " + label + " sample" : "Listen to " + label}
      disabled={disabled || status === "loading"} onClick={toggle}>
      <LibraryIcon name={status === "playing" ? "pause" : "play"} />
      {status === "playing" ? "Stop" : status === "loading" ? loading : "Listen"}
    </button>
    {status === "error" && <span className="board-voice-picker-error" role="alert">Couldn’t play this sample. Check your connection and try again.</span>}
  </>;
}
