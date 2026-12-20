import { useEffect, useRef, useState } from "react";
import type { ProjectListingItem, ProjectPage, ProjectStage } from "./project-types.js";
import { errorMessage, readApi } from "./studio-api.js";
import { projectHref, projectsApi, useCreateExplainer } from "./create-explainer.js";
import { videoScreenHref } from "./video-links.js";
import { LibraryIcon } from "./library-icons.js";

const pageSize = 20;
const dates = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const shortDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

const stages = {
  draft: { status: "Idea draft", action: "Continue editing", icon: "edit" },
  storyboard: { status: "Storyboard ready", action: "Review storyboard", icon: "storyboard" },
  queued: { status: "Render queued", action: "View progress", icon: "progress" },
  rendering: { status: "Rendering", action: "View progress", icon: "progress" },
  ready: { status: "Video ready", action: "Preview video", icon: "play" },
  attention: { status: "Render needs attention", action: "Open recovery", icon: "recovery" },
} as const;

const renderStages = {
  queued: "Waiting to render", narrating: "Generating narration", timing: "Syncing scenes",
  rendering: "Encoding frames", verifying: "Checking export", ready: "Ready",
} as const;

function updatedLabel(value: string) {
  const date = new Date(value);
  const now = new Date();
  const elapsed = now.getTime() - date.getTime();
  if (elapsed >= 0 && elapsed < 3600000) return "just now";
  if (elapsed >= 0 && elapsed < 86400000) return `${Math.floor(elapsed / 3600000)}h ago`;
  return date.getFullYear() === now.getFullYear() ? shortDate.format(date) : dates.format(date);
}

