import { useEffect, useRef, useState } from "react";
import { LibraryIcon } from "./library-icons.js";

type Recognition = {
  lang: string;
  onstart: (() => void) | null;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};

type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

const planningPrompts = [
  ["Hook idea", "Suggest an engaging opening hook for this topic."],
  ["Analogy", "Give me a simple, relatable analogy to explain this concept."],
  ["Pacing", "How should I pace this explainer so the main idea is easy to follow?"],
] as const;

export function PlanningComposer({ message, onChange, onTranscript, sending, canSend, visible }: {
  message: string; onChange: (message: string) => void; onTranscript: (transcript: string) => void;
  sending: boolean; canSend: boolean; visible: boolean;
}) {
  const speechWindow = window as SpeechWindow;
  const Speech = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
  const request = useRef<Recognition | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [phase, setPhase] = useState<"idle" | "starting" | "listening" | "processing">("idle");
  const [notice, setNotice] = useState("");
  const busy = phase !== "idle";

  function abort() {
    const current = request.current;
    request.current = null;
    current?.abort();
  }

  useEffect(() => {
    if (!visible) {
      abort();
      setPhase("idle");
      setNotice("");
    }
    return abort;
  }, [visible]);

  function start() {
    if (!Speech || request.current || sending) return;
    const recognition = new Speech();
    request.current = recognition;
    recognition.lang = "en";
    setNotice("");
    setPhase("starting");
    recognition.onstart = () => {
      if (request.current === recognition) setPhase("listening");
    };
    recognition.onresult = event => {
      if (request.current !== recognition) return;
      const transcript = Array.from(event.results, alternatives => alternatives[0]?.transcript ?? "").join(" ").trim();
      if (transcript) {
        onTranscript(transcript);
        field.current?.focus();
      }
    };
    recognition.onerror = event => {
      if (request.current !== recognition) return;
      request.current = null;
      setPhase("idle");
      setNotice(event.error === "not-allowed" || event.error === "service-not-allowed"
        ? "Microphone permission was denied. You can type your message or try again."
        : event.error === "no-speech" ? "No speech detected. Try again or type your message."
          : "Voice input is unavailable. Try again or type your message.");
    };
    recognition.onend = () => {
      if (request.current !== recognition) return;
      request.current = null;
      setPhase("idle");
    };
    try {
      recognition.start();
    } catch {
      request.current = null;
      setPhase("idle");
      setNotice("Couldn’t start voice input. You can still type your message.");
    }
  }

  function stop() {
    const current = request.current;
    if (!current) return;
    try {
      setPhase("processing");
      current.stop();
    } catch {
      abort();
      setPhase("idle");
      setNotice("Couldn’t finish voice input. Try again or type your message.");
    }
  }

  return <div className="planning-composer" data-phase={phase}>
    <label className="idea-sr-only" htmlFor="idea-planning-message">Ask the planning assistant</label>
    <textarea ref={field} id="idea-planning-message" rows={3} maxLength={4000} value={message} disabled={sending}
      placeholder="Ask for a hook, analogy, or pacing idea…" onChange={event => onChange(event.target.value)} />
    <div className="planning-prompts" role="group" aria-label="Quick prompt suggestions">
      <span>Try</span>
      {planningPrompts.map(([label, prompt]) => <button key={label} type="button" disabled={busy || sending}
        onClick={() => {
          if (message.trim() && message !== prompt && !window.confirm("Replace your unsent planning message with this prompt?")) return;
          onChange(prompt);
          field.current?.focus();
        }}>{label}</button>)}
    </div>
    <div className="planning-composer-actions">
      {busy && <span className="planning-listening" role="status">{phase === "listening" ? "Listening…"
        : phase === "starting" ? "Starting microphone…" : "Transcribing…"}</span>}
      <div>
        {busy ? <>
          {phase === "listening" && <button type="button" className="button" onClick={stop}>Stop mic</button>}
          <button type="button" className="button" onClick={() => {
            abort();
            setPhase("idle");
            setNotice("");
            field.current?.focus();
          }}>Cancel dictation</button>
        </> : <button type="button" className="button" onClick={start} disabled={!Speech || sending}>
          <LibraryIcon name="mic" />Dictate
        </button>}
      </div>
      <button type="submit" className="button primary" aria-label="Send message" disabled={!canSend || busy}>
        <LibraryIcon name="send" />Send
      </button>
    </div>
    <p className="planning-mic-status" role="status">
      {notice || (!Speech ? "Dictation is unavailable in this browser." : "")}
    </p>
  </div>;
}
