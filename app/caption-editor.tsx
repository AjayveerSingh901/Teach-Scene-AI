import { useEffect, useRef, useState, type FormEvent } from "react";
import { CAPTION_TEXT_LIMIT, type CaptionSegment, type RenderJob, type VideoVersion } from "./render-types.js";
import { errorMessage, readApi } from "./studio-api.js";

function timecode(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0") + "." + String(Math.floor(ms % 1000 / 10)).padStart(2, "0");
}

export function CaptionEditor({ title, version, muted, onMuteChange, onClose, onExport }: {
  title: string; version: VideoVersion; muted: boolean; onMuteChange: (muted: boolean) => void;
  onClose: () => void; onExport: (job: RenderJob) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const pendingSeek = useRef<number | null>(null);
  const request = useRef<{ body: string; key: string } | null>(null);
  const inFlight = useRef(false);
  const [segments, setSegments] = useState<CaptionSegment[] | null>(null);
  const [changes, setChanges] = useState<Record<string, string>>({});
  const [timeMs, setTimeMs] = useState(0);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [playerError, setPlayerError] = useState(false);
  const url = "/api/v1/videos/" + version.id;
  const active = segments?.find(segment => segment.startMs <= timeMs && timeMs < segment.endMs);
  const edits = (segments ?? []).flatMap(segment => {
    const text = changes[segment.id]?.trim().replace(/\s+/gu, " ");
    return text !== undefined && text !== segment.text ? [{ segmentId: segment.id, text }] : [];
  });
  const invalid = edits.some(edit => !edit.text || [...edit.text].length > CAPTION_TEXT_LIMIT);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    void readApi<{ segments: CaptionSegment[] }>(url + "/captions", {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
    }).then(data => {
      if (!controller.signal.aborted) setSegments(data.segments);
    }).catch(cause => {
      if (!controller.signal.aborted) setError(errorMessage(cause));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [url, reload]);

  useEffect(() => {
    if (!edits.length) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [edits.length]);

  function preview(segment: CaptionSegment) {
    setTimeMs(segment.startMs);
    const player = video.current;
    if (!player || player.readyState < 1) {
      pendingSeek.current = segment.startMs;
      return;
    }
    player.pause();
    player.currentTime = segment.startMs / 1000;
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!edits.length || invalid || inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setError("");
    const body = JSON.stringify({ edits });
    if (request.current?.body !== body) request.current = { body, key: crypto.randomUUID() };
    try {
      const job = await readApi<RenderJob>(url + "/caption-revisions", {
        method: "POST", body,
        headers: { "Content-Type": "application/json", "Idempotency-Key": request.current.key },
        signal: AbortSignal.timeout(8000),
      });
      onExport(job);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <section className="video-preview caption-editor delivery-caption-editor">
      <div className="dashboard-heading">
        <div>
          <p className="context">Video &amp; Share · Step 2 of 3</p>
          <h1>Edit Captions — {title}</h1>
        </div>
        <button type="button" className="button" disabled={submitting} onClick={onClose}>Back to Video &amp; Share</button>
      </div>
      <p className="delivery-caption-notice"><strong>New export.</strong> Your edits keep the original narration and timing. The original video stays available.</p>
      <form onSubmit={event => void save(event)}>
        <div className="caption-layout">
          <section className="panel caption-preview" aria-labelledby="caption-preview-title">
            <div className="video-canvas-heading"><h2 id="caption-preview-title">Preview</h2><span className="badge">9:16 · Vertical</span></div>
            <div className="video-screen">
              <video ref={video} controls playsInline preload="metadata" muted={muted}
                src={version.streamUrl} aria-label="Original video"
                onLoadedMetadata={event => {
                  if (pendingSeek.current !== null) event.currentTarget.currentTime = pendingSeek.current / 1000;
                  pendingSeek.current = null;
                }}
                onTimeUpdate={event => setTimeMs(Math.round(event.currentTarget.currentTime * 1000))}
                onSeeked={event => setTimeMs(Math.round(event.currentTarget.currentTime * 1000))}
                onVolumeChange={event => onMuteChange(event.currentTarget.muted)}
                onError={() => setPlayerError(true)} />
            </div>
            <p className="context">{timecode(timeMs)} / {timecode(version.durationMs)}</p>
            {playerError && <p className="notice" role="alert">This video couldn’t be played.</p>}
            <div className="caption-sample">
              <p className="context">Edited caption preview</p>
              <p>{active ? changes[active.id] ?? active.text : "Play the video or preview a cue."}</p>
            </div>
          </section>
          <section className="panel caption-segments" aria-labelledby="caption-segments-title">
            <div className="video-canvas-heading">
              <h2 id="caption-segments-title">Caption cues</h2>
              {segments && <span className="badge">{segments.length} segments</span>}
            </div>
            {loading && <p role="status">Loading saved captions…</p>}
            {error && <p className="notice" role="alert">{error}</p>}
            {!loading && !segments && <button type="button" className="button" onClick={() => setReload(value => value + 1)}>Reload captions</button>}
            <ol>
              {segments?.map((segment, index) => {
                const text = changes[segment.id] ?? segment.text;
                const invalidText = text !== segment.text && (!text.trim() || [...text.trim().replace(/\s+/gu, " ")].length > CAPTION_TEXT_LIMIT);
                return <li key={segment.id} aria-current={active?.id === segment.id ? "true" : undefined}>
                  <div className="caption-row-meta">
                    <p className="context">{timecode(segment.startMs)}–{timecode(segment.endMs)} · {segment.sceneTitle}</p>
                    <button type="button" className="button" onClick={() => preview(segment)}
                      aria-label={"Preview cue " + (index + 1)} disabled={playerError}>Preview cue</button>
                  </div>
                  <label className="caption-field">
                    <span>Caption {index + 1}</span>
                    <textarea rows={2} maxLength={CAPTION_TEXT_LIMIT * 2} disabled={submitting} value={text}
                      aria-invalid={invalidText || undefined} aria-describedby={segment.id + "-count"} spellCheck
                      onChange={event => setChanges(current => ({ ...current, [segment.id]: event.target.value }))} />
                  </label>
                  <small id={segment.id + "-count"} className={invalidText ? "notice" : "context"}>
                    {invalidText ? "Use 1 to " + CAPTION_TEXT_LIMIT + " characters." : [...text].length + " / " + CAPTION_TEXT_LIMIT + " characters"}
                  </small>
                </li>;
              })}
            </ol>
          </section>
        </div>
        <div className="caption-actions">
          <p className="description"><strong>Step 3 of 3.</strong> Export a new version and keep the original.</p>
          <div className="form-actions">
            <button type="button" className="button" disabled={submitting} onClick={onClose}>Cancel</button>
            <button type="submit" className="button primary" disabled={!edits.length || invalid || submitting}>
              {submitting ? "Starting export…" : "Export new version"}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
