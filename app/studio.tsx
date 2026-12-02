import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { IdeaEditor } from "./idea-editor.js";
import { errorMessage, readApi } from "./studio-api.js";
import type { Project, ProjectPage, ProjectSummary } from "./project-types.js";

const api = "/api/v1/projects";
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const projectHref = (id: string) => `/projects/${encodeURIComponent(id)}`;

function videoStatus(item: ProjectSummary) {
  if (item.recentJobStatus === "queued") return "Render queued";
  if (item.recentJobStatus === "running") return "Rendering";
  if (item.latestReadyVideoVersionId) return "Video ready";
  if (item.recentJobStatus === "failed") return "Render failed";
  return "Draft";
}

function ProjectList() {
  const [items, setItems] = useState<ProjectSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [creating, setCreating] = useState(false);
  const [listError, setListError] = useState("");
  const [actionError, setActionError] = useState("");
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
      });
      window.location.assign(projectHref(project.id));
    } catch (error) {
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

  return (
    <main className="workspace">
      <div className="dashboard-heading">
        <div>
          <p className="context">Local workspace</p>
          <h1>My videos</h1>
        </div>
        <button className="button primary" disabled={creating} onClick={() => void createProject()}>
          {creating ? "Creating…" : "New video"}
        </button>
      </div>
      {actionError && <p className="notice" role="alert">{actionError}</p>}
      {loading ? <p className="description" role="status">Loading projects…</p> :
        listError ? (
          <div className="panel">
            <p role="alert">{listError}</p>
            <button className="button" onClick={() => setReload(value => value + 1)}>Reload projects</button>
          </div>
        ) : items.length === 0 ? (
          <section className="panel empty-state">
            <h2>No videos yet</h2>
            <p className="description">Create a project to get started.</p>
          </section>
        ) : (
          <>
            <ul className="project-list" aria-label="Saved videos">
              {items.map(item => (
                <li key={item.id}>
                  <a className="project-row" href={projectHref(item.id)}>
                    <div>
                      <strong>{item.title}</strong>
                      <time dateTime={item.updatedAt}>Updated {dateFormat.format(new Date(item.updatedAt))}</time>
                    </div>
                    <span className="badge">{videoStatus(item)}</span>
                  </a>
                </li>
              ))}
            </ul>
            {cursor && <button className="button load-more" disabled={loadingMore} onClick={() => void loadMore()}>
              {loadingMore ? "Loading…" : "Load more"}
            </button>}
          </>
        )}
    </main>
  );
}

function ProjectView({ id }: { id: string }) {
  const [project, setProject] = useState<Project | null>(null);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    void readApi<Project>(`${api}/${encodeURIComponent(id)}`, { signal: controller.signal })
      .then(value => {
        if (!controller.signal.aborted) {
          document.title = `${value.title} | TeachScene AI`;
          setProject(value);
        }
      })
      .catch(error => {
        if (!controller.signal.aborted) setError(errorMessage(error));
      });
    return () => controller.abort();
  }, [id, reload]);

  return (
    <main className="workspace">
      <a className="back-link" href="/studio">← My videos</a>
      {error ? (
        <div className="panel">
          <h1>Couldn’t open project</h1>
          <p role="alert">{error}</p>
          <button className="button" onClick={() => setReload(value => value + 1)}>Try again</button>
        </div>
      ) : project ? (
        <IdeaEditor key={project.id} projectUrl={`${api}/${encodeURIComponent(id)}`} initialProject={project} />
      ) : <p className="description" role="status">Opening project…</p>}
    </main>
  );
}

function Studio() {
  const id = window.location.pathname.split("/")[2];
  const [connection, setConnection] = useState<"checking" | "ready" | "unavailable">("checking");

  useEffect(() => {
    const controller = new AbortController();
    void readApi<{ status: string }>("/api/v1/health", { signal: controller.signal })
      .then(health => {
        if (!controller.signal.aborted) setConnection(health.status === "ok" ? "ready" : "unavailable");
      })
      .catch(() => {
        if (!controller.signal.aborted) setConnection("unavailable");
      });
    return () => controller.abort();
  }, []);

  const label = { checking: "Checking server", ready: "Server ready", unavailable: "Server unavailable" };
  return (
    <>
      <header className="header">
        <a className="wordmark" href="/"><img src="/assets/teachscene-icon.svg" width="36" height="36" alt="" />TeachScene AI</a>
        <div className="studio-account">
          <span className="connection" data-state={connection} role="status">
            <span className="status-dot" aria-hidden="true" />{label[connection]}
          </span>
          <form method="post" action="/sign-out">
            <button className="button" type="submit">Sign out</button>
          </form>
        </div>
      </header>
      {id ? <ProjectView id={id} /> : <ProjectList />}
    </>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("The studio mount element is missing.");
createRoot(root).render(<Studio />);
