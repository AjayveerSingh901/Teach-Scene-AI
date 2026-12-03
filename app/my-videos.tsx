import { useEffect, useRef, useState } from "react";
import type { Project, ProjectPage, ProjectSummary } from "./project-types.js";
import { ApiError, errorMessage, readApi } from "./studio-api.js";

const api = "/api/v1/projects";
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const projectHref = (id: string) => `/projects/${encodeURIComponent(id)}`;

const stages = {
  draft: { status: "Draft", action: "Continue idea", summary: "Keep planning your explainer." },
  storyboard: { status: "Storyboard ready", action: "Review storyboard", summary: "Review the narration and planned motion." },
  queued: { status: "Render queued", action: "View progress", summary: "Your approved storyboard is waiting to render." },
  rendering: { status: "Rendering", action: "View progress", summary: "Check how your video is coming along." },
  ready: { status: "Video ready", action: "Preview video", summary: "Play or download the verified MP4." },
  attention: { status: "Needs attention", action: "View render", summary: "Open the project to see what stopped the render." },
} as const;

function projectStage(item: ProjectSummary): keyof typeof stages {
  if (item.recentJobStatus === "failed") return "attention";
  if (item.recentJobStatus === "running") return "rendering";
  if (item.recentJobStatus === "queued") return "queued";
  if (item.latestReadyVideoVersionId) return "ready";
  return item.hasCurrentStoryboard ? "storyboard" : "draft";
}

