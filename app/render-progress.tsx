import { browserMode, discardBrowserExport, runBrowserExport } from "./browser-export.js";
import { narrateInBrowser } from "./browser-speech.js";
import { videoScreenHref } from "./video-links.js";
import { useEffect, useRef, useState } from "react";
import { NarrationPicker } from "./narration-picker.js";
import { LibraryIcon } from "./library-icons.js";
import { ApiError, errorMessage, readApi } from "./studio-api.js";
import type { Project } from "./project-types.js";
import { narrationLabel, type RenderJob, type RenderStage, type VoicePreset } from "./render-types.js";

const steps = [
  ["queued", "Queued", "Queued"],
  ["narrating", "Generating narration", "Narration"],
  ["timing", "Syncing motion and captions", "Motion & captions"],
  ["rendering", "Rendering video", "Rendering"],
  ["verifying", "Checking video", "Verification"],
] as const;
const stageLabel: Record<RenderStage, string> = { ...Object.fromEntries(steps.map(([stage, label]) => [stage, label])), ready: "Video ready" } as Record<RenderStage, string>;

export function useRenderApproval(projectUrl: string, initialJob: RenderJob | null) {
  const [job, setJob] = useState(initialJob);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState("");
  const request = useRef<{ url: string; body: string; key: string } | null>(null);
  const submittingNow = useRef(false);
  const active = job?.status === "queued" || job?.status === "running";
  const jobId = active ? job.id : null;
  const [speechMessage, setSpeechMessage] = useState("");
  const [encoding, setEncoding] = useState<{message: string; percent: number} | null>(null);
  useEffect(() => {
    if (browserMode && job && !active) void discardBrowserExport(job.id, job.attempt);
  }, [active, job?.id, job?.attempt]);
  const exportAttempt = job?.browserExport && job.type === "render" && job.status === "running" &&
    job.stage === "rendering" ? job.attempt : null;
  useEffect(() => {
    setEncoding(null);
    if (!jobId || !exportAttempt) return;
    const controller = new AbortController();
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    const report = (message: string, percent: number) => {
      if (!controller.signal.aborted) setEncoding({message, percent});
    };
    void runBrowserExport(jobId, exportAttempt, controller.signal, report).catch(() => {
      report("Browser export paused. Reload in desktop Chrome to resume, or cancel this render.", 0);
    }).finally(() => window.removeEventListener("beforeunload", warn));
    return () => { controller.abort(); window.removeEventListener("beforeunload", warn); };
  }, [jobId, exportAttempt]);
  const speechAttempt = active && job.browserVoice ? job.attempt : null;
  useEffect(() => {
    setSpeechMessage("");
    if (!speechAttempt || !job) return;
    const controller = new AbortController();
    const report = (message: string) => { if (!controller.signal.aborted) setSpeechMessage(message); };
    report("Preparing Kokoro on this device…");
    void narrateInBrowser(job, controller.signal, report).catch(() => {
      report("Narration paused. Check your connection and reload to resume, or cancel this render.");
    });
    return () => controller.abort();
  }, [jobId, speechAttempt]);

  useEffect(() => {
    if (!jobId) return;
    const controller = new AbortController();
    let timer: number;
    async function poll() {
      try {
        const next = await readApi<RenderJob>(`/api/v1/jobs/${jobId}`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        });
        if (controller.signal.aborted) return;
        setNotice("");
        setJob(current => {
          if (current?.id !== next.id || next.attempt < current.attempt) return current;
          if (next.attempt > current.attempt || current.status === "queued" || current.status === "running") return next;
          return current;
        });
        // Effect cleanup stops polling when the displayed attempt becomes terminal.
        timer = window.setTimeout(poll, 1000);
      } catch {
        if (controller.signal.aborted) return;
        setNotice("Couldn’t check render progress. The studio will try again.");
        timer = window.setTimeout(poll, 3000);
      }
    }
    void poll();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [jobId]);

  async function submit(url: string, body: string, onAccepted?: (job: RenderJob) => void, allowActive = false) {
    if (submittingNow.current || (active && !allowActive)) return;
    submittingNow.current = true;
    setSubmitting(true);
    setNotice("");
    if (request.current?.url !== url || request.current.body !== body) request.current = { url, body, key: crypto.randomUUID() };
    try {
      const accepted = await readApi<RenderJob>(url, {
        method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": request.current.key },
        body, signal: AbortSignal.timeout(8000),
      });
      onAccepted?.(accepted);
      setJob(current => current?.id === accepted.id && current.attempt > accepted.attempt ? current : accepted);
      request.current = null;
    } catch (error) {
      setNotice(errorMessage(error));
      if (error instanceof ApiError && (error.code === "JOB_NOT_RETRYABLE" || error.code === "RENDER_CANCEL_CONFLICT")) {
        request.current = null;
        try {
          const latest = await readApi<Project>(projectUrl, { signal: AbortSignal.timeout(8000) });
          setJob(latest.recentRenderJob);
        } catch {
          // Keep the original conflict message if refreshing the project fails.
        }
      }
    } finally {
      submittingNow.current = false;
      setSubmitting(false);
    }
  }
  return { job: exportAttempt && encoding && job ? {...job, progressPercent: encoding.percent} : job, active, submitting, notice: notice || (exportAttempt && encoding?.message) || (speechAttempt ? speechMessage : ""),
    approve: (storyboardVersionId: string, voicePreset: VoicePreset, onAccepted: (job: RenderJob) => void) =>
      submit(projectUrl + "/render-jobs", JSON.stringify({ storyboardVersionId, voicePreset }), onAccepted),
    rerender: (sourceVideoVersionId: string, onAccepted: (job: RenderJob) => void, voicePreset?: VoicePreset) =>
      submit(projectUrl + "/rerender-jobs", JSON.stringify({ sourceVideoVersionId, voicePreset }), onAccepted),
    cancel: () => {
      if (!active || !job) return;
      return submit("/api/v1/jobs/" + job.id + "/cancel", JSON.stringify({ expectedAttempt: job.attempt }), undefined, true);
    },
    retry: (onAccepted?: (job: RenderJob) => void, voicePreset?: VoicePreset) => {
      if (job?.status !== "failed" || !job.failure?.retryable) return;
      return submit("/api/v1/jobs/" + job.id + "/retry", JSON.stringify({ expectedAttempt: job.attempt, voicePreset }), onAccepted);
    },
  };
}

