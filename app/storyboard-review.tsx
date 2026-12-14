import { browserMode } from "./browser-export.js";
import { isSimulation } from "../prototype/lesson-motion.mjs";
import { NarrationPicker } from "./narration-picker.js";
import { narrationLabel, type VoicePreset } from "./render-types.js";
import { StudioHeader } from "./studio-header.js";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Project } from "./project-types.js";
import { LibraryIcon } from "./library-icons.js";
import { ApiError, errorMessage, readApi } from "./studio-api.js";
import { checkStoryboardRender } from "./storyboard-render.js";
import type { Storyboard, StoryboardJob } from "./storyboard-types.js";
import { IllustratedGraphic } from "../prototype/illustrated-video.jsx";
import { illustrationMotionFrames, isIllustration, type Illustration } from "../prototype/illustrated-motion.mjs";
import { estimateMotionFrames, FPS } from "../prototype/timeline.mjs";
import { bridgeVisualLabels } from "./bridge-measurement-data.mjs";

export function useStoryboard(projectUrl: string, project: Project, resumeStoryboardId?: string) {
  const [job, setJob] = useState(() => project.recentJobs[0] ?? null);
  const [earlierIds, setEarlierIds] = useState(project.earlierStoryboardVersionIds);
  const [current, setCurrent] = useState({ id: project.currentStoryboardVersionId,
    sourceDraftRevision: project.hasCurrentStoryboard ? project.draftRevision : null });
  const currentId = current.id;
  const [selectedId, setSelectedId] = useState(resumeStoryboardId ?? project.currentStoryboardVersionId);
  const renderStatus = project.recentRenderJob?.failure?.code === "RENDER_CANCELLED" ? null : project.recentRenderJob?.status;
  const [reviewing, setReviewing] = useState(Boolean(resumeStoryboardId) || project.hasCurrentStoryboard || renderStatus === "failed");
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
            setCurrent({ id: next.result.storyboardVersionId, sourceDraftRevision: next.input.sourceDraftRevision });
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
        if (next.result.becameCurrent) {
          setCurrent({ id: next.result.storyboardVersionId, sourceDraftRevision: next.input.sourceDraftRevision });
        }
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

  return { job, active, earlierIds, currentId, currentSourceRevision: current.sourceDraftRevision, selectedId, reviewing, submitting, notice, review,
    create: (baseDraftRevision: number, expectedStoryboardVersionId: string | null) =>
      submit("storyboard-jobs", JSON.stringify({ baseDraftRevision, expectedStoryboardVersionId })),
    revise: (baseStoryboardVersionId: string, instruction: string, targetSceneId?: string) =>
      submit("storyboard-revisions", JSON.stringify({ baseStoryboardVersionId, instruction, targetSceneId,
        ...(baseStoryboardVersionId === currentId ? {} : { expectedCurrentStoryboardVersionId: currentId }) })),
    edit: () => setReviewing(false) };
}

