import { useEffect, useRef, useState, type ReactNode } from "react";
import { NarrationPicker } from "./narration-picker.js";
import { narrationLabel, type VoicePreset } from "./render-types.js";
import { DeliveryPlayer } from "./delivery-player.js";
import { LibraryIcon } from "./library-icons.js";
import { videoScreenHref } from "./video-links.js";
import type { VideoPage, VideoVersion } from "./render-types.js";
import { errorMessage, readApi } from "./studio-api.js";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function duration(ms: number) {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function RerenderChoice({ version, busy, submit }: {
  version: VideoVersion; busy: boolean; submit: (id: string, voice: VoicePreset) => void;
}) {
  const [open, setOpen] = useState(false);
  const [voice, setVoice] = useState<VoicePreset | null>(null);
  if (!open) return <button className="button video-edit-action" type="button" disabled={busy} onClick={() => setOpen(true)}>
    <LibraryIcon name="sync" />
    <span><strong>Re-render video</strong><small>Choose a narrator for this storyboard.</small></span>
  </button>;
  return <div>
    <NarrationPicker preferredVoice={version.voicePreset} value={voice} onChange={setVoice} disabled={busy} />
    {voice && voice !== version.voicePreset && <p className="context">The new export will use the selected narrator. Your original video stays unchanged.</p>}
    <div className="form-actions">
      <button type="button" className="button primary" disabled={busy || !voice}
        onClick={() => { if (voice) submit(version.id, voice); }}>Start re-render</button>
      <button type="button" className="button" disabled={busy} onClick={() => { setVoice(null); setOpen(false); }}>Cancel</button>
    </div>
  </div>;
}

export function VideoPreview({ projectUrl, latestId, title, onBack, progress, muted, onMuteChange, exportBusy, onRerender, onEditVideo, pinnedId, onChooseVideo, onClearPin }: {
  projectUrl: string; latestId: string; title: string; onBack: () => void; progress: ReactNode;
  muted: boolean; onMuteChange: (muted: boolean) => void;
  exportBusy: boolean; onRerender: (videoId: string, voice: VoicePreset) => void;
  pinnedId: string | null; onChooseVideo: (id: string) => void; onClearPin: () => void;
  onEditVideo: (storyboardId: string) => void;
}) {
  const [page, setPage] = useState<VideoPage>({ items: [], nextCursor: null });
  const [retryReturn, setRetryReturn] = useState(0);
  const [returnError, setReturnError] = useState("");
  const [resolvedId, setResolvedId] = useState<string | null>(null);
  const [playbackRate, setPlaybackRate] = useState(1);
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
  const openingPinned = Boolean(pinnedId && resolvedId !== pinnedId);
  const version = openingPinned ? undefined : manualVersion ?? latestVersion;
  const versions = manualVersion && !items.some(item => item.id === manualVersion.id)
    ? [...items, manualVersion] : items;
  const videosUrl = `${projectUrl}/videos`;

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
    if (!pinnedId || resolvedId === pinnedId) return;
    const controller = new AbortController();
    setReturnError("");
    void readApi<VideoVersion>("/api/v1/videos/" + encodeURIComponent(pinnedId), {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
    }).then(video => {
      if (controller.signal.aborted) return;
      if (videosUrl !== `/api/v1/projects/${video.projectId}/videos`) {
        setReturnError("This video belongs to a different project.");
        return;
      }
      setManualVersion(video);
      setResolvedId(video.id);
    }).catch(cause => { if (!controller.signal.aborted) setReturnError(errorMessage(cause)); });
    return () => controller.abort();
  }, [pinnedId, retryReturn, videosUrl, resolvedId]);

  function openLatestExport() {
    setManualVersion(null);
    setResolvedId(null);
    setPlayerErrorId(null);
    onClearPin();
    setReturnError("");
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

  function chooseVersion(id: string) {
    const choice = versions.find(item => item.id === id);
    if (!choice) return;
    onChooseVideo(choice.id);
    setResolvedId(choice.id);
    setReturnError("");
    setPlayerErrorId(null);
    setManualVersion(choice);
  }

  const specs = version && (
    <dl>
      <div><dt>Duration</dt><dd>{duration(version.durationMs)}</dd></div>
      <div><dt>Format</dt><dd>Vertical MP4 <small>{version.width} × {version.height}</small></dd></div>
      <div><dt>Frame rate</dt><dd>{version.fps} fps</dd></div>
      <div><dt>File size</dt><dd>{new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(version.bytes / 1e6)} MB</dd></div>
    </dl>
  );
  return <section className="video-preview delivery-preview">
    <header className="delivery-headline">
      <p className="delivery-eyebrow">Video</p>
      <h1>{title}</h1>
      <button className="button delivery-text-button" type="button" onClick={onBack}>Back to storyboard</button>
    </header>
    {progress}
    {openingPinned && !returnError && <p role="status">Opening selected export…</p>}
    {returnError && <div className="panel">
      <p className="notice" role="alert">Couldn’t open the selected video. {returnError}</p>
      <div className="form-actions">
        <button type="button" className="button" onClick={() => setRetryReturn(value => value + 1)}>Retry</button>
        <button type="button" className="button" onClick={openLatestExport}>Open latest export</button>
      </div>
    </div>}
    {loading && !version && !openingPinned && <p role="status">Loading verified videos…</p>}
    {error && <div className="panel">
      <p className="notice" role="alert">{error}</p>
      <button type="button" className="button" onClick={() => setRetry(value => value + 1)}>Reload videos</button>
    </div>}
    {!loading && !error && !openingPinned && !version && <p>No verified videos are available yet.</p>}
    {version && <div className="delivery-grid">
      <section className="panel delivery-player" aria-label="Video preview">
        <DeliveryPlayer key={`${version.id}:${playerRetry}`} version={version} muted={muted}
          playbackRate={playbackRate} onPlaybackRateChange={setPlaybackRate}
          onMuteChange={onMuteChange} onError={() => setPlayerErrorId(version.id)} />
        {playerErrorId === version.id && <div className="video-player-error">
          <p className="notice" role="alert">This video couldn’t be played.</p>
          <button type="button" className="button" onClick={() => {
            setPlayerErrorId(null);
            setPlayerRetry(value => value + 1);
          }}>Retry playback</button>
        </div>}
      </section>
      <section className="panel delivery-inspector" aria-label="Export details and actions">
        <div className="delivery-version-row">
          <h2>Video export</h2><span className="delivery-status">Ready</span>
        </div>
        <label className="video-version">
          Video version
          <select value={version.id} onChange={event => chooseVersion(event.target.value)}>
            {versions.map(item => <option key={item.id} value={item.id}>
              {item.id === latestId ? "Latest · " : "Prior verified · "}{dateFormat.format(new Date(item.approvedAt))} · {duration(item.durationMs)}{item.voicePreset && " · " + narrationLabel(item.voicePreset, item.voiceLabel)}
            </option>)}
          </select>
        </label>
        {cursor && <button type="button" className="button" disabled={loadingMore || loading} onClick={() => void loadEarlier()}>
          {loadingMore ? "Loading…" : "Load earlier versions"}
        </button>}
        <div className="delivery-specs delivery-desktop-specs">{specs}</div>
        <details className="delivery-specs delivery-mobile-specs">
          <summary>Export specs</summary>
          {specs}
        </details>
        <section className="video-edit-choices" aria-labelledby="video-edit-heading">
          <h3 id="video-edit-heading">Edit options</h3>
          <button className="button video-edit-action" type="button" onClick={() => onEditVideo(version.storyboardVersionId)}>
            <LibraryIcon name="edit" />
            <span><strong>Edit video</strong><small>Revise the storyboard or create a new one.</small></span>
          </button>
          <RerenderChoice key={version.id} version={version} busy={exportBusy} submit={onRerender} />
          {exportBusy && <p className="context" role="status">Wait for the current export to finish before re-rendering.</p>}
        </section>
        <a className="button primary delivery-continue" href={videoScreenHref(version.projectId, "share", version.id)}>
          Continue to Share <LibraryIcon name="forward" />
        </a>
        <div className="delivery-secondary">
          <a className="button" href={version.downloadUrl} download><LibraryIcon name="download" />Download MP4</a>
        </div>
      </section>
    </div>}
  </section>;
}
