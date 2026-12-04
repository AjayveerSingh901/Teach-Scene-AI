import { useEffect, useRef, useState } from "react";
import type { ExplainerFormat, FormatPage, TeachingBeat } from "./project-types.js";
import type { PlanningJob, PlanningThread } from "./planning-types.js";
import { ApiError, errorMessage, readApi } from "./studio-api.js";

const beatLabel: Record<TeachingBeat, string> = {
  introduce: "Introduce", explain: "Explain", demonstrate: "Demonstrate", compare: "Compare", recap: "Recap",
};

function Beats({ format }: { format: ExplainerFormat }) {
  return <ol className="format-beats">
    {format.beats.map((beat, index) => <li key={index}>{beatLabel[beat]}</li>)}
  </ol>;
}

function FormatPicker({ chosen, onChoose }: { chosen: ExplainerFormat | null; onChoose: (format: ExplainerFormat | null) => void }) {
  const [page, setPage] = useState<FormatPage | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [retry, setRetry] = useState(0);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    controller.current = abort;
    setError("");
    void readApi<FormatPage>("/api/v1/explainer-formats", { signal: AbortSignal.any([abort.signal, AbortSignal.timeout(8000)]) })
      .then(result => { if (!abort.signal.aborted) setPage(result); })
      .catch(cause => { if (!abort.signal.aborted) setError(errorMessage(cause)); });
    return () => abort.abort();
  }, [retry]);

  async function more() {
    if (loading || !page?.nextCursor || !controller.current) return;
    const signal = controller.current.signal;
    setLoading(true);
    setError("");
    try {
      const next = await readApi<FormatPage>("/api/v1/explainer-formats?cursor=" + encodeURIComponent(page.nextCursor), {
        signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      });
      if (!signal.aborted) setPage({ items: [...page.items, ...next.items], nextCursor: next.nextCursor });
    } catch (cause) {
      if (!signal.aborted) setError(errorMessage(cause));
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }

  return <section className="panel idea-tool-panel" aria-label="Reusable explainer formats">
    <h2>Use a format</h2>
    <p className="description">Reuse the teaching structure from a verified video. Your topic, narration, and visuals come from this idea.</p>
    <div className="form-actions">
      <button type="button" className="button" aria-pressed={!chosen} onClick={() => onChoose(null)}>Blank format</button>
    </div>
    {error && <p className="notice" role="alert">{error}</p>}
    {!page && (error ? <button type="button" className="button" onClick={() => setRetry(n => n + 1)}>Reload formats</button>
      : <p role="status">Loading your formats…</p>)}
    {page && !page.items.length && !page.nextCursor && <p className="description">A reusable format appears after you export a video.</p>}
    {page?.items.map(({ title, ...format }) => (
      <button key={format.sourceStoryboardVersionId} type="button" className="button format-option"
        aria-pressed={chosen?.sourceStoryboardVersionId === format.sourceStoryboardVersionId}
        onClick={() => onChoose(format)}>
        <span>{title}</span><span className="context">{format.beats.map(beat => beatLabel[beat]).join(" → ")}</span>
      </button>
    ))}
    {page?.nextCursor && <button type="button" className="button" disabled={loading} onClick={() => void more()}>
      {loading ? "Loading…" : "Load more formats"}
    </button>}
  </section>;
}

