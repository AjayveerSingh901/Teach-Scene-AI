import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Project } from "./project-types.js";
import { ApiError, errorMessage, readApi } from "./studio-api.js";
import { sampleRevisionInstruction, type Storyboard, type StoryboardJob } from "./storyboard-types.js";

export function useStoryboard(projectUrl: string, project: Project) {
  const [job, setJob] = useState(() => project.recentJobs[0] ?? null);
  const [earlierIds, setEarlierIds] = useState(project.earlierStoryboardVersionIds);
  const [currentId, setCurrentId] = useState(project.currentStoryboardVersionId);
  const [selectedId, setSelectedId] = useState(project.currentStoryboardVersionId);
  const [reviewing, setReviewing] = useState(Boolean(project.currentStoryboardVersionId));
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState("");
  const request = useRef<{ action: string; body: string; key: string } | null>(null);
  const sending = useRef(false);
  const active = job?.status === "queued" || job?.status === "running";

  const earlierId = job?.result && !job.result.becameCurrent ? job.result.storyboardVersionId : null;
  useEffect(() => {
    if (earlierId) setEarlierIds(ids => ids.includes(earlierId) ? ids : [earlierId, ...ids]);
  }, [earlierId]);

  const jobId = active ? job.id : null;
  useEffect(() => {
    if (!jobId) return;
    const controller = new AbortController();
    let timer: number;
    async function poll() {
      try {
        const next = await readApi<StoryboardJob>(`/api/v1/jobs/${jobId}`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(7000)]),
        });
        if (controller.signal.aborted) return;
        setNotice("");
        setJob(next);
        if (next.result) {
          if (next.result.becameCurrent) {
            setCurrentId(next.result.storyboardVersionId);
            setSelectedId(next.result.storyboardVersionId);
            setReviewing(true);
          }
        }
        if (next.status === "queued" || next.status === "running") timer = window.setTimeout(poll, 800);
      } catch {
        if (controller.signal.aborted) return;
        setNotice("Couldn’t check progress. The studio will try again.");
        timer = window.setTimeout(poll, 3000);
      }
    }
    void poll();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [jobId]);

  async function submit(action: "storyboard-jobs" | "storyboard-revisions", body: string) {
    if (sending.current || active) return;
    sending.current = true;
    setSubmitting(true);
    setNotice("");
    if (request.current?.body !== body || request.current.action !== action) request.current = { action, body, key: crypto.randomUUID() };
    try {
      const next = await readApi<StoryboardJob>(`${projectUrl}/${action}`, {
        method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": request.current.key },
        body, signal: AbortSignal.timeout(8000),
      });
      request.current = null;
      setJob(next);
      if (next.result) {
        if (next.result.becameCurrent) setCurrentId(next.result.storyboardVersionId);
        setSelectedId(next.result.storyboardVersionId);
        setReviewing(true);
      }
    } catch (error) {
      if (error instanceof ApiError && error.code === "STORYBOARD_VERSION_CONFLICT") {
        setNotice("The saved idea or storyboard changed. Reload the project to work from the latest version.");
      } else {
        setNotice(errorMessage(error));
      }
    } finally {
      sending.current = false;
      setSubmitting(false);
    }
  }

  function review(id: string) {
    setSelectedId(id);
    setReviewing(true);
  }

  return { job, active, earlierIds, currentId, selectedId, reviewing, submitting, notice, review,
    create: (baseDraftRevision: number) => submit("storyboard-jobs", JSON.stringify({ baseDraftRevision, expectedStoryboardVersionId: currentId })),
    revise: (baseStoryboardVersionId: string, instruction: string, targetSceneId?: string) =>
      submit("storyboard-revisions", JSON.stringify({ baseStoryboardVersionId, instruction, targetSceneId })),
    edit: () => setReviewing(false) };
}

