import { useEffect, useRef, useState } from "react";
import type { InstagramConnection, InstagramPost, InstagramSharing } from "./instagram-types.js";
import { errorMessage, readApi } from "./studio-api.js";

const instagramStatusText: Record<InstagramPost["status"], string> = {
  queued: "Queued", preparing: "Preparing video", processing: "Waiting for Instagram",
  publishing: "Publishing", checking: "Checking status", published: "Published", failed: "Action needed",
};
const accountMessage: Record<string, string> = {
  connected: "Instagram connected. Review the Reel when you’re ready.",
  canceled: "The Instagram connection was canceled.",
  failed: "Instagram did not finish connecting. Select one professional Instagram account, approve the requested access, and try again.",
};
const postTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function InstagramPanel({ videoUrl, caption, ready, returnStatus, beforeConnect }: {
  videoUrl: string; caption: string; ready: boolean; returnStatus: string | null; beforeConnect: () => void;
}) {
  const url = videoUrl + "/instagram";
  const [sharing, setSharing] = useState<InstagramSharing | null>(null);
  const [review, setReview] = useState<{ target: InstagramConnection; caption: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const busyNow = useRef(false);
  const intendedPost = useRef<{ key: string; body: string } | null>(null);
  const connection = sharing?.connection;
  const posts = sharing?.posts ?? [];
  const duplicate = posts.some(post => post.destinationId === connection?.id && post.status !== "failed");

  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function poll() {
      try {
        const result = await readApi<InstagramSharing>(url, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]) });
        if (controller.signal.aborted) return;
        setSharing(result);
        setLoadError("");
        if (result.posts.some(post => post.status !== "published" && post.status !== "failed")) {
          timer = window.setTimeout(poll, 5000);
        }
      } catch (cause) {
        if (!controller.signal.aborted) setLoadError(errorMessage(cause));
      }
    }
    void poll();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [url, reload]);

  async function act(action: string, operation?: () => Promise<void>) {
    if (busyNow.current) return;
    busyNow.current = true;
    setBusy(true);
    setError("");
    try {
      if (operation) await operation();
      else await readApi<object>(url + "/" + action, { method: "POST", signal: AbortSignal.timeout(10_000) });
    } catch (cause) {
      setError(cause instanceof Error && cause.name === "CaptionRestoreError" ? cause.message : errorMessage(cause));
    } finally {
      busyNow.current = false;
      setBusy(false);
      setReload(value => value + 1);
    }
  }

  function connect() {
    return act("connect", async () => {
      const result = await readApi<{ authorizationUrl: string }>(url + "/connect", { method: "POST", signal: AbortSignal.timeout(10_000) });
      beforeConnect();
      location.assign(result.authorizationUrl);
    });
  }

  function publish() {
    if (!review || !ready || review.caption !== caption || review.target.id !== connection?.id || connection.reconnect) return;
    const body = JSON.stringify({ destinationId: review.target.id, caption: review.caption });
    if (intendedPost.current?.body !== body) intendedPost.current = { key: crypto.randomUUID(), body };
    const key = intendedPost.current.key;
    return act("publish", async () => {
      await readApi<InstagramPost>(url + "/publish", { method: "POST", headers: {
        "Idempotency-Key": key, "Content-Type": "application/json",
      }, body, signal: AbortSignal.timeout(12_000) });
      intendedPost.current = null;
      setReview(null);
    });
  }

  return <section className="instagram-panel" aria-labelledby="instagram-heading">
    <div className="video-canvas-heading">
      <h3 id="instagram-heading">Instagram Reels</h3>
      {connection && !connection.reconnect && sharing?.configured && <span className="badge">Connected</span>}
    </div>
    {returnStatus && accountMessage[returnStatus] && <p role="status" className="context">{accountMessage[returnStatus]}</p>}
    {loadError && <>
      <p role="alert" className="notice">{loadError}</p>
      <button type="button" className="button" onClick={() => setReload(value => value + 1)}>Reload sharing status</button>
    </>}
    {error && <p role="alert" className="notice">{error}</p>}
    {sharing && (!sharing.configured || !connection || connection.reconnect) && <div className="share-destination">
      <p className="description" id="instagram-connect-description">{sharing.configured
        ? "Authorize an Instagram Creator or Business account for Reel publishing."
        : "Instagram connection setup is pending. You can download the MP4 and copy your caption to post manually."}</p>
      <button type="button" className="button primary" aria-describedby="instagram-connect-description"
        disabled={!sharing.configured || busy || !ready} onClick={() => void connect()}>
        {sharing.configured && connection ? `Reconnect @${connection.username}` : "Connect Instagram"}
      </button>
    </div>}
    {sharing?.configured && connection && !connection.reconnect && <div className="share-destination">
      <strong>@{connection.username}</strong>
      <p className="description">Publish the selected MP4 as a Reel with the caption above.</p>
      <div className="form-actions">
        <button type="button" className="button primary" disabled={!ready || busy || duplicate || Boolean(review)}
          onClick={() => setReview({ target: connection, caption })}>Review post</button>
        <button type="button" className="button" disabled={busy || !ready} onClick={() => void connect()}>Change connection</button>
        <button type="button" className="button" disabled={busy} onClick={() => {
          if (window.confirm(`Disconnect @${connection.username} from TeachScene AI?`)) void act("disconnect");
        }}>Disconnect</button>
      </div>
    </div>}
    {review && <section className="share-suggestion" aria-labelledby="reel-review-heading">
      <h4 id="reel-review-heading">Confirm Reel</h4>
      <dl className="instagram-review">
        <div><dt>Destination</dt><dd>@{review.target.username}</dd></div>
        <div><dt>Video</dt><dd>Selected verified MP4 shown in the preview</dd></div>
        <div><dt>Caption</dt><dd className="share-text">{review.caption || "No post caption"}</dd></div>
      </dl>
      <p className="description">This Reel will be submitted now with an AI-generated content disclosure.</p>
      {(review.target.id !== connection?.id || connection.reconnect || review.caption !== caption) && <p className="notice" role="status">The caption or destination changed. Cancel and review it again.</p>}
      <div className="form-actions">
        <button type="button" className="button primary" disabled={busy || !ready || review.target.id !== connection?.id || connection.reconnect || review.caption !== caption}
          onClick={() => void publish()}>Publish Reel</button>
        <button type="button" className="button" disabled={busy} onClick={() => setReview(null)}>Cancel</button>
      </div>
    </section>}
    {sharing && <section className="instagram-history" aria-labelledby="instagram-history-heading">
      <h4 id="instagram-history-heading">Sharing history</h4>
      {!posts.length && <p className="context">No posts for this export yet.</p>}
      <ul>{posts.map(post => <li key={post.id}>
        <div className="video-canvas-heading"><strong>@{post.destination}</strong><span className="badge">{instagramStatusText[post.status]}</span></div>
        <time className="context" dateTime={post.createdAt}>{postTime.format(new Date(post.createdAt))}</time>
        {post.message && <p className="description">{post.message}</p>}
        {post.caption && <details><summary>View submitted caption</summary><p className="share-text">{post.caption}</p></details>}
        {post.permalink && <a className="button" href={post.permalink} target="_blank" rel="noreferrer">View Reel</a>}
        {post.status === "checking" && sharing?.configured && <button type="button" className="button" disabled={busy}
          onClick={() => void act("check", async () => {
            await readApi<object>(url + "/check", { method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ postId: post.id }), signal: AbortSignal.timeout(8000) });
          })}>Refresh status</button>}
      </li>)}</ul>
    </section>}
  </section>;
}