function ProjectIcon({ stage }: { stage: keyof typeof stages }) {
  const drawing = {
    draft: <><path d="M7 3h7l5 5v13H5V3zM14 3v6h5"/><path d="M8 13h8m-8 4h6"/></>,
    storyboard: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 12h18m-11-7v7m5 0v7"/></>,
    queued: <><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/></>,
    rendering: <><path d="M3 12h4l3-6 4 12 3-6h4"/></>,
    ready: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/></>,
    attention: <><path d="m12 3 9 17H3zM12 9v4"/><circle cx="12" cy="16.5" r=".5"/></>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{drawing[stage]}</svg>;
}

function RecentProject({ project }: { project: ProjectSummary }) {
  const stage = projectStage(project);
  return (
    <aside className="dashboard-spotlight" aria-labelledby="recent-project">
      <h2 id="recent-project">Pick up where you left off</h2>
      <div className="spotlight-graphic" data-stage={stage}><ProjectIcon stage={stage} /></div>
      <h3>{project.title}</h3>
      <p>{stages[stage].summary}</p>
      {stage === "attention" && project.latestReadyVideoVersionId && <p>Your last verified video is still available.</p>}
      <a className="button primary dashboard-action" href={projectHref(project.id)}>{stages[stage].action}</a>
    </aside>
  );
}

export function MyVideos() {
  const [items, setItems] = useState<ProjectSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [creating, setCreating] = useState(false);
  const [listError, setListError] = useState("");
  const [actionError, setActionError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [feedback, setFeedback] = useState("");
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const deletingNow = useRef(false);
  const createKey = useRef<string>(null);
  const creatingNow = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setListError("");
    void readApi<ProjectPage>(api, { signal: controller.signal }).then(page => {
      if (controller.signal.aborted) return;
      setItems(page.items);
      setCursor(page.nextCursor);
    }).catch(error => {
      if (!controller.signal.aborted) setListError(errorMessage(error));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [reload]);

  async function removeProject() {
    if (!deleteTarget || deletingNow.current) return;
    deletingNow.current = true;
    setDeleting(true);
    setDeleteError("");
    try {
      await readApi<void>(`${api}/${encodeURIComponent(deleteTarget.id)}`, {
        method: "DELETE", signal: AbortSignal.timeout(8000),
      });
      setItems(current => current.filter(item => item.id !== deleteTarget.id));
      if (items.length === 1 && cursor) setReload(index => index + 1);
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

  async function createProject() {
    if (creatingNow.current) return;
    creatingNow.current = true;
    setCreating(true);
    setActionError("");
    try {
      createKey.current ??= crypto.randomUUID();
      const project = await readApi<Project>(api, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": createKey.current },
        body: "{}",
        signal: AbortSignal.timeout(8000),
      });
      window.location.assign(projectHref(project.id));
    } catch (error) {
      if (error instanceof ApiError && error.code === "PROJECT_DELETED") createKey.current = null;
      setActionError(errorMessage(error));
      setCreating(false);
      creatingNow.current = false;
    }
  }

  async function loadMore() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setActionError("");
    try {
      const page = await readApi<ProjectPage>(`${api}?cursor=${encodeURIComponent(cursor)}`);
      setItems(items => {
        const ids = new Set(items.map(item => item.id));
        return [...items, ...page.items.filter(item => !ids.has(item.id))];
      });
      setCursor(page.nextCursor);
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setLoadingMore(false);
    }
  }

  const createButton = (
    <button type="button" className="button primary dashboard-create" disabled={creating} onClick={() => void createProject()}>
      <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M8 2v12M2 8h12" />
      </svg>
      {creating ? "Creating…" : "Create an explainer"}
    </button>
  );
  const empty = !loading && !listError && items.length === 0;

  return (
    <main className="workspace video-dashboard">
      <div className="dashboard-heading">
        <div>
          <h1 ref={title} tabIndex={-1}>My Videos</h1>
          <p className="description">Start an explainer or pick up a project in progress.</p>
        </div>
        {!empty && createButton}
      </div>
      {feedback && <p role="status">{feedback}</p>}
      {actionError && <p className="notice" role="alert">{actionError}</p>}
      {loading && <p className="description" role="status">Loading projects…</p>}
      {listError && <div className="panel">
        <p role="alert">{listError}</p>
        <button type="button" className="button" onClick={() => setReload(value => value + 1)}>Reload projects</button>
      </div>}
      {empty && <section className="dashboard-empty" aria-labelledby="empty-title">
        <div className="spotlight-graphic"><ProjectIcon stage="draft" /></div>
        <h2 id="empty-title">Make your first explainer</h2>
        <p>Start with a topic, notes, or a draft script.</p>
        {createButton}
      </section>}
      {!loading && !listError && items.length > 0 && <div className="dashboard-grid">
        <section aria-labelledby="saved-projects">
          <h2 id="saved-projects" className="dashboard-list-heading">Saved projects</h2>
          <ul className="dashboard-projects">
            {items.map(item => {
              const stage = projectStage(item);
              return (
                <li key={item.id} className="dashboard-project" data-stage={stage}>
                  <a className="dashboard-project-link" href={projectHref(item.id)}
                    aria-label={`${stages[stage].action}: ${item.title}, ${stages[stage].status}`}>
                    <div className="dashboard-project-icon"><ProjectIcon stage={stage} /></div>
                    <div className="dashboard-project-body">
                      <div className="dashboard-project-meta">
                        <span className="dashboard-status">{stages[stage].status}</span>
                        <time dateTime={item.updatedAt}>Updated {dateFormat.format(new Date(item.updatedAt))}</time>
                      </div>
                      <h3>{item.title}</h3>
                      {stage === "attention" && item.latestReadyVideoVersionId && <p>Previous video available</p>}
                    </div>
                    <span className="dashboard-project-action">{stages[stage].action}</span>
                  </a>
                  <button type="button" className="button dashboard-delete" aria-label={`Delete project: ${item.title}`}
                    onClick={() => {
                      setDeleteError("");
                      setFeedback("");
                      setDeleteTarget(item);
                      deleteDialog.current?.showModal();
                    }}>Delete</button>
                </li>
              );
            })}
          </ul>
          {cursor && <button type="button" className="button load-more" disabled={loadingMore} onClick={() => void loadMore()}>
            {loadingMore ? "Loading…" : "Load more"}
          </button>}
        </section>
        <RecentProject project={items[0]} />
      </div>}
      <dialog ref={deleteDialog} className="delete-dialog" aria-labelledby="delete-title" aria-describedby="delete-description"
        onClose={() => { if (!deleteDialog.current?.open) setDeleteTarget(null); }} onCancel={event => { if (deletingNow.current) event.preventDefault(); }}>
        <h2 id="delete-title">Delete this project?</h2>
        <p id="delete-description">
          Remove <strong>{deleteTarget?.title}</strong> and its video versions from My Videos. Its files stay on this computer.
        </p>
        {deleteError && <p className="notice" role="alert">{deleteError}</p>}
        <div className="form-actions">
          <button type="button" className="button" autoFocus disabled={deleting} onClick={() => deleteDialog.current?.close()}>Cancel</button>
          <button type="button" className="button danger" disabled={deleting} onClick={() => void removeProject()}>
            {deleting ? "Deleting…" : "Delete project"}
          </button>
        </div>
      </dialog>
    </main>
  );
}