function seconds(ms: number) {
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function StoryboardReview({ id, currentId, currentRevision, busy, sample, onBack, onReview, onRevise,
  approving, approvedStoryboardId, onApprove, renderProgress }: {
  id: string; currentId: string | null; currentRevision: number; busy: boolean; sample: boolean;
  onBack: () => void; onReview: (id: string) => void;
  onRevise: (id: string, instruction: string, targetSceneId?: string) => void;
  approving: boolean; approvedStoryboardId?: string; onApprove: (id: string) => void; renderProgress: ReactNode;
}) {
  const [board, setBoard] = useState<Storyboard | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [instruction, setInstruction] = useState("");
  const [scope, setScope] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    void readApi<Storyboard>(`/api/v1/storyboards/${id}`, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
    }).then(value => {
      if (!controller.signal.aborted) setBoard(value);
    }).catch(error => {
      if (!controller.signal.aborted) setError(errorMessage(error));
    });
    return () => controller.abort();
  }, [id, attempt]);

  return (
    <section className="storyboard-review">
      <div className="dashboard-heading">
        <div>
          <p className="context">Storyboard</p>
          <h1>{board?.title ?? "Review your storyboard"}</h1>
        </div>
        <button className="button" onClick={onBack}>Back to idea</button>
      </div>
      {error ? <div className="panel"><p role="alert">{error}</p>
        <button className="button" onClick={() => setAttempt(value => value + 1)}>Try again</button>
      </div> : !board ? <p role="status">Loading storyboard…</p> : (
        <>
          <p className="description">Estimated duration {seconds(board.estimatedDurationMs)} · {board.scenes.length} scenes</p>
          {board.sourceDraftRevision !== currentRevision &&
            <p className="notice">This storyboard uses an earlier version of the idea.</p>}
          {board.scenes.some(scene => scene.visual.type !== "circuit" || !scene.visual.parameters.mode) &&
            <p className="context">Video rendering currently supports the circuit example and its narration revisions.</p>}
          {board.id === currentId && board.sourceDraftRevision === currentRevision && (
            <div className="form-actions storyboard-history">
              <button className="button primary"
                disabled={busy || approving || approvedStoryboardId === board.id ||
                  board.scenes.some(scene => scene.reviewFlags.some(flag => flag.blocking) ||
                    scene.visual.type !== "circuit" || !scene.visual.parameters.mode)}
                onClick={() => onApprove(board.id)}>
                {approvedStoryboardId === board.id ? "Video approved" : "Generate video"}
              </button>
            </div>
          )}
          {renderProgress}
          <div className="form-actions storyboard-history">
            {board.parentVersionId && <button className="button" onClick={() => onReview(board.parentVersionId!)}>
              Review previous version
            </button>}
            {currentId && currentId !== board.id && <button className="button" onClick={() => onReview(currentId)}>
              Return to current version
            </button>}
          </div>
          {board.id === currentId && board.sourceDraftRevision === currentRevision && (
            <form className="panel idea-form" onSubmit={event => {
              event.preventDefault();
              if (!busy && instruction.trim()) onRevise(board.id, instruction.trim(), scope || undefined);
            }}>
              <h2>Request a revision</h2>
              <label>
                Apply to
                <select value={scope} onChange={event => setScope(event.target.value)}>
                  <option value="">Whole storyboard</option>
                  {board.scenes.map(scene => <option key={scene.id} value={scene.id}>{scene.title}</option>)}
                </select>
              </label>
              <label>
                What should change?
                <textarea value={instruction} rows={3} maxLength={4000}
                  onChange={event => setInstruction(event.target.value)}
                  placeholder="For example, make the opening easier for a beginner." />
              </label>
              {sample && <div className="sample-idea">
                <p className="context">Offline mode offers one example revision.</p>
                <button type="button" className="button" onClick={() => {
                  setScope(board.scenes[0].id);
                  setInstruction(sampleRevisionInstruction);
                }}>Use sample revision</button>
              </div>}
              <div className="form-actions">
                <button type="submit" className="button primary" disabled={!instruction.trim() || busy}>
                  {busy ? "Revising…" : "Create revision"}
                </button>
              </div>
            </form>
          )}
          <ol className="scene-list">
            {board.scenes.map((scene, index) => (
              <li key={scene.id} className="panel">
                <div className="dashboard-heading">
                  <h2>{index + 1}. {scene.title}</h2>
                  <div className="form-actions">
                    {board.changedSceneIds.includes(scene.id) && <span className="badge">Changed</span>}
                    <span className="badge">{seconds(scene.estimatedDurationMs)}</span>
                  </div>
                </div>
                <dl>
                  <dt>Narration</dt><dd>{scene.narration}</dd>
                  <dt>Planned motion</dt><dd>{scene.visual.parameters.description}</dd>
                  {scene.cues.map(cue => <div key={cue.id}><dt>Motion cue</dt><dd>“{cue.phrase}”</dd></div>)}
                </dl>
                {scene.reviewFlags.map(flag =>
                  <p key={flag.code} className="notice"><strong>Review needed</strong> {flag.message}</p>)}
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
