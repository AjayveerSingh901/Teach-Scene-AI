import { useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { IdeaEditor } from "./idea-editor.js";
import { errorMessage, readApi } from "./studio-api.js";
import type { Project } from "./project-types.js";
import { MyVideos } from "./my-videos.js";
import { StudioSettings, Templates } from "./library-templates.js";
import { StudioHeader, studioPages } from "./studio-header.js";

const api = "/api/v1/projects";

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

  const stageShell = (content: ReactNode) => <><StudioHeader />
    <main className="workspace">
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
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (id) return;
    const controller = new AbortController();
    void readApi<{ status: string }>("/api/v1/health", { signal: controller.signal })
      .then(health => {
        if (!controller.signal.aborted) setUnavailable(health.status !== "ok");
      })
      .catch(() => {
        if (!controller.signal.aborted) setUnavailable(true);
      });
    return () => controller.abort();
  }, [id]);

  useEffect(() => {
    if (id) return;
    const title = studioPages.find(([href]) => href === path)?.[1];
    if (title) document.title = `${title} | TeachScene AI`;
    document.body.classList.add("studio-library");
    return () => document.body.classList.remove("studio-library");
  }, [id, path]);

  if (id) return <ProjectView id={id} />;
  return (
    <>
      <StudioHeader activePage={path} unavailable={unavailable} />
      {path === "/studio/templates" ? <Templates /> : path === "/studio/settings" ? <StudioSettings /> : <MyVideos />}
    </>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("The studio mount element is missing.");
createRoot(root).render(<Studio />);
