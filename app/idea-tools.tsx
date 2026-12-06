import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ExplainerFormat, FormatPage, TeachingBeat } from "./project-types.js";
import type { PlanningIdea, PlanningJob, PlanningThread } from "./planning-types.js";
import { PlanningComposer } from "./planning-composer.js";
import { LibraryIcon } from "./library-icons.js";
import { ApiError, errorMessage, readApi } from "./studio-api.js";

const beatLabel: Record<TeachingBeat, string> = {
  introduce: "Introduce", explain: "Explain", demonstrate: "Demonstrate", compare: "Compare", recap: "Recap",
};

const beatDetails: Record<TeachingBeat, { title: string; description: string }> = {
  introduce: { title: "Hook & Everyday Question", description: "Pose a relatable question to ground the concept." },
  explain: { title: "Core Mechanism", description: "Show the step-by-step cause and effect visually." },
  demonstrate: { title: "Demonstration", description: "Walk through the steps of the process." },
  compare: { title: "Compare & Contrast", description: "Highlight the key differences side by side." },
  recap: { title: "Key Takeaway", description: "Summarize the core rule in one clear sentence." },
};

export function FormatPicker({ chosen, onChoose, heading = "Use a format", workspace = false }: {
  chosen: ExplainerFormat | null; onChoose: (format: ExplainerFormat | null) => void; heading?: string; workspace?: boolean;
}) {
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

  if (workspace) {
    return <section className="idea-format-panel" aria-label="Reusable explainer formats">
      <div className="idea-format-heading">
        <span className="idea-format-status">{chosen ? "Active format" : "Blank format"}</span>
        {chosen && <button className="idea-text-button" type="button" onClick={() => onChoose(null)}>Blank format</button>}
      </div>
      <h2>Choose a teaching structure</h2>
      {page?.items.length ? <ul className="idea-format-choices">{page.items.map(item => {
        const selected = item.sourceStoryboardVersionId === chosen?.sourceStoryboardVersionId;
        return <li key={item.sourceStoryboardVersionId}>
          <button type="button" className="button" aria-pressed={selected} onClick={() => onChoose(item)}>
            <span><strong>{item.title}</strong><small>{item.beats.map(beat => beatLabel[beat]).join(" → ")}</small></span>
            {selected && <LibraryIcon name="check" />}
          </button>
        </li>;
      })}</ul> : null}
      {error && <p className="notice" role="alert">{error}</p>}
      {!page && (error ? <button type="button" className="button" onClick={() => setRetry(n => n + 1)}>Reload formats</button>
        : <p role="status">Loading your formats…</p>)}
      {page && !page.items.length && !page.nextCursor && <p>A reusable format appears after you export a video.</p>}
      {page?.nextCursor && <button type="button" className="button" disabled={loading} onClick={() => void more()}>
        {loading ? "Loading…" : "Load more formats"}
      </button>}
      {chosen && <>
        <div className="idea-beat-heading"><span>Teaching Beats</span><span>{chosen.beats.length} beats</span></div>
        <ol className="idea-beat-list">{chosen.beats.map((beat, index) => <li key={index}>
          <span className="idea-beat-order" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
          <div><h3>{beatDetails[beat].title}</h3><p>{beatDetails[beat].description}</p></div>
        </li>)}</ol>
      </>}
      <p className="idea-format-info">Only the teaching structure is applied. Your topic stays in place.</p>
    </section>;
  }

  return <section className="panel idea-tool-panel" aria-label="Reusable explainer formats">
    <h2>{heading}</h2>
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

function PlanningPanel({ projectUrl, revision, idea, busy, onApply, onLoadDraft, loadingDraft, visible }: {
  visible: boolean;
  projectUrl: string; revision: number; idea: PlanningIdea; busy: boolean; onApply: (text: string) => void;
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
  const history = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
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

  useLayoutEffect(() => {
    if (visible && followLatest.current && history.current) {
      history.current.scrollTop = history.current.scrollHeight;
    }
  }, [visible, thread?.items.at(-1)?.id, active, error, threadError, draftConflict]);

  async function send() {
    const question = message.trim();
    if (sendingNow.current || !question || [...question].length > 4000 || busy || active || draftConflict) return;
    sendingNow.current = true;
    setSending(true);
    setError("");
    const body = JSON.stringify({ baseDraftRevision: revision, message: question, idea });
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

  return <section className="idea-planning-panel" aria-label="Planning assistant">
    <div className="idea-planning-history" ref={history} tabIndex={0} role="region" aria-label="Planning conversation"
      onScroll={event => {
        const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
        if (clientHeight) followLatest.current = scrollHeight - scrollTop - clientHeight < 32;
      }}>
      {!thread && !threadError && <p role="status">Loading planning messages…</p>}
      {thread && !thread.items.length && <p className="idea-planning-empty">Ask about your audience, learning goal, or pacing. The assistant uses the topic you type.</p>}
      {thread?.items.length ? <ol className="planning-thread" aria-label="Planning messages">
        {thread.items.map(item => <li key={item.id} data-role={item.role}>
          <strong className="idea-message-author">{item.role === "assistant" && <LibraryIcon name="spark" />}{item.role === "assistant" ? "TeachScene Assistant" : "You"}</strong>
          {item.sourceDraftRevision !== revision && <small className="context">Earlier saved idea</small>}
          <p>{item.text}</p>
          {item.role === "assistant" && item.sourceDraftRevision === revision && (
            <div className="idea-add-note"><button type="button" className="button" disabled={busy || idea.explanation.includes(item.text)} onClick={() => onApply(item.text)}>
              <LibraryIcon name={idea.explanation.includes(item.text) ? "check" : "plus"} />{idea.explanation.includes(item.text) ? "Added" : "Add to explanation"}
            </button></div>
          )}
        </li>)}
      </ol> : null}
      {active && <p role="status">Planning response in progress…</p>}
      {draftConflict && <p className="notice" role="alert">
        A newer saved idea is available. Load it here to keep working on your question.
      </p>}
      {(error || threadError || job?.failure) && <p className="notice" role="alert">{error || threadError || job?.failure?.message}</p>}
    </div>
    <form className="planning-form" onSubmit={event => { event.preventDefault(); void send(); }}>
      <PlanningComposer message={message} onChange={setMessage} sending={sending} visible={visible}
        onTranscript={text => setMessage(current => (current ? current.trimEnd() + " " + text : text).slice(0, 4000))}
        canSend={Boolean(thread && message.trim() && !busy && !active && !sending && !draftConflict)} />
      {draftConflict && <button type="button" className="button" disabled={loadingDraft}
        onClick={() => void loadDraft()}>{loadingDraft ? "Loading saved idea…" : "Load latest saved idea"}</button>}
      {threadError && <button type="button" className="button" onClick={() => setRefresh(value => value + 1)}>Refresh messages</button>}
    </form>
  </section>;
}

export function IdeaTools({ projectUrl, revision, idea, busy, format, onChoose, onApply, onLoadDraft, loadingDraft }: {
  projectUrl: string; revision: number; idea: PlanningIdea; busy: boolean; format: ExplainerFormat | null;
  onChoose: (format: ExplainerFormat | null) => void; onApply: (text: string) => void;
  onLoadDraft: () => Promise<void>; loadingDraft: boolean;
}) {
  const [panel, setPanel] = useState<"planning" | "format">("planning");
  const planningTab = useRef<HTMLButtonElement>(null);
  const formatTab = useRef<HTMLButtonElement>(null);
  return <aside className="idea-tools" aria-label="Planning tools">
    <div className="idea-tool-tabs" role="tablist" aria-label="Planning tools" onKeyDown={event => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === "Home" ? "planning" : event.key === "End" ? "format" : panel === "planning" ? "format" : "planning";
      setPanel(next);
      (next === "planning" ? planningTab : formatTab).current?.focus();
    }}>
      <button type="button" id="idea-planning-tab" ref={planningTab} role="tab" aria-controls="idea-planning-panel"
        aria-selected={panel === "planning"} tabIndex={panel === "planning" ? 0 : -1} onClick={() => setPanel("planning")}>
        <LibraryIcon name="spark" />Help me plan
      </button>
      <button type="button" id="idea-format-tab" ref={formatTab} role="tab" aria-controls="idea-format-panel"
        aria-selected={panel === "format"} tabIndex={panel === "format" ? 0 : -1} onClick={() => setPanel("format")}>
        <LibraryIcon name="storyboard" />Use a format
      </button>
    </div>
    <div className="idea-tool-slot" id="idea-planning-panel" role="tabpanel" aria-labelledby="idea-planning-tab" hidden={panel !== "planning"}>
      <PlanningPanel visible={panel === "planning"} projectUrl={projectUrl} revision={revision} idea={idea} busy={busy} onApply={onApply}
        onLoadDraft={onLoadDraft} loadingDraft={loadingDraft} />
    </div>
    <div className="idea-tool-slot" id="idea-format-panel" role="tabpanel" aria-labelledby="idea-format-tab" hidden={panel !== "format"}>
      <FormatPicker chosen={format} onChoose={onChoose} workspace />
    </div>
  </aside>;
}