function PlanningPanel({ projectUrl, revision, dirty, onApply, onLoadDraft, loadingDraft }: {
  projectUrl: string; revision: number; dirty: boolean; onApply: (text: string) => void;
  onLoadDraft: () => Promise<void>; loadingDraft: boolean;
}) {
  const [thread, setThread] = useState<PlanningThread | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [threadError, setThreadError] = useState("");
  const [conflictedRevision, setConflictedRevision] = useState<number | null>(null);
  const draftConflict = conflictedRevision === revision;
  const [refresh, setRefresh] = useState(0);
  const [sending, setSending] = useState(false);
  const sendingNow = useRef(false);
  const request = useRef<{ body: string; key: string } | null>(null);
  const url = projectUrl + "/planning-messages";
  const job = thread?.latestJob;
  const active = job?.status === "queued" || job?.status === "running";

  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function poll() {
      try {
        const next = await readApi<PlanningThread>(url, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]) });
        if (controller.signal.aborted) return;
        setThread(next);
        setThreadError("");
        if (next.latestJob?.status === "queued" || next.latestJob?.status === "running") timer = window.setTimeout(poll, 1000);
      } catch (cause) {
        if (controller.signal.aborted) return;
        setThreadError(errorMessage(cause));
        timer = window.setTimeout(poll, 4000);
      }
    }
    void poll();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [url, refresh]);

  async function send() {
    const question = message.trim();
    if (sendingNow.current || !question || [...question].length > 4000 || dirty || active || draftConflict) return;
    sendingNow.current = true;
    setSending(true);
    setError("");
    const body = JSON.stringify({ baseDraftRevision: revision, message: question });
    if (request.current?.body !== body) request.current = { body, key: crypto.randomUUID() };
    try {
      const next = await readApi<PlanningJob>(url, { method: "POST", body, signal: AbortSignal.timeout(8000),
        headers: { "Content-Type": "application/json", "Idempotency-Key": request.current.key } });
      request.current = null;
      setMessage("");
      setThread(current => ({ items: current?.items ?? [], latestJob: next }));
      setRefresh(value => value + 1);
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "PLANNING_DRAFT_CONFLICT") {
        request.current = null;
        setConflictedRevision(revision);
      } else {
        setError(errorMessage(cause));
      }
    } finally {
      setSending(false);
      sendingNow.current = false;
    }
  }

  async function loadDraft() {
    setError("");
    try {
      await onLoadDraft();
      setRefresh(value => value + 1);
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  return <section className="panel idea-tool-panel" aria-label="Planning assistant">
    <h2>Help me plan</h2>
    <p className="description">Ask about your audience, learning goal, or pacing. Gemini uses the saved idea.</p>
    {thread?.items.length ? <ol className="planning-thread">
      {thread.items.map(item => <li key={item.id} data-role={item.role}>
        <strong>{item.role === "assistant" ? "Planning assistant" : "You"}</strong>
        {item.sourceDraftRevision !== revision && <small className="context"> · Earlier saved idea</small>}
        <p>{item.text}</p>
        {item.role === "assistant" && item.sourceDraftRevision === revision && (
          <button type="button" className="button" onClick={() => onApply(item.text)}>Add to notes</button>
        )}
      </li>)}
    </ol> : null}
    {active && <p role="status">Planning response in progress…</p>}
    {draftConflict && <p className="notice" role="alert">
      A newer saved idea is available. Load it here to keep working on your question.
    </p>}
    {(error || threadError || job?.failure) && <p className="notice" role="alert">{error || threadError || job?.failure?.message}</p>}
    {dirty && !loadingDraft && !draftConflict && <p className="context">Save your idea to use the latest edits in planning.</p>}
    <form className="planning-form" onSubmit={event => { event.preventDefault(); void send(); }}>
      <label>Planning message<textarea rows={3} maxLength={4000} value={message} disabled={sending}
        placeholder="How can I explain this in about a minute?" onChange={event => setMessage(event.target.value)} /></label>
      <button type="submit" className="button primary" disabled={!thread || !message.trim() || dirty || active || sending || draftConflict}>Send message</button>
      {draftConflict && <button type="button" className="button" disabled={loadingDraft}
        onClick={() => void loadDraft()}>{loadingDraft ? "Loading saved idea…" : "Load latest saved idea"}</button>}
      {threadError && <button type="button" className="button" onClick={() => setRefresh(value => value + 1)}>Refresh messages</button>}
    </form>
  </section>;
}

export function IdeaTools({ projectUrl, revision, dirty, format, onChoose, onApply, onLoadDraft, loadingDraft }: {
  projectUrl: string; revision: number; dirty: boolean; format: ExplainerFormat | null;
  onChoose: (format: ExplainerFormat | null) => void; onApply: (text: string) => void;
  onLoadDraft: () => Promise<void>; loadingDraft: boolean;
}) {
  const [panel, setPanel] = useState<"planning" | "format" | null>(null);
  return <div className="idea-tools">
    <div className="idea-tool-options">
      <button type="button" className="button" aria-expanded={panel === "planning"}
        onClick={() => setPanel(panel === "planning" ? null : "planning")}>
        <strong>Help me plan</strong><span className="context">Brainstorm with AI</span>
      </button>
      <button type="button" className="button" aria-expanded={panel === "format"}
        onClick={() => setPanel(panel === "format" ? null : "format")}>
        <strong>Use a format</strong><span className="context">Choose a teaching structure</span>
      </button>
    </div>
    {format && <Beats format={format} />}
    {panel === "planning" && <PlanningPanel projectUrl={projectUrl} revision={revision} dirty={dirty} onApply={onApply}
      onLoadDraft={onLoadDraft} loadingDraft={loadingDraft} />}
    {panel === "format" && <FormatPicker chosen={format} onChoose={onChoose} />}
  </div>;
}
