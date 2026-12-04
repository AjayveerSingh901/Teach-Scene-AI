import { useEffect, useRef, useState, type ReactNode } from "react";
import { PostComposer } from "./post-composer.js";
import { CaptionEditor } from "./caption-editor.js";
import type { RenderJob, VideoPage, VideoVersion } from "./render-types.js";
import { errorMessage, readApi } from "./studio-api.js";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function duration(ms: number) {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function VideoPreview({ projectUrl, latestId, onBack, progress, muted, onMuteChange, exportBusy, onCaptionExport }: {
  projectUrl: string; latestId: string; onBack: () => void; progress: ReactNode;
  muted: boolean; onMuteChange: (muted: boolean) => void;
  exportBusy: boolean; onCaptionExport: (job: RenderJob) => void;
}) {
  const [page, setPage] = useState<VideoPage>({ items: [], nextCursor: null });
  const [returnParams, setReturnParams] = useState(() => new URLSearchParams(location.search));
  const [retryReturn, setRetryReturn] = useState(0);
  const [returnError, setReturnError] = useState("");
  const [shareVideo, setShareVideo] = useState<VideoVersion | null>(null);
  const shareButton = useRef<HTMLButtonElement>(null);
  const [captionVideo, setCaptionVideo] = useState<VideoVersion | null>(null);
  const [manualVersion, setManualVersion] = useState<VideoVersion | null>(null);
  const request = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState("");
  const [playerErrorId, setPlayerErrorId] = useState<string | null>(null);
  const [playerRetry, setPlayerRetry] = useState(0);
  const { items, nextCursor: cursor } = page;
  const latestVersion = items.find(item => item.id === latestId) ?? items[0];
  const version = shareVideo ?? manualVersion ?? latestVersion;
  const versions = manualVersion && !items.some(item => item.id === manualVersion.id)
    ? [...items, manualVersion] : items;
  const videosUrl = `${projectUrl}/videos`;
  const resumingShare = returnParams.has("share") && !shareVideo && !returnError;

  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setLoadingMore(false);
    setError("");
    void readApi<VideoPage>(videosUrl, { signal: controller.signal }).then(firstPage => {
      if (controller.signal.aborted) return;
      setPage(current => {
        const ids = new Set(firstPage.items.map(item => item.id));
        const tail = current.items.at(-1);
        if (!firstPage.nextCursor || !tail || ids.has(tail.id) || !current.items.some(item => ids.has(item.id))) {
          return firstPage;
        }
        return { items: [...firstPage.items, ...current.items.filter(item => !ids.has(item.id))],
          nextCursor: current.nextCursor };
      });
    }).catch(error => {
      if (!controller.signal.aborted) setError(errorMessage(error));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [latestId, retry, videosUrl]);

  useEffect(() => {
    const id = returnParams.get("share");
    if (!id) return;
    const controller = new AbortController();
    setReturnError("");
    void readApi<VideoVersion>("/api/v1/videos/" + encodeURIComponent(id), {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
    }).then(video => {
      if (controller.signal.aborted) return;
      if (videosUrl !== `/api/v1/projects/${video.projectId}/videos`) {
        setReturnError("This video belongs to a different project.");
        return;
      }
      setManualVersion(video);
      setShareVideo(video);
    }).catch(cause => { if (!controller.signal.aborted) setReturnError(errorMessage(cause)); });
    return () => controller.abort();
  }, [returnParams, retryReturn, videosUrl]);

  function closeComposer() {
    if (returnParams.has("share")) {
      const clean = new URL(location.href);
      clean.searchParams.delete("share");
      clean.searchParams.delete("instagram");
      history.replaceState(history.state, "", clean);
      setReturnParams(clean.searchParams);
      setReturnError("");
    }
    setShareVideo(null);
    requestAnimationFrame(() => shareButton.current?.focus());
  }

  async function loadEarlier() {
    const signal = request.current?.signal;
    if (!cursor || loading || loadingMore || !signal || signal.aborted) return;
    setLoadingMore(true);
    setError("");
    try {
      const next = await readApi<VideoPage>(`${videosUrl}?cursor=${encodeURIComponent(cursor)}`, { signal });
      if (signal.aborted) return;
      setPage(current => ({ items: [...current.items, ...next.items], nextCursor: next.nextCursor }));
    } catch (error) {
      if (!signal.aborted) setError(errorMessage(error));
    } finally {
      if (!signal.aborted) setLoadingMore(false);
    }
  }

  if (captionVideo) return <CaptionEditor key={captionVideo.id} version={captionVideo} muted={muted}
    onMuteChange={onMuteChange} onClose={() => setCaptionVideo(null)}
    onExport={job => {
      setCaptionVideo(null);
      onCaptionExport(job);
    }} />;

  return (
    <section className="video-preview">
      <div className="dashboard-heading">
        <div>
          <p className="context">Video &amp; Share</p>
          <h1>{shareVideo ? "Share video" : "Preview your video"}</h1>
        </div>
        {!shareVideo && <button type="button" className="button" onClick={onBack}>Back to storyboard</button>}
      </div>
      {progress}
      {resumingShare && <p role="status">Opening the Instagram draft…</p>}
      {returnError && !shareVideo && <div className="panel">
        <p className="notice" role="alert">Couldn’t open the Instagram draft. {returnError}</p>
        <button type="button" className="button" onClick={() => setRetryReturn(value => value + 1)}>Retry opening draft</button>
      </div>}
      {loading && <p role="status">Loading verified videos…</p>}
      {error && <div className="panel">
        <p className="notice" role="alert">{error}</p>
        <button type="button" className="button" onClick={() => setRetry(value => value + 1)}>Reload videos</button>
      </div>}
      {!loading && !error && !version && <p>No verified videos are available yet.</p>}
      {version && (
        <div className={shareVideo ? "video-layout share-layout" : "video-layout"}>
          <div className="panel video-canvas">
            <div className="video-canvas-heading"><h2>Preview canvas</h2><span className="badge">9:16 · Vertical</span></div>
            <div className="video-screen">
            <video key={`${version.id}:${playerRetry}`} aria-label="Finished explainer"
              controls playsInline preload="metadata" muted={muted} src={version.streamUrl}
              onError={() => setPlayerErrorId(version.id)}
              onVolumeChange={event => onMuteChange(event.currentTarget.muted)}>
              Your browser does not support MP4 playback.
            </video>
            </div>
            <label className="preview-mute">
              <input type="checkbox" checked={muted} onChange={event => onMuteChange(event.target.checked)} />
              Preview muted
            </label>
            {shareVideo && <div className="share-source">
              <p className="context">Selected video · {dateFormat.format(new Date(version.approvedAt))} · {duration(version.durationMs)}</p>
              <a className="button" href={version.downloadUrl} download>Download MP4</a>
            </div>}
          </div>
          {shareVideo ? <PostComposer key={shareVideo.id} version={shareVideo}
            instagramReturn={returnParams.get("share") === shareVideo.id ? returnParams.get("instagram") : null}
            onClose={closeComposer} /> : <div className="panel video-options">
            <div className="video-canvas-heading"><h2>Verified video</h2><span className="badge">Ready</span></div>
            <label className="video-version">
              Video version
              <select value={version.id} onChange={event => {
                const choice = versions.find(item => item.id === event.target.value);
                if (!choice) return;
                setPlayerErrorId(null);
                setManualVersion(choice.id === latestVersion?.id ? null : choice);
              }}>
                {versions.map(item => <option key={item.id} value={item.id}>
                  {item.id === latestId ? "Latest · " : ""}{dateFormat.format(new Date(item.approvedAt))} · {duration(item.durationMs)}
                </option>)}
              </select>
            </label>
            {cursor && <button type="button" className="button" disabled={loadingMore || loading} onClick={() => void loadEarlier()}>
              {loadingMore ? "Loading…" : "Load earlier versions"}
            </button>}
            <dl className="video-specs">
              <div><dt>Duration</dt><dd>{duration(version.durationMs)}</dd></div>
              <div><dt>Format</dt><dd>Vertical MP4</dd></div>
              <div><dt>Resolution</dt><dd>{version.width} × {version.height}</dd></div>
              <div><dt>Frame rate</dt><dd>{version.fps} fps</dd></div>
              <div><dt>File size</dt><dd>{new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(version.bytes / 1e6)} MB</dd></div>
            </dl>
            {playerErrorId === version.id && (
              <div className="video-player-error">
                <p className="notice" role="alert">This video couldn’t be played. Try loading the preview again.</p>
                <button type="button" className="button" onClick={() => {
                  setPlayerErrorId(null);
                  setPlayerRetry(value => value + 1);
                }}>Retry playback</button>
              </div>
            )}
            <button className="button" type="button" disabled={exportBusy} onClick={() => setCaptionVideo(version)}>Edit captions</button>
            <section className="share-board" aria-labelledby="share-board-heading">
              <h3 id="share-board-heading">Sharing board</h3>
              <div className="share-destination">
                <strong>Sharing options</strong>
                <p className="description">Download this version and prepare a caption, or connect Instagram to publish a Reel.</p>
              </div>
              <div className="form-actions">
                <button ref={shareButton} className="button primary" type="button" disabled={resumingShare} onClick={() => setShareVideo(version)}>Share video</button>
                <a className="button" href={version.downloadUrl} download>Download MP4</a>
              </div>
            </section>
          </div>}
        </div>
      )}
    </section>
  );
}
