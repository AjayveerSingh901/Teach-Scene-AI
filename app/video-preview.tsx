import { useEffect, useRef, useState, type ReactNode } from "react";
import { DeliveryPlayer } from "./delivery-player.js";
import { LibraryIcon } from "./library-icons.js";
import { instagramStatusText } from "./instagram-panel.js";
import type { InstagramSharing } from "./instagram-types.js";
import { PostComposer } from "./post-composer.js";
import { CaptionEditor } from "./caption-editor.js";
import type { RenderJob, VideoPage, VideoVersion } from "./render-types.js";
import { errorMessage, readApi } from "./studio-api.js";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function duration(ms: number) {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function VideoPreview({ projectUrl, latestId, title, onBack, progress, muted, onMuteChange, exportBusy, onCaptionExport, onReviewStoryboard }: {
  projectUrl: string; latestId: string; title: string; onBack: () => void; progress: ReactNode;
  muted: boolean; onMuteChange: (muted: boolean) => void;
  exportBusy: boolean; onCaptionExport: (job: RenderJob) => void;
  onReviewStoryboard: (id: string) => void;
}) {
  const [page, setPage] = useState<VideoPage>({ items: [], nextCursor: null });
  const [returnParams, setReturnParams] = useState(() => new URLSearchParams(location.search));
  const [retryReturn, setRetryReturn] = useState(0);
  const [returnError, setReturnError] = useState("");
  const [shareVideo, setShareVideo] = useState<VideoVersion | null>(null);
  const shareButton = useRef<HTMLButtonElement>(null);
  const [editOpen, setEditOpen] = useState(false);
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
  const editId = returnParams.get("edit");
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
    const share = returnParams.get("share");
    const id = share ?? editId;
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
      if (share) setShareVideo(video);
      else setEditOpen(true);
    }).catch(cause => { if (!controller.signal.aborted) setReturnError(errorMessage(cause)); });
    return () => controller.abort();
  }, [returnParams, retryReturn, videosUrl, editId]);

  function closeEdit() {
    if (editId) {
      const clean = new URL(location.href);
      clean.searchParams.delete("edit");
      history.replaceState(history.state, "", clean);
      setReturnParams(clean.searchParams);
      setReturnError("");
    }
    setEditOpen(false);
  }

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

  if (captionVideo) return <CaptionEditor key={captionVideo.id} title={title} version={captionVideo} muted={muted}
    onMuteChange={onMuteChange} onClose={() => setCaptionVideo(null)}
    onExport={job => {
      setCaptionVideo(null);
      onCaptionExport(job);
    }} />;

  function chooseVersion(id: string) {
    const choice = versions.find(item => item.id === id);
    if (!choice) return;
    setPlayerErrorId(null);
    setManualVersion(choice.id === latestVersion?.id ? null : choice);
  }

  const specs = version && (
    <dl>
      <div><dt>Duration</dt><dd>{duration(version.durationMs)}</dd></div>
      <div><dt>Format</dt><dd>Vertical MP4 <small>{version.width} × {version.height}</small></dd></div>
      <div><dt>Frame rate</dt><dd>{version.fps} fps</dd></div>
      <div><dt>File size</dt><dd>{new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(version.bytes / 1e6)} MB</dd></div>
    </dl>
  );
  const headline = <div className="delivery-headline">
    <p className="delivery-eyebrow">{shareVideo ? "Share video" : "Video & Share"}</p>
    <h1>{title}</h1>
    {!shareVideo && <div className="delivery-headline-actions">
      {version && <button className="button delivery-text-button" type="button"
        onClick={() => onReviewStoryboard(version.storyboardVersionId)}>Review source storyboard</button>}
      <button className="button delivery-text-button" type="button" onClick={onBack}>Back to storyboard</button>
    </div>}
  </div>;

  return (
    <section className="video-preview delivery-preview">
      {!version && headline}
      {progress}
      {resumingShare && <p role="status">Opening the Instagram draft…</p>}
      {editId && !returnError && !editOpen && <p role="status">Opening video editor…</p>}
      {returnError && !shareVideo && <div className="panel">
        <p className="notice" role="alert">{editId ? "Couldn’t open this video for editing." : "Couldn’t open the Instagram draft."} {returnError}</p>
        <button type="button" className="button" onClick={() => setRetryReturn(value => value + 1)}>Retry</button>
        {editId && <button type="button" className="button" onClick={closeEdit}>Return to preview</button>}
      </div>}
      {loading && <p role="status">Loading verified videos…</p>}
      {error && <div className="panel">
        <p className="notice" role="alert">{error}</p>
        <button type="button" className="button" onClick={() => setRetry(value => value + 1)}>Reload videos</button>
      </div>}
      {!loading && !error && !version && <p>No verified videos are available yet.</p>}
      {version && (
        <div className="delivery-grid">
          {headline}
          <section className="delivery-player" aria-label="Video preview">
            <DeliveryPlayer key={`${version.id}:${playerRetry}`} version={version} muted={muted}
              onMuteChange={onMuteChange} onError={() => setPlayerErrorId(version.id)} />
            {playerErrorId === version.id && <div className="video-player-error">
              <p className="notice" role="alert">This video couldn’t be played.</p>
              <button type="button" className="button" onClick={() => {
                setPlayerErrorId(null);
                setPlayerRetry(value => value + 1);
              }}>Retry playback</button>
            </div>}
            {!shareVideo && !editOpen && <button className="button delivery-caption-button" type="button"
              disabled={exportBusy || Boolean(editId)} onClick={() => setCaptionVideo(version)}>
              <LibraryIcon name="edit" />Edit captions
            </button>}
            {shareVideo && <div className="share-source">
              <p className="context">Selected video · {dateFormat.format(new Date(version.approvedAt))} · {duration(version.durationMs)}</p>
              <a className="button" href={version.downloadUrl} download>Download MP4</a>
            </div>}
          </section>
          <div className="delivery-inspector">
          {shareVideo ? <PostComposer key={shareVideo.id} version={shareVideo}
            instagramReturn={returnParams.get("share") === shareVideo.id ? returnParams.get("instagram") : null}
            onClose={closeComposer} /> : <>
            <section className="panel delivery-versions" aria-label="Export versions">
              <div className="delivery-version-row">
                <div className="delivery-version-buttons">
                  {versions.slice(0, 2).map(item => <button className="button" key={item.id} type="button"
                    aria-pressed={version.id === item.id} onClick={() => chooseVersion(item.id)}>
                    {item.id === latestId ? "Latest export" : "Prior verified export"}
                  </button>)}
                </div>
                <label className={versions.length > 2 ? "video-version" : "video-version delivery-mobile-version"}>
                  Video version
                  <select value={version.id} onChange={event => chooseVersion(event.target.value)}>
                    {versions.map(item => <option key={item.id} value={item.id}>
                      {item.id === latestId ? "Latest · " : ""}{dateFormat.format(new Date(item.approvedAt))} · {duration(item.durationMs)}
                    </option>)}
                  </select>
                </label>
                <span className="delivery-status">Ready</span>
              </div>
              {cursor && <button type="button" className="button" disabled={loadingMore || loading} onClick={() => void loadEarlier()}>
                {loadingMore ? "Loading…" : "Load earlier versions"}
              </button>}
              <p className="context"><LibraryIcon name="check" />Verified export · {dateFormat.format(new Date(version.approvedAt))}</p>
            </section>
            <div className="delivery-specs delivery-desktop-specs">{specs}</div>
            <details className="delivery-specs delivery-mobile-specs">
              <summary>Export specs</summary>
              {specs}
            </details>
                        {editOpen ? <section className="video-edit-choices" aria-labelledby="video-edit-heading">
              <p className="context">Step 1 of 3</p>
              <h3 id="video-edit-heading">Choose what to edit</h3>
              <ol className="video-edit-steps" aria-label="Editing steps">
                <li aria-current="step">Choose</li><li>Review changes</li><li>Export new version</li>
              </ol>
              <div className="form-actions">
                <button type="button" className="button primary" disabled={exportBusy} onClick={() => {
                  closeEdit();
                  setCaptionVideo(version);
                }}>Edit captions</button>
                <button type="button" className="button" onClick={() => {
                  closeEdit();
                  onReviewStoryboard(version.storyboardVersionId);
                }}>Review storyboard</button>
                <button type="button" className="button" onClick={closeEdit}>Cancel</button>
              </div>
              <p className="context">Edit the caption text, or review the narration and planned motion used for this video.</p>
              {exportBusy && <p className="context" role="status">Wait for the current export to finish before editing captions.</p>}
            </section> : null}

            <section className="panel delivery-action delivery-download">
              <div><h2>Export to device</h2><p>Save the finished vertical MP4.</p></div>
              <a className="button primary" href={version.downloadUrl} download><LibraryIcon name="download" />Download MP4</a>
            </section>
            <section className="panel delivery-action">
              <div><h2>Distribute explainer</h2><p>Prepare a post caption or publish to Instagram.</p></div>
              <button ref={shareButton} className="button" type="button" disabled={resumingShare}
                onClick={() => setShareVideo(version)}><LibraryIcon name="send" />Share video</button>
            </section>
            <RecentShares key={version.id} videoId={version.id} />
          </>}
          </div>
        </div>
      )}
    </section>
  );
}