function duration(ms: number) {
  const seconds = Math.round(ms / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function VideoStill({ videoId }: { videoId: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [hasFrame, setHasFrame] = useState(false);
  useEffect(() => {
    if (!root.current) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: "160px" });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  return <div className="library-still" ref={root} aria-hidden="true">
    <LibraryIcon name="movie" />
    {visible && <video src={`/api/v1/videos/${encodeURIComponent(videoId)}/stream#t=0.1`} muted playsInline preload="metadata"
      className={hasFrame ? "has-frame" : ""} onLoadedData={() => setHasFrame(true)} onError={() => setHasFrame(false)} />}
  </div>;
}

function ProjectCard({ item, onDelete }: { item: ProjectListingItem; onDelete: () => void }) {
  const { stage } = item;
  const appearance = stages[stage];
  const hasRenderTask = stage === "attention" || stage === "queued" || stage === "rendering";
  const videoAction = hasRenderTask ? "Open previous video" : "Edit video";
  return <li className="library-card" data-stage={stage}>
    <div className="library-card-visual">
      {stage === "ready" && item.latestReadyVideoVersionId && <VideoStill key={item.latestReadyVideoVersionId} videoId={item.latestReadyVideoVersionId} />}
      <span className="library-stage"><i />{appearance.status}</span>
      {stage === "ready" && item.durationMs !== null && <span className="library-video-specs">{duration(item.durationMs)} · Vertical MP4</span>}
      {(stage === "rendering" || stage === "queued") && <div className="library-render-progress">
        <LibraryIcon name="movie" />
        <progress aria-label="Video render progress" max="100" value={item.progressPercent ?? undefined} />
        <span>{item.progressPercent === null ? "" : `${item.progressPercent}% · `}{renderStages[item.renderStage ?? "queued"]}</span>
      </div>}
      {stage === "storyboard" && <div className="library-frames" aria-hidden="true"><i /><i /><i /></div>}
      {stage === "attention" && <div className="library-render-failure">
        <LibraryIcon name="attention" />
        <span>{item.renderFailure ?? "Review the render to see what needs attention."}</span>
      </div>}
      {stage === "draft" && <div className="library-draft-lines" aria-hidden="true"><i /><i /><i /></div>}
    </div>
    <div className="library-card-body">
      <div className="library-card-title">
        <h2>{item.title}</h2>
        <details className="library-overflow" onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
        }} onKeyDown={event => {
          if (event.key !== "Escape" || !event.currentTarget.open) return;
          event.preventDefault();
          event.currentTarget.open = false;
          event.currentTarget.querySelector("summary")?.focus();
        }}>
          <summary aria-label={`Project options for ${item.title}`}><LibraryIcon name="more" /></summary>
          <div className="library-menu">
            <button type="button" aria-label={`Delete project: ${item.title}`} onClick={onDelete}>
              <LibraryIcon name="delete" />Delete
            </button>
          </div>
        </details>
      </div>
      <time className="library-project-date" dateTime={item.updatedAt} title={dates.format(new Date(item.updatedAt))}>Updated {updatedLabel(item.updatedAt)}</time>
      <div className="library-card-footer">
        {item.latestReadyVideoVersionId && <a className="button primary library-card-action"
          href={videoScreenHref(item.id, hasRenderTask ? "previous" : "video", item.latestReadyVideoVersionId)}
          aria-label={videoAction + ": " + item.title}><LibraryIcon name={hasRenderTask ? "play" : "edit"} />{videoAction}</a>}
        <a className={`button library-card-action${stage === "ready" && !item.latestReadyVideoVersionId ? " primary" : ""}`} href={projectHref(item.id)}
          aria-label={`${appearance.action}: ${item.title}`}><LibraryIcon name={appearance.icon} />{appearance.action}</a>
      </div>
    </div>
  </li>;
}

export function MyVideos() {
  const [page, setPage] = useState<ProjectPage>({ items: [], nextCursor: null, total: 0 });
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [status, setStatus] = useState<ProjectStage | "">("");
  const [sort, setSort] = useState<"updated" | "title">("updated");
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [listError, setListError] = useState("");
  const [moreError, setMoreError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ProjectListingItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [feedback, setFeedback] = useState("");
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const deletingNow = useRef(false);
  const request = useRef<AbortController | null>(null);
  const creator = useCreateExplainer();
  const filter = new URLSearchParams({ search: appliedSearch, status, sort, limit: String(pageSize) }).toString();
  const filtered = Boolean(search.trim() || status);

  useEffect(() => {
    const timer = window.setTimeout(() => setAppliedSearch(search.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setLoadingMore(false);
    setListError("");
    setMoreError("");
    void readApi<ProjectPage>(`${projectsApi}?${filter}`, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
    }).then(result => { if (!controller.signal.aborted) setPage(result); })
      .catch(error => { if (!controller.signal.aborted) setListError(errorMessage(error)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [filter, reload]);

  // Refresh the loaded window in the current sort order. Following fresh
  // cursors also fills gaps when a render moves out of the selected filter.
  const activeRenders = page.items.some(item => item.stage === "queued" || item.stage === "rendering");
  const loaded = page.items.length;
  useEffect(() => {
    if (loading || loadingMore || listError) return;
    const controller = new AbortController();
    const { signal } = controller;
    let refreshing = false;
    async function refresh() {
      if (document.hidden || refreshing || signal.aborted) return;
      refreshing = true;
      try {
        const items = new Map<string, ProjectListingItem>();
        let cursor: string | null = null;
        let total = 0;
        const pages = Math.max(1, Math.ceil(loaded / pageSize));
        for (let i = 0; i < pages; i++) {
          const suffix: string = cursor ? "&cursor=" + encodeURIComponent(cursor) : "";
          const next: ProjectPage = await readApi<ProjectPage>(projectsApi + "?" + filter + suffix, {
            signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
          });
          if (signal.aborted) return;
          for (const item of next.items) items.set(item.id, item);
          total = next.total;
          cursor = next.nextCursor;
          if (!cursor) break;
        }
        setPage({ items: [...items.values()], nextCursor: cursor, total });
      } catch {
        // Keep the last successful list during transient failures.
      } finally {
        refreshing = false;
      }
    }
    const timer = activeRenders ? window.setInterval(refresh, 5000) : undefined;
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [filter, reload, loading, loadingMore, listError, activeRenders, loaded]);

  async function removeProject() {
    if (!deleteTarget || deletingNow.current) return;
    deletingNow.current = true;
    setDeleting(true);
    setDeleteError("");
    try {
      await readApi<void>(`${projectsApi}/${encodeURIComponent(deleteTarget.id)}`, {
        method: "DELETE", signal: AbortSignal.timeout(8000),
      });
      setReload(index => index + 1);
      setFeedback("Project deleted.");
      deleteDialog.current?.close();
      requestAnimationFrame(() => title.current?.focus());
    } catch (error) {
      setDeleteError(errorMessage(error));
    } finally {
      deletingNow.current = false;
      setDeleting(false);
    }
  }

  async function loadMore() {
    const signal = request.current?.signal;
    if (!page.nextCursor || loading || loadingMore || !signal || signal.aborted) return;
    setLoadingMore(true);
    setMoreError("");
    try {
      const next = await readApi<ProjectPage>(`${projectsApi}?${filter}&cursor=${encodeURIComponent(page.nextCursor)}`, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      });
      if (!signal.aborted) setPage(current => {
        const ids = new Set(current.items.map(item => item.id));
        return { items: [...current.items, ...next.items.filter(item => !ids.has(item.id))],
          nextCursor: next.nextCursor, total: next.items.length ? next.total : current.total };
      });
    } catch (error) {
      if (!signal.aborted) setMoreError(errorMessage(error));
    } finally {
      if (!signal.aborted) setLoadingMore(false);
    }
  }

  const createButton = <button type="button" className="button primary library-create" disabled={creator.creating}
    onClick={() => void creator.create("default")}><LibraryIcon name="plus" />{creator.creating ? "Creating…" : "Create an explainer"}</button>;
  const empty = !loading && !listError && !filtered && page.items.length === 0;

  return <main className={empty ? "library-page library-page-empty" : "library-page"}>
    <div className="library-heading">
      <div>
        <h1 ref={title} tabIndex={-1}>My Videos</h1>
        {!empty && !loading && !listError && <p className="library-count" role="status">{page.total} {page.total === 1 ? "project" : "projects"}</p>}
      </div>
      {!empty && createButton}
    </div>
    {feedback && <p role="status">{feedback}</p>}
    {creator.error && <p className="notice" role="alert">{creator.error}</p>}
    {!empty && <div className="library-toolbar" role="search" aria-label="Search and filter videos">
      <label className="library-search">
        <LibraryIcon name="search" />
        <input type="search" aria-label="Search video titles" placeholder="Search video titles…" maxLength={120} value={search}
          onChange={event => setSearch(event.target.value)} />
      </label>
      <label className="library-select">
        <select aria-label="Filter by status" value={status} onChange={event => setStatus(event.target.value as typeof status)}>
          <option value="">All statuses</option>
          <option value="ready">Video ready</option>
          <option value="rendering">Rendering</option>
          <option value="storyboard">Storyboard ready</option>
          <option value="attention">Needs attention</option>
          <option value="draft">Idea draft</option>
        </select>
        <LibraryIcon name="chevron" />
      </label>
      <label className="library-select">
        <select aria-label="Sort videos" value={sort} onChange={event => setSort(event.target.value as typeof sort)}>
          <option value="updated">Last updated</option>
          <option value="title">Title (A–Z)</option>
        </select>
        <LibraryIcon name="sort" />
      </label>
    </div>}
    {loading && <p role="status">Loading projects…</p>}
    {listError && <div className="panel">
      <p role="alert">{listError}</p>
      <button type="button" className="button" onClick={() => setReload(value => value + 1)}>Reload projects</button>
    </div>}
    {empty && <div className="library-welcome">
      <section className="library-welcome-card" aria-labelledby="empty-title">
        <div className="library-welcome-corners" aria-hidden="true"><i /><i /><i /><i /></div>
        <img className="library-welcome-art" src="/assets/studio-empty-illustration.jpg" width="1376" height="768"
          alt="Three explainer frames showing a circuit, a solar eclipse, and a DNA helix" />
        <h2 id="empty-title">No explainers yet</h2>
        <p>Turn any curriculum topic into a narrated, vertical explainer video in minutes.</p>
        {createButton}
      </section>
    </div>}
    {!loading && !listError && !empty && (page.items.length
      ? <ul className="library-grid" aria-label="Saved projects">{page.items.map(item => <ProjectCard key={item.id} item={item}
        onDelete={() => {
          setDeleteError("");
          setFeedback("");
          setDeleteTarget(item);
          deleteDialog.current?.showModal();
        }} />)}</ul>
      : <div className="library-empty">
        <div className="library-empty-icon"><LibraryIcon name="movie" /></div>
        <h2>No matching videos</h2><p>Try adjusting your search or status filter.</p>
      </div>)}
    {moreError && <p className="notice" role="alert">{moreError}</p>}
    {!loading && !listError && page.nextCursor && <button type="button" className="button load-more" disabled={loadingMore}
      onClick={() => void loadMore()}>{loadingMore ? "Loading…" : "Load more"}</button>}
    <dialog ref={deleteDialog} className="delete-dialog" aria-labelledby="delete-title" aria-describedby="delete-description"
      onClose={() => { if (!deleteDialog.current?.open) setDeleteTarget(null); }} onCancel={event => { if (deletingNow.current) event.preventDefault(); }}>
      <h2 id="delete-title">Delete project?</h2>
      <p id="delete-description">Remove <strong>{deleteTarget?.title}</strong> and its video versions from My Videos. The stored video files will be kept.</p>
      {deleteError && <p className="notice" role="alert">{deleteError}</p>}
      <div className="form-actions">
        <button type="button" className="button" autoFocus disabled={deleting} onClick={() => deleteDialog.current?.close()}>Cancel</button>
        <button type="button" className="button danger" disabled={deleting} onClick={() => void removeProject()}>{deleting ? "Deleting…" : "Delete"}</button>
      </div>
    </dialog>
  </main>;
}
