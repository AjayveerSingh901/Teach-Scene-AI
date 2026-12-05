import { useEffect, useRef, useState } from "react";
import { LibraryIcon } from "./library-icons.js";
import { ApiError, errorMessage, readApi } from "./studio-api.js";
import type { Project } from "./project-types.js";
import type { RenderJob, RenderStage } from "./render-types.js";

const steps = [
  ["queued", "Queued"],
  ["narrating", "Generating narration"],
  ["timing", "Syncing motion and captions"],
  ["rendering", "Rendering video"],
  ["verifying", "Checking video"],
] as const;
const stageLabel: Record<RenderStage, string> = { ...Object.fromEntries(steps), ready: "Video ready" } as Record<RenderStage, string>;

export function useRenderApproval(projectUrl: string, initialJob: RenderJob | null) {
  const [job, setJob] = useState(initialJob);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState("");
  const request = useRef<{ url: string; body: string; key: string } | null>(null);
  const submittingNow = useRef(false);
  const active = job?.status === "queued" || job?.status === "running";
  const jobId = active ? job.id : null;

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
        setJob(next);
        if (next.status === "queued" || next.status === "running") timer = window.setTimeout(poll, 1000);
      } catch {
        if (controller.signal.aborted) return;
        setNotice("Couldn’t check render progress. The studio will try again.");
        timer = window.setTimeout(poll, 3000);
      }
    }
    void poll();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [jobId]);

  async function submit(url: string, body: string) {
    if (submittingNow.current || active) return;
    submittingNow.current = true;
    setSubmitting(true);
    setNotice("");
    if (request.current?.url !== url || request.current.body !== body) request.current = { url, body, key: crypto.randomUUID() };
    try {
      setJob(await readApi<RenderJob>(url, {
        method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": request.current.key },
        body, signal: AbortSignal.timeout(8000),
      }));
      request.current = null;
    } catch (error) {
      setNotice(errorMessage(error));
      if (error instanceof ApiError && error.code === "JOB_NOT_RETRYABLE") {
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
  return { job, active, submitting, notice,
    track: (next: RenderJob) => { setNotice(""); setJob(next); },
    approve: (storyboardVersionId: string) => submit(projectUrl + "/render-jobs", JSON.stringify({ storyboardVersionId })),
    retry: () => {
      if (job?.status !== "failed" || !job.failure?.retryable) return;
      return submit("/api/v1/jobs/" + job.id + "/retry", JSON.stringify({ expectedAttempt: job.attempt }));
    },
  };
}

export function RenderProgress({ job, notice }: { job: RenderJob | null; notice: string }) {
  if (!job && !notice) return null;
  const captionRender = job?.type === "caption_render";
  const visibleSteps = captionRender ? steps.filter(([stage]) => stage !== "narrating") : steps;
  const currentStep = visibleSteps.findIndex(([stage]) => stage === job?.stage);
  const headline = job?.status === "failed" ? "Render failed" : captionRender && job.stage === "timing" ? "Preparing saved caption timing" : job && stageLabel[job.stage];
  return (
    <section className="panel render-progress" aria-label="Video generation">
      {headline && <h2 role="status">{headline}</h2>}
      {job && job.attempt > 1 && <p className="context">Attempt {job.attempt}</p>}
      {notice && <p className="notice" role="alert">{notice}</p>}
      {job?.failure && <p className="notice" role="alert">{job.failure.message}</p>}
      {job?.status === "succeeded" ? <p className="description">The finished MP4 was verified and saved locally.</p> : job && (
        <>
        <h3>Processing pipeline</h3>
        <ol className="render-steps">
          {visibleSteps.map(([stage, label], index) => (
            <li key={stage} aria-current={index === currentStep ? "step" : undefined}>
              <span>{captionRender && stage === "timing" ? "Preparing saved caption timing" : label}</span>
              <span className="context">{index < currentStep ? "Complete" : index === currentStep ?
                job.status === "failed" ? "Stopped" : job.status === "queued" ? "Waiting" : "In progress" : "Waiting"}</span>
            </li>
          ))}
        </ol>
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

export function RenderScreen({ title, job, notice, videoId, retrying, canReviseStoryboard, onBack, onPreview, onRetry, onRevise }: {
  title: string; job: RenderJob; notice: string; videoId: string | null; retrying: boolean; canReviseStoryboard: boolean;
  onBack: () => void; onPreview: () => void; onRetry: () => void; onRevise: () => void;
}) {
  const failed = job.status === "failed";
  if (failed) return (
    <section className="video-preview render-recovery delivery-render">
      <div className="dashboard-heading">
        <div><p className="delivery-eyebrow">Render recovery</p><h1>{title}</h1></div>
        <button type="button" className="button" onClick={onBack}>View storyboard for this render</button>
      </div>
      <div className="render-layout">
        <div className="recovery-stack delivery-render-stage">
          <section className="panel recovery-state" aria-labelledby="recovery-title">
            <p className="delivery-render-mark"><LibraryIcon name="attention" />Attempt {job.attempt}</p>
            <h2 id="recovery-title">{job.failure?.code === "RENDER_INTERRUPTED" ? "Rendering was interrupted" : "Render failed"}</h2>
            <p className="description" role="status">{job.failure?.message ?? "The approved storyboard is still saved."}</p>
            <p className="context">Stopped at {stageLabel[job.stage].toLowerCase()}</p>
            {notice && <p className="notice" role="alert">{notice}</p>}
            {job.failure?.retryable ? <>
              <button type="button" className="button primary" disabled={retrying} onClick={onRetry}>
                {retrying ? "Queuing retry…" : "Retry render"}
              </button>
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
            <a className="button" href={"/api/v1/videos/" + videoId + "/download"} download>Download previous MP4</a>
          </div>
        </aside>}
      </div>
    </section>
  );
  return (
    <section className="video-preview delivery-render">
      <div className="dashboard-heading">
        <div>
          <p className="delivery-eyebrow">Rendering · Video &amp; Share</p>
          <h1>{title}</h1>
        </div>
        <button type="button" className="button" onClick={onBack}>View storyboard for this render</button>
      </div>
      <div className="render-layout">
        <div className="delivery-render-stage">
          <div className="delivery-render-mark"><LibraryIcon name="progress" />9:16 · Vertical</div>
          <RenderProgress job={job} notice={notice} />
          <p className="description">You can return to My videos while your video renders.</p>
        </div>
        <aside className="panel render-specs">
          <h2>Delivery</h2>
          <dl className="video-specs">
            <div><dt>Format</dt><dd>Vertical MP4</dd></div>
            <div><dt>Resolution</dt><dd>1080 × 1920</dd></div>
            <div><dt>Frame rate</dt><dd>30 fps</dd></div>
          </dl>
          <div className="delivery-unavailable" aria-label="Actions available after verification">
            <button type="button" className="button primary" disabled>Download MP4</button>
            <button type="button" className="button" disabled>Edit captions</button>
            <button type="button" className="button" disabled>Share video</button>
          </div>
          <p className="description">Preview and delivery become available after verification.</p>
          {videoId && <button type="button" className="button" onClick={onPreview}>Open previous video</button>}
        </aside>
      </div>
    </section>
  );
}