function seconds(ms: number) {
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function ReviewHistory({ board, currentId, earlierIds, revising, onReview }: {
  board: Storyboard; currentId: string | null; earlierIds: string[]; revising: boolean; onReview: (id: string) => void;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const otherIds = [...new Set([board.parentVersionId, ...earlierIds])].filter(
    (id): id is string => id !== null && id !== board.id && id !== currentId);
  function choose(id: string) {
    if (menu.current) menu.current.open = false;
    onReview(id);
  }
  return <details className="board-earlier" ref={menu} onKeyDown={event => {
    if (event.key !== "Escape" || !event.currentTarget.open) return;
    event.preventDefault();
    event.currentTarget.open = false;
    event.currentTarget.querySelector("summary")?.focus();
  }}>
    <summary><LibraryIcon name="history" />Earlier results<LibraryIcon name="chevron" /></summary>
    <div className="board-earlier-menu">
      <p>Saved drafts</p>
      <span className="board-history-current">
        {board.id === currentId ? revising ? "Current storyboard · Updating" : "Current storyboard" : "Earlier storyboard"}
        <small>{seconds(board.estimatedDurationMs)} · {board.scenes.length} scenes</small>
      </span>
      {currentId && currentId !== board.id && <button type="button" onClick={() => choose(currentId)}>Return to current version</button>}
      {otherIds.map((id, index) => <button key={id} type="button" onClick={() => choose(id)}>
        {id === board.parentVersionId ? "Review previous version" : `Review earlier result ${index + 1}`}
      </button>)}
    </div>
  </details>;
}

function IllustrationPreview({ illustration, title, availableFrames }: {
  illustration: Illustration; title: string; availableFrames: number;
}) {
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const previewFrames = isSimulation(illustration) ? availableFrames : Math.min(illustrationMotionFrames, availableFrames);

  useEffect(() => {
    if (!playing) return;
    const start = performance.now();
    let request = requestAnimationFrame(advance);
    function advance(now: number) {
      const next = Math.min(previewFrames, Math.floor(Math.max(0, now - start) * FPS / 1000));
      setFrame(next);
      if (next < previewFrames) request = requestAnimationFrame(advance);
      else setPlaying(false);
    }
    return () => cancelAnimationFrame(request);
  }, [playing, previewFrames]);

  return <section className="board-motion-preview" aria-label={`Motion preview for ${title}`}>
    <h3>Motion preview</h3>
    <div className="board-motion-graphic">
      <IllustratedGraphic illustration={illustration} elapsedFrames={frame} availableFrames={availableFrames} />
    </div>
    <div className="board-motion-controls">
      <button type="button" className="button" disabled={!previewFrames} onClick={() => {
        if (!playing) setFrame(0);
        setPlaying(!playing);
      }}>{playing ? "Stop motion" : frame ? "Replay motion" : "Play motion"}</button>
      <input type="range" min={0} max={previewFrames} value={frame} disabled={!previewFrames}
        aria-label={`Motion position for ${title}`} onChange={event => {
          setPlaying(false);
          setFrame(event.currentTarget.valueAsNumber);
        }} />
    </div>
  </section>;
}

function StoryboardScene({ scene, index, updating, changed, hasNextScene }: {
  scene: Storyboard["scenes"][number]; index: number; updating: boolean; changed: boolean; hasNextScene: boolean;
}) {
  const { illustration } = scene.visual.parameters;
  const labels = bridgeVisualLabels(scene.visual.parameters);
  const previewIllustration = scene.visual.type === "illustrated" && isIllustration(illustration) ? illustration : undefined;
  const availableFrames = previewIllustration ?
    estimateMotionFrames(scene.narration, scene.cues[0]?.phrase, scene.estimatedDurationMs, hasNextScene) : 0;
  const lateCue = Boolean(previewIllustration && scene.cues.length && availableFrames < FPS);
  const flagged = scene.reviewFlags.length > 0 || lateCue;
  return <article className="board-scene" id={`storyboard-scene-${index + 1}`} tabIndex={-1}
    data-updating={updating || undefined} data-flagged={flagged || undefined}>
    <div className="board-scene-heading">
      <div>
        <span className="board-scene-number">Scene {index + 1}</span>
        <h2>{scene.title}</h2>
      </div>
      <div className="board-scene-markers">
        {flagged && <span className="board-flag-badge"><LibraryIcon name="flag" />Needs review</span>}
        {updating && <span className="board-chip board-updating">Updating…</span>}
        {changed && !updating && <span className="board-chip">Changed</span>}
        <span className="board-chip" aria-label={`Scene duration ${seconds(scene.estimatedDurationMs)}`}>{seconds(scene.estimatedDurationMs)}</span>
      </div>
    </div>
    {scene.reviewFlags.map(flag => <p key={flag.code} className="board-review-flag">
      <LibraryIcon name="attention" /><span><strong>Review flag</strong> {flag.message}</span>
    </p>)}
    {lateCue && <p className="board-review-flag">
      <LibraryIcon name="attention" /><span><strong>Review flag</strong> Less than a second is estimated after the motion cue. Move the cue earlier so the motion has time to play clearly.</span>
    </p>}
    <div className="board-narration"><h3>Narration</h3><p>{scene.narration}</p></div>
    <div className="board-motion"><h3>Planned motion</h3><p>{scene.visual.parameters.description}</p></div>
    {previewIllustration &&
      <IllustrationPreview illustration={previewIllustration} title={scene.title} availableFrames={availableFrames} />}
    {(Boolean(labels?.length) || scene.cues.length > 0) && <div className="board-scene-details">
      {Boolean(labels?.length) && <div>
        <h3>Visual labels</h3>
        <ul>{labels?.map((label, i) => <li className="board-chip" key={i}>{label}</li>)}</ul>
      </div>}
      {scene.cues.length > 0 && <div className="board-cues">
        <h3>Motion cues</h3>
        <ul>{scene.cues.map(cue => <li className="board-chip" key={cue.id} title={cue.action}>“{cue.phrase}”</li>)}</ul>
      </div>}
    </div>}
  </article>;
}

export function StoryboardReview({ id, projectTitle, currentId, currentRevision, earlierIds, busy, draftDirty,
  activeRevision, notice, onBack, onReview, onRevise, approving, approvedStoryboardId, approvedVoice, approvedVoiceLabel, onApprove, onRestart, renderProgress, editingExport, creatingStoryboard, onCreateStoryboard }: {
  id: string; projectTitle: string; currentId: string | null; currentRevision: number; earlierIds: string[]; busy: boolean; draftDirty: boolean;
  activeRevision: StoryboardJob | null; notice?: string; onBack: () => void;
  onReview: (id: string) => void; onRevise: (id: string, instruction: string, targetSceneId?: string) => void;
  editingExport: boolean; creatingStoryboard: boolean; onCreateStoryboard: () => void;
  approving: boolean; approvedStoryboardId?: string; approvedVoice?: VoicePreset; approvedVoiceLabel?: string; onApprove: (id: string, voice: VoicePreset) => void; onRestart?: () => void; renderProgress: ReactNode;
}) {
  const [board, setBoard] = useState<Storyboard | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [instruction, setInstruction] = useState("");
  const [scope, setScope] = useState("");
  const [activeScene, setActiveScene] = useState(0);
  const [voice, setVoice] = useState<VoicePreset | null>(null);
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

  const renderFailure = board && checkStoryboardRender(board).failure;
  const isCurrent = board?.id === currentId && board?.sourceDraftRevision === currentRevision;
  const revisionBase = activeRevision?.input.revisionBaseStoryboardVersionId ?? activeRevision?.input.expectedStoryboardVersionId;
  const revision = revisionBase === board?.id ? activeRevision : null;
  const canRevise = isCurrent || (editingExport && board?.sourceDraftRevision === currentRevision);
  const target = revision?.input.targetSceneId;
  const targetIndex = board?.scenes.findIndex(scene => scene.id === target) ?? -1;
  const updating = targetIndex >= 0 ? `Updating Scene ${targetIndex + 1}…` : "Updating storyboard…";
  const approved = approvedStoryboardId === id;
  const blockReason = activeRevision ? "Revision in progress. Video generation will unlock once the revision completes."
    : board && !isCurrent ? "This is an earlier storyboard. Open the current version to generate video."
      : draftDirty ? "Save the latest idea before generating video."
        : renderFailure?.message;
  const canApprove = isCurrent && !busy && !approving && !renderFailure && (Boolean(onRestart) || (!approved && voice !== null));
  const revisedScope = revision ? target ?? "" : scope;

  return <>
    <StudioHeader title={projectTitle} step="Storyboard" onIdea={onBack} />
    <main className="storyboard-review">
      {error ? <div className="board-panel"><p role="alert">{error}</p>
        <button type="button" className="button" onClick={() => setAttempt(value => value + 1)}>Try again</button>
      </div> : !board ? <p role="status">Loading storyboard…</p> : <div className="board-layout">
        <section className="board-main" aria-labelledby="board-title">
          <div className="board-summary board-panel">
            <div>
              <h1 id="board-title">{board.title}</h1>
              <div className="board-summary-meta">
                <span className="board-chip" aria-label={`Estimated duration ${seconds(board.estimatedDurationMs)}`}><LibraryIcon name="clock" />{seconds(board.estimatedDurationMs)}</span>
                <span className="board-chip"><LibraryIcon name="storyboard" />{board.scenes.length} scenes</span>
              </div>
            </div>
            <ReviewHistory board={board} currentId={currentId} earlierIds={earlierIds} revising={Boolean(revision)} onReview={onReview} />
          </div>
          {browserMode && isCurrent && (!approved || onRestart) && <p className="context">Video renders on this device. Keep this tab open until verification.</p>}
          {isCurrent && (approved && approvedVoice ? <p className="board-voice-picker">Narrator: {narrationLabel(approvedVoice, approvedVoiceLabel)}</p> :
            !approved && <NarrationPicker value={voice} onChange={setVoice} disabled={busy || approving} />)}
          <div className="board-actionbar">
            <div className="board-actions">
              <button type="button" className="button primary" disabled={!canApprove}
                aria-describedby={blockReason ? "board-block-reason" : undefined}
                onClick={() => {
                  if (!canApprove) return;
                  if (onRestart) onRestart();
                  else if (voice) onApprove(board.id, voice);
                }}>
                <LibraryIcon name="movie" />{onRestart ? "Render again" : approved ? "Video approved" : "Approve & generate video"}
              </button>
              <button type="button" className="button" onClick={onBack}><LibraryIcon name="back" />Back to idea</button>
            </div>
            <nav className="board-scene-index" aria-label="Scene index">
              <div className="board-index-caption"><span>Jump to scene</span><span>Total {seconds(board.estimatedDurationMs)}</span></div>
              <div className="board-scene-links">{board.scenes.map((scene, index) => <a key={scene.id} href={`#storyboard-scene-${index + 1}`}
                aria-current={activeScene === index ? "location" : undefined} data-flagged={scene.reviewFlags.length > 0 || undefined}
                data-updating={target === scene.id || undefined} onClick={event => {
                  const destination = document.getElementById(`storyboard-scene-${index + 1}`);
                  if (!destination) return;
                  event.preventDefault();
                  setActiveScene(index);
                  destination.focus({ preventScroll: true });
                  destination.scrollIntoView({ block: "start" });
                }}>
                <span>Scene {index + 1}{scene.reviewFlags.length > 0 && <span className="board-scene-dot" aria-label="Needs review" />}</span>
                <small>{seconds(scene.estimatedDurationMs)}</small>
              </a>)}</div>
            </nav>
          </div>
          {blockReason && <p className="board-block-reason" id="board-block-reason" role="status">{blockReason}</p>}
          {notice && <p className="notice" role="alert">{notice}</p>}
          {renderProgress && <div className="board-render-progress">{renderProgress}</div>}
          <section className="board-scenes" aria-label="Storyboard scenes">
            {board.scenes.map((scene, index) => <StoryboardScene key={`${board.id}:${scene.id}`} scene={scene} index={index}
              hasNextScene={index < board.scenes.length - 1}
              updating={Boolean(revision && (!target || target === scene.id))}
              changed={board.changedSceneIds.includes(scene.id)} />)}
          </section>
        </section>
        {(isCurrent || editingExport) && <aside className="board-revision board-panel" aria-labelledby="board-revision-heading">
          <h2 id="board-revision-heading"><LibraryIcon name="edit" />Request a revision</h2>
          {revision ? <div className="board-revision-state" role="status">
            <LibraryIcon name="sync" /><div><strong>{updating}</strong>
              <p>Video generation will unlock once the revision completes.</p></div>
          </div> : <p className="board-revision-description">Adjust pacing, narration tone, or visual focus before generating your video.</p>}
          {canRevise && <form onSubmit={event => {
            event.preventDefault();
            if (!busy && instruction.trim()) onRevise(board.id, instruction.trim(), scope || undefined);
          }}>
            <label>Apply to
              <select value={revisedScope} disabled={busy} onChange={event => setScope(event.target.value)}>
                <option value="">Whole storyboard</option>
                {board.scenes.map((scene, index) => <option key={scene.id} value={scene.id}>Scene {index + 1}: {scene.title}</option>)}
              </select>
            </label>
            <label>What should change?
              <textarea value={revision?.input.instruction ?? instruction} rows={5} maxLength={4000} readOnly={busy}
                onChange={event => setInstruction(event.target.value)} placeholder="Describe the change you want." />
            </label>
            <button type="submit" className="button primary" disabled={!instruction.trim() || busy}>
              <LibraryIcon name="sync" />{revision ? "Creating revision…" : "Create revision"}
            </button>
          </form>}
          {editingExport && <div className="board-fresh-storyboard">
            {!canRevise && <p className="board-revision-description">This export uses an earlier saved idea. Create a new storyboard from the latest idea.</p>}
            <button type="button" className="button" disabled={busy || approving} onClick={onCreateStoryboard}>
              <LibraryIcon name="storyboard" />{creatingStoryboard ? "Creating storyboard..." : "Create new storyboard"}
            </button>
          </div>}
        </aside>}
      </div>}
    </main>
  </>;
}