function RenderStages({ job, compact = false }: { job: RenderJob; compact?: boolean }) {
  const captionRender = job.type === "caption_render";
  const visibleSteps = captionRender ? steps.filter(([stage]) => stage !== "narrating") : steps;
  const currentStep = visibleSteps.findIndex(([stage]) => stage === job.stage);
  return (
    <ol className={compact ? "render-checklist" : "render-steps"} aria-label="Rendering stages">
      {visibleSteps.map(([stage, label, shortLabel], index) => {
        const current = index === currentStep;
        const done = index < currentStep;
        const state = done ? compact ? "Done" : "Complete" : current && job.status === "failed" ? "Stopped" :
          current && job.status === "running" ? "In progress" : "Waiting";
        return (
          <li key={stage} aria-current={current ? "step" : undefined} data-state={state}>
            <span className={compact ? "render-checklist-label" : undefined}>
              {compact && (done ? <LibraryIcon name="check" /> : <span className="render-step-dot" aria-hidden="true" />)}
              {captionRender && stage === "timing" ? compact ? "Caption timing" : "Preparing saved caption timing" : compact ? shortLabel : label}
            </span>
            <span className={compact ? "render-checklist-state" : "context"}>{state}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function RenderProgress({ job, notice }: { job: RenderJob | null; notice: string }) {
  if (!job && !notice) return null;
  const captionRender = job?.type === "caption_render";
  const headline = job?.status === "failed" ? "Render failed" : captionRender && job.stage === "timing" ? "Preparing saved caption timing" : job && stageLabel[job.stage];
  return (
    <section className="panel render-progress" aria-label="Video generation">
      {headline && <h2 role="status">{headline}</h2>}
      {job && job.attempt > 1 && <p className="context">Attempt {job.attempt}</p>}
      {notice && <p className={job?.browserVoice || job?.browserExport ? "context" : "notice"} role={job?.browserVoice || job?.browserExport ? "status" : "alert"}>{notice}</p>}
      {job?.failure && <p className="notice" role="alert">{job.failure.message}</p>}
      {job?.status === "succeeded" ? <p className="description">The finished MP4 was verified and saved.</p> : job && (
        <>
        <h3>Processing pipeline</h3>
        <RenderStages job={job} />
        </>
      )}
      {job?.status === "running" && job.progressPercent !== null && (
        <label className="render-meter">Render progress {job.progressPercent}%
          <progress value={job.progressPercent} max={100} />
        </label>
      )}
    </section>
  );
}

function ChangeNarrator({ currentVoice, retrying, onRetry }: {
  currentVoice: VoicePreset; retrying: boolean; onRetry: (voice: VoicePreset) => void;
}) {
  const [open, setOpen] = useState(false);
  const [voice, setVoice] = useState<VoicePreset | null>(null);
  if (!open) return <button className="button" type="button" disabled={retrying} onClick={() => setOpen(true)}>Change narrator</button>;
  return <>
    <NarrationPicker value={voice} onChange={setVoice} disabled={retrying} excludedVoice={currentVoice} />
    <button className="button" type="button" disabled={!voice || retrying} onClick={() => { if (voice) onRetry(voice); }}>
      Retry with this voice
    </button>
  </>;
}

export function RenderScreen({ title, job, notice, videoId, retrying, canReviseStoryboard, onBack, onPreview, onRetry, onRevise, onCancel }: {
  title: string; job: RenderJob; notice: string; videoId: string | null; retrying: boolean; canReviseStoryboard: boolean;
  onBack: () => void; onPreview: () => void; onRetry: (voice?: VoicePreset) => void; onRevise: () => void; onCancel: () => void;
}) {
  const failed = job.status === "failed";
  if (failed) return (
    <section className="video-preview render-recovery delivery-render">
      <div className="dashboard-heading">
        <div><p className="delivery-eyebrow">Video</p><h1>{title}</h1></div>
        <button type="button" className="button" onClick={onBack}>View storyboard for this render</button>
      </div>
      <div className="render-layout">
        <div className="recovery-stack delivery-render-stage">
          <section className="panel recovery-state" aria-labelledby="recovery-title">
            <p className="delivery-render-mark"><LibraryIcon name="attention" />Attempt {job.attempt}</p>
            <h2 id="recovery-title">{job.failure?.code === "RENDER_INTERRUPTED" ? "Rendering was interrupted" : "Render failed"}</h2>
            <p className="description" role="status">{job.failure?.message ?? "The approved storyboard is still saved."}</p>
            <p className="context">Stopped at {stageLabel[job.stage].toLowerCase()}</p>
            {notice && <p className={job?.browserVoice || job?.browserExport ? "context" : "notice"} role={job?.browserVoice || job?.browserExport ? "status" : "alert"}>{notice}</p>}
            {job.failure?.retryable ? <>
              <button type="button" className="button primary" disabled={retrying} onClick={() => onRetry()}>
                {retrying ? "Queuing render…" : "Retry render"}
              </button>
              {job.type === "render" &&
                <ChangeNarrator key={job.id + ":" + job.attempt} currentVoice={job.input.voicePreset} retrying={retrying} onRetry={onRetry} />}
              <p className="description">{job.type === "caption_render" ? "Start again from the saved video and caption edits." : "Start again from the approved storyboard."}</p>
            </> : <>
              <button type="button" className="button primary" onClick={onRevise}>
                {canReviseStoryboard ? "Revise storyboard" : "Edit idea"}
              </button>
              {!canReviseStoryboard && <p className="description">Create a storyboard from the saved idea before generating another video.</p>}
            </>}
          </section>
        </div>
        {videoId && <aside className="panel recovery-previous">
          <p className="context">Ready</p>
          <h2>Previous verified video</h2>
          <p className="description">You can still play or download your last verified export.</p>
          <div className="form-actions">
            <button type="button" className="button" onClick={onPreview}>Open previous video</button>
            <a className="button primary" href={videoScreenHref(job.projectId, "share", videoId)}>Share previous video</a>
            <a className="button" href={"/api/v1/videos/" + videoId + "/download"} download>Download previous MP4</a>
          </div>
        </aside>}
      </div>
    </section>
  );
  const captionRender = job.type === "caption_render";
  const label = captionRender && job.stage === "timing" ? "Preparing saved caption timing" : stageLabel[job.stage];
  const percent = job.status === "running" ? job.progressPercent : null;
  return (
    <section className="delivery-rendering" aria-labelledby="rendering-heading">
      <div className="panel render-job-panel">
        <header className="render-job-heading">
          <h1 id="rendering-heading">{captionRender ? "Updating your captions" : "Rendering your video"}</h1>
          <span className="render-format"><LibraryIcon name="portrait" />9:16 · Vertical</span>
        </header>
        {!captionRender && <p className="context">Narrator: {narrationLabel(job.input.voicePreset, job.input.voiceLabel)}</p>}
        <div className="render-current-stage">
          <div className="render-current-heading">
            <p role="status">{label}</p>
            <span>{percent !== null ? percent + "%" : job.status === "queued" ? "Waiting" : "In progress"}</span>
          </div>
          <div className="render-track" data-indeterminate={job.status === "running" && percent === null || undefined}>
            <progress aria-label={label + " progress"} max={100} value={job.status === "queued" ? 0 : percent ?? undefined} />
          </div>
        </div>
        {job.attempt > 1 && <p className="context">Attempt {job.attempt}</p>}
        {notice && <p className={job?.browserVoice || job?.browserExport ? "context" : "notice"} role={job?.browserVoice || job?.browserExport ? "status" : "alert"}>{notice}</p>}
        <RenderStages job={job} compact />
      </div>
      <aside className="panel render-illustration" aria-hidden="true">
        <div className="render-illustration-frame">
          <svg viewBox="0 0 180 320" fill="none">
            <circle cx="90" cy="160" r="54" stroke="#4a4453" strokeDasharray="4 4" />
            <circle cx="90" cy="160" r="28" stroke="#d4bbff" strokeOpacity=".45" strokeWidth="1.25" />
            <path d="M90 118 118 170H62Z" stroke="#d4bbff" strokeOpacity=".6" strokeWidth="1.25" />
            <path d="M42 122a64 64 0 0 1 96 0" stroke="#6d36c4" strokeLinecap="round" strokeWidth="1.5" />
            <circle cx="90" cy="160" r="3" fill="#d4bbff" />
          </svg>
          <span className="render-scan" />
        </div>
      </aside>
      <footer className="render-job-footer">
        <a className="button render-back-library" href="/studio"><LibraryIcon name="back" />Back to My Videos</a>
        <p>{browserMode && !captionRender ? "Keep this tab open until verification. Reopen on this device to resume a saved upload. Unfinished encoding restarts." : job.browserVoice ? "Keep this tab open until narration finishes. Reopen the project to resume." : "Your video will keep rendering if you leave."}</p>
        <button type="button" className="button render-cancel-button" disabled={retrying} onClick={onCancel}>
          {retrying ? "Cancelling…" : "Cancel rendering"}
        </button>
      </footer>
      <div className="render-job-links">
        <button type="button" className="button delivery-text-button" onClick={onBack}>View storyboard for this render</button>
        {videoId && <>
          <button type="button" className="button delivery-text-button" onClick={onPreview}>Open previous video</button>
          <a className="button delivery-text-button" href={videoScreenHref(job.projectId, "share", videoId)}>Share previous video</a>
        </>}
      </div>
    </section>
  );
}
