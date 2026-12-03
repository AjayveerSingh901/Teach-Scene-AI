import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { IdeaEditor } from "./idea-editor.js";
import { errorMessage, readApi } from "./studio-api.js";
import type { Project } from "./project-types.js";
import { MyVideos } from "./my-videos.js";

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
      {id ? <ProjectView id={id} /> : <MyVideos />}
    </>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("The studio mount element is missing.");
createRoot(root).render(<Studio />);
