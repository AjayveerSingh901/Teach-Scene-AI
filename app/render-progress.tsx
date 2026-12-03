import { useEffect, useRef, useState } from "react";
import { errorMessage, readApi } from "./studio-api.js";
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
  const request = useRef<{ id: string; key: string } | null>(null);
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

  async function approve(id: string) {
    if (submittingNow.current || active) return;
    submittingNow.current = true;
    setSubmitting(true);
    setNotice("");
    if (request.current?.id !== id) request.current = { id, key: crypto.randomUUID() };
    try {
      setJob(await readApi<RenderJob>(`${projectUrl}/render-jobs`, {
        method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": request.current.key },
        body: JSON.stringify({ storyboardVersionId: id }), signal: AbortSignal.timeout(8000),
      }));
      request.current = null;
    } catch (error) {
      setNotice(errorMessage(error));
    } finally {
      submittingNow.current = false;
      setSubmitting(false);
    }
  }
  return { job, active, submitting, notice, approve };
}

export function RenderProgress({ job, notice }: { job: RenderJob | null; notice: string }) {
  if (!job && !notice) return null;
  const currentStep = steps.findIndex(([stage]) => stage === job?.stage);
  const headline = job?.status === "failed" ? "Render failed" : job && stageLabel[job.stage];
  return (
    <section className="panel render-progress" aria-label="Video generation">
      {headline && <h2 role="status">{headline}</h2>}
      {notice && <p className="notice" role="alert">{notice}</p>}
      {job?.failure && <p className="notice" role="alert">{job.failure.message}</p>}
      {job?.status === "succeeded" ? <p className="description">The finished MP4 was verified and saved locally.</p> : job && (
        <>
        <h3>Processing pipeline</h3>
        <ol className="render-steps">
          {steps.map(([stage, label], index) => (
            <li key={stage} aria-current={index === currentStep ? "step" : undefined}>
              <span>{label}</span>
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

export function RenderScreen({ title, job, notice, hasVideo, onBack, onPreview }: {
  title: string; job: RenderJob; notice: string; hasVideo: boolean; onBack: () => void; onPreview: () => void;
}) {
  const failed = job.status === "failed";
  return (
    <section className="video-preview">
      <div className="dashboard-heading">
        <div>
          <p className="context">Video &amp; Share</p>
          <h1>{title}</h1>
        </div>
        <button type="button" className="button" onClick={onBack}>View storyboard for this render</button>
      </div>
      <div className="render-layout">
        <div>
          <RenderProgress job={job} notice={notice} />
          {!failed && <p className="description">You can return to My videos while your video renders.</p>}
          {hasVideo && <button type="button" className="button" onClick={onPreview}>Open previous video</button>}
        </div>
        <aside className="panel render-specs">
          <h2>Video export</h2>
          <dl className="video-specs">
            <div><dt>Format</dt><dd>Vertical MP4</dd></div>
            <div><dt>Resolution</dt><dd>1080 × 1920</dd></div>
            <div><dt>Frame rate</dt><dd>30 fps</dd></div>
          </dl>
          {!failed && <p className="description">Download becomes available after verification.</p>}
        </aside>
      </div>
    </section>
  );
}