function RecentShares({ videoId }: { videoId: string }) {
  const [sharing, setSharing] = useState<InstagramSharing | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function poll() {
      try {
        const result = await readApi<InstagramSharing>(`/api/v1/videos/${encodeURIComponent(videoId)}/instagram`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        });
        if (controller.signal.aborted) return;
        setSharing(result);
        setError(false);
        if (result.posts.some(post => !["published", "failed"].includes(post.status))) timer = window.setTimeout(poll, 5000);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void poll();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [videoId]);
  return <section className="panel delivery-recent" aria-labelledby="recent-share-heading">
    <h2 id="recent-share-heading"><LibraryIcon name="history" />Recent shares</h2>
    {error ? <p>Sharing history is unavailable.</p> : !sharing ? <p role="status">Loading sharing history…</p>
      : !sharing.posts.length ? <p>No posts for this video version yet.</p>
      : <ul>{sharing.posts.slice(0, 2).map(post => <li key={post.id}>
        <div><strong>{post.destination}</strong><small>{dateFormat.format(new Date(post.createdAt))}</small></div>
        {post.permalink ? <a href={post.permalink} target="_blank" rel="noreferrer">{instagramStatusText[post.status]}</a>
          : <span className="badge">{instagramStatusText[post.status]}</span>}
      </li>)}</ul>}
  </section>;
}
