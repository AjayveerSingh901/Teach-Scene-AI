import { useEffect, useState } from "react";
import { LibraryIcon } from "./library-icons.js";
import { PostComposer } from "./post-composer.js";
import type { VideoVersion } from "./render-types.js";
import { errorMessage, readApi } from "./studio-api.js";
import { videoScreenHref } from "./video-links.js";

const exportDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function ShareDashboard({ projectId, title, videoId, latestVideoId, instagramReturn }: {
  projectId: string; title: string; videoId: string; latestVideoId: string | null; instagramReturn: string | null;
}) {
  const [version, setVersion] = useState<VideoVersion | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const back = videoScreenHref(projectId, "video", version?.id ?? latestVideoId ?? "");

  useEffect(() => {
    if (!videoId) return;
    const controller = new AbortController();
    setError("");
    void readApi<VideoVersion>("/api/v1/videos/" + encodeURIComponent(videoId), {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
    }).then(video => {
      if (controller.signal.aborted) return;
      if (video.projectId !== projectId) {
        setError("This video belongs to a different project.");
        return;
      }
      setVersion(video);
    }).catch(cause => {
      if (!controller.signal.aborted) setError(errorMessage(cause));
    });
    return () => controller.abort();
  }, [videoId, projectId, attempt]);

  return <section className="video-preview share-dashboard">
    <header className="dashboard-heading">
      <div><p className="delivery-eyebrow">Share</p><h1>{title}</h1></div>
    </header>
    {version ? <div className="share-dashboard-layout">
      <aside className="panel share-dashboard-export" aria-labelledby="selected-export-heading">
        <h2 id="selected-export-heading">Selected export</h2>
        <p className="context">{version.id === latestVideoId ? "Latest verified export" : "Prior verified export"}</p>
        <video aria-label="Selected export preview" src={version.streamUrl} controls playsInline preload="metadata" />
        <dl>
          <div><dt>Exported</dt><dd>{exportDate.format(new Date(version.approvedAt))}</dd></div>
          <div><dt>Duration</dt><dd>{Math.round(version.durationMs / 1000)} seconds</dd></div>
          <div><dt>Format</dt><dd>Vertical MP4</dd></div>
        </dl>
        <a className="button" href={version.downloadUrl} download><LibraryIcon name="download" />Download MP4</a>
      </aside>
      <PostComposer key={version.id} version={version} instagramReturn={instagramReturn}
        onClose={() => location.assign(back)} />
    </div> : <div className="panel share-unavailable">
      {error ? <p className="notice" role="alert">{error}</p>
        : videoId ? <p role="status">Opening selected export…</p> : <p>Choose a verified export to share.</p>}
      {error && <button type="button" className="button" onClick={() => setAttempt(value => value + 1)}>Retry</button>}
      <a className="button" href={back}><LibraryIcon name="back" />Back to Video</a>
    </div>}
  </section>;
}
