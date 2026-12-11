import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LibraryIcon } from "./library-icons.js";
import type { VideoVersion } from "./render-types.js";
import { POST_CAPTION_LIMIT, type PostCaptionSuggestion, type PostDraft } from "./post-draft-types.js";
import { InstagramPanel } from "./instagram-panel.js";
import { ApiError, errorMessage, readApi } from "./studio-api.js";

function clearCaptionRecovery(key: string) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // The browser may block session storage.
  }
}

export function PostComposer({ version, onClose, backTarget, instagramReturn }: {
  version: VideoVersion; onClose: () => void; backTarget: HTMLElement | null; instagramReturn?: string | null;
}) {
  const url = `/api/v1/videos/${encodeURIComponent(version.id)}`;
  const draftUrl = url + "/post-draft";
  const [saved, setSaved] = useState<PostDraft | null>(null);
  const [caption, setCaption] = useState("");
  const [suggestion, setSuggestion] = useState("");
  const [conflict, setConflict] = useState<PostDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [error, setError] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [reload, setReload] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const leaving = useRef(false);
  const instagramCaptionKey = `teachscene:instagram-caption:${version.id}`;
  const lifetime = useRef<AbortController | null>(null);
  const suggestionKey = useRef<string | null>(null);
  const dirty = saved !== null && caption !== saved.caption;
  const length = [...caption].length;
  const invalid = length > POST_CAPTION_LIMIT;

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    heading.current?.focus({ preventScroll: true });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    void readApi<PostDraft>(draftUrl, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]) })
      .then(draft => {
        if (controller.signal.aborted) return;
        setSaved(draft);
        setCaption(draft.caption);
        try {
          const pending = JSON.parse(sessionStorage.getItem(instagramCaptionKey) ?? "null");
          if (pending && typeof pending.caption === "string") {
            if (pending.caption === draft.caption) {
              clearCaptionRecovery(instagramCaptionKey);
            } else {
              setCaption(pending.caption);
              if (pending.revision !== draft.revision) setConflict(draft);
            }
          }
        } catch {
          // The saved draft remains available if session storage is unavailable.
        }
      })
      .catch(cause => { if (!controller.signal.aborted) setError(errorMessage(cause)); });
    return () => controller.abort();
  }, [draftUrl, reload, instagramCaptionKey]);

  useEffect(() => {
    if (!dirty || !saved) return;
    const warn = (event: BeforeUnloadEvent) => { if (!leaving.current) event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, saved]);

  async function save() {
    const signal = lifetime.current?.signal;
    if (!saved || !dirty || saving || invalid || conflict || !signal) return;
    setSaving(true);
    setError("");
    try {
      const updated = await readApi<PostDraft>(draftUrl, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseRevision: saved.revision, caption }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      });
      setSaved(updated);
      clearCaptionRecovery(instagramCaptionKey);
    } catch (cause) {
      if (signal.aborted) return;
      setError(errorMessage(cause));
      if (cause instanceof ApiError && cause.code === "POST_DRAFT_CONFLICT") {
        try {
          const latest = await readApi<PostDraft>(draftUrl, { signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]) });
          setConflict(latest);
        } catch (refreshError) {
          if (!signal.aborted) setError("The caption changed in another tab. " + errorMessage(refreshError));
        }
      }
    } finally {
      if (!signal.aborted) setSaving(false);
    }
  }

  async function draftWithAi() {
    const signal = lifetime.current?.signal;
    if (!saved || drafting || !signal) return;
    setDrafting(true);
    setError("");
    const storageKey = `teachscene:post-caption-suggestion:${version.id}`;
    let key = suggestionKey.current;
    try {
      key ??= sessionStorage.getItem(storageKey);
      sessionStorage.setItem(storageKey, key ??= crypto.randomUUID());
    } catch {
      key ??= crypto.randomUUID();
    }
    suggestionKey.current = key;
    try {
      const result = await readApi<PostCaptionSuggestion>(url + "/post-caption-suggestion", {
        method: "POST", headers: { "Idempotency-Key": key },
        signal: AbortSignal.any([signal, AbortSignal.timeout(65000)]),
      });
      if (!signal.aborted && result.videoVersionId === version.id) {
        setSuggestion(result.suggestedCaption);
        suggestionKey.current = null;
        try {
          sessionStorage.removeItem(storageKey);
        } catch {
          // The in-memory key covers retries while browser storage is unavailable.
        }
      }
    } catch (cause) {
      if (!signal.aborted) setError(errorMessage(cause));
    } finally {
      if (!signal.aborted) setDrafting(false);
    }
  }

  function writeCaption(text: string) {
    setCaption(text);
    setCopyStatus("");
  }

  async function copyCaption() {
    try {
      await navigator.clipboard.writeText(caption);
      setCopyStatus("Caption copied.");
    } catch {
      textarea.current?.focus();
      textarea.current?.select();
      setCopyStatus("Caption selected. Copy it using your browser controls.");
    }
  }

  function resolveConflict(keepEdits: boolean) {
    if (!conflict) return;
    setSaved(conflict);
    if (!keepEdits) {
      writeCaption(conflict.caption);
      clearCaptionRecovery(instagramCaptionKey);
    }
    setConflict(null);
    setError("");
  }

  const backButton = <button type="button" className="button share-back" disabled={saving} onClick={() => {
    if (dirty && !window.confirm("Discard your unsaved post caption edits?")) return;
    if (saved) clearCaptionRecovery(instagramCaptionKey);
    leaving.current = true;
    onClose();
  }}><LibraryIcon name="back" /><span>Back to Video</span></button>;

  return <section className="panel share-composer" aria-labelledby="post-composer-heading">
    {backTarget ? createPortal(backButton, backTarget) : backButton}
    <h1 id="post-composer-heading" ref={heading} tabIndex={-1}>Draft your post</h1>
    <p className="description">Write a caption for the selected export, then copy it or review your Reel.</p>
    {error && <p className="notice" role="alert">{error}</p>}
    {!saved && (error ? <button type="button" className="button" onClick={() => setReload(value => value + 1)}>Reload draft</button>
      : <p role="status">Loading post draft…</p>)}
    {saved && <>
      <form onSubmit={event => { event.preventDefault(); void save(); }}>
        <label className="post-caption-field">
          <span>Post caption</span>
          <textarea rows={6} ref={textarea} value={caption} onChange={event => writeCaption(event.target.value)}
            aria-describedby="post-caption-length" aria-invalid={invalid} placeholder="Write a caption for your post." />
        </label>
        <p className={invalid ? "notice" : "context"} id="post-caption-length">{length} / {POST_CAPTION_LIMIT} characters</p>
        {conflict && <div className="share-suggestion">
          <p><strong>Caption saved in another tab</strong></p>
          <p className="share-text">{conflict.caption || "Empty caption"}</p>
          <div className="form-actions">
            <button type="button" className="button" onClick={() => resolveConflict(false)}>Use saved caption</button>
            <button type="button" className="button" onClick={() => resolveConflict(true)}>Keep my edits</button>
          </div>
        </div>}
        <div className="form-actions share-caption-actions">
          <button type="button" className="button" disabled={drafting} onClick={() => void draftWithAi()}>
            <LibraryIcon name="spark" />{drafting ? "Drafting…" : suggestion ? "Regenerate suggestion" : "Draft with AI"}
          </button>
          <button type="submit" className="button primary" disabled={!dirty || invalid || saving || Boolean(conflict)}>
            {saving ? "Saving…" : "Save draft"}
          </button>
          <button type="button" className="button" disabled={!caption.trim() || invalid} onClick={() => void copyCaption()}>
            <LibraryIcon name="copy" />Copy caption
          </button>
        </div>
        <p className="context" role="status">{[saving ? "Saving draft" : dirty ? "Unsaved changes" : saved.revision ? "Draft saved" : "",
          copyStatus].filter(Boolean).join(" · ")}</p>
      </form>
      {suggestion && <div className="share-suggestion" aria-live="polite">
        <h3>AI suggestion</h3>
        <p className="share-text">{suggestion}</p>
        <button type="button" className="button" onClick={() => writeCaption(suggestion)}>Apply draft</button>
      </div>}
    </>}
    <InstagramPanel videoUrl={url} caption={caption} ready={Boolean(saved) && !invalid && !saving && !conflict}
      returnStatus={instagramReturn ?? null} beforeConnect={() => {
        if (dirty && saved) {
          try {
            sessionStorage.setItem(instagramCaptionKey, JSON.stringify({ revision: saved.revision, caption }));
          } catch {
            const issue = new Error("Save your post draft before connecting Instagram.");
            issue.name = "CaptionRestoreError";
            throw issue;
          }
        } else if (saved) {
          clearCaptionRecovery(instagramCaptionKey);
        }
        leaving.current = true;
      }} />
  </section>;
}
