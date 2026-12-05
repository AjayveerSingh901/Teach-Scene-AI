import { useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { IdeaEditor } from "./idea-editor.js";
import { errorMessage, readApi } from "./studio-api.js";
import type { Project } from "./project-types.js";
import { MyVideos } from "./my-videos.js";
import { StudioSettings, Templates } from "./library-templates.js";
import { LibraryIcon } from "./library-icons.js";

const api = "/api/v1/projects";

function ProjectView({ id, header }: { id: string; header: ReactNode }) {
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

  const stageShell = (content: ReactNode) => <>{header}
    <main className="workspace">
      <a className="back-link" href="/studio">← My videos</a>
      {content}
    </main>
  </>;
  if (project && !error) return <IdeaEditor key={project.id} projectUrl={`${api}/${encodeURIComponent(id)}`}
    initialProject={project} />;
  return stageShell(error ? <div className="panel">
    <h1>Couldn’t open project</h1>
    <p role="alert">{error}</p>
    <button className="button" onClick={() => setReload(value => value + 1)}>Try again</button>
  </div> : <p className="description" role="status">Opening project…</p>);
}

function Studio() {
  const path = window.location.pathname;
  const id = path.startsWith("/projects/") ? path.split("/")[2] : undefined;
  const [libraryMenu, setLibraryMenu] = useState(false);
  const tabs = [["/studio", "My Videos"], ["/studio/templates", "Templates"], ["/studio/settings", "Settings"]] as const;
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

  useEffect(() => {
    if (id) return;
    const title = tabs.find(([href]) => href === path)?.[1];
    if (title) document.title = `${title} | TeachScene AI`;
    document.body.classList.add("studio-library");
    return () => document.body.classList.remove("studio-library");
  }, [id, path]);

  const label = { checking: "Checking server", ready: "Server ready", unavailable: "Server unavailable" };
  if (id) return <ProjectView id={id} header={<header className="header">
    <a className="wordmark" href="/"><img src="/assets/teachscene-icon.svg" width="36" height="36" alt="" />TeachScene AI</a>
    <div className="studio-account">
      <span className="connection" data-state={connection} role="status">
        <span className="status-dot" aria-hidden="true" />{label[connection]}
      </span>
      <form method="post" action="/sign-out"><button className="button" type="submit">Sign out</button></form>
    </div>
  </header>} />;
  return (
    <>
      <header className="library-header">
        <div className="library-header-inner">
          <a className="wordmark" href="/"><img src="/assets/teachscene-icon.svg" width="28" height="28" alt="" />TeachScene AI</a>
          <nav id="studio-library-navigation" aria-label="Studio navigation" className={libraryMenu ? "library-nav is-open" : "library-nav"}>
            {tabs.map(([href, title]) => <a key={href} href={href} aria-current={href === path ? "page" : undefined}>{title}</a>)}
          </nav>
          <div className="library-account">
            {connection === "unavailable" && <span className="connection" role="status">Server unavailable</span>}
            <button type="button" className="library-nav-toggle" aria-controls="studio-library-navigation"
              aria-expanded={libraryMenu} aria-label="Studio navigation" onClick={() => setLibraryMenu(open => !open)}><LibraryIcon name="menu" /></button>
            <form method="post" action="/sign-out">
              <button className="library-signout" type="submit"><LibraryIcon name="signOut" />Sign out</button>
            </form>
          </div>
        </div>
      </header>
      {path === "/studio/templates" ? <Templates /> : path === "/studio/settings" ? <StudioSettings /> : <MyVideos />}
    </>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("The studio mount element is missing.");
createRoot(root).render(<Studio />);
