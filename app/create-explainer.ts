import { useRef, useState } from "react";
import type { Project } from "./project-types.js";
import { ApiError, errorMessage, readApi } from "./studio-api.js";

export const projectsApi = "/api/v1/projects";
export const projectHref = (id: string) => `/projects/${encodeURIComponent(id)}`;

export function useCreateExplainer() {
  const request = useRef<{ key: string; body: string } | null>(null);
  const pending = useRef(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  async function create(source: string | null | "default") {
    if (pending.current) return;
    const body = JSON.stringify(source === "default" ? { useDefaultFormat: true } : { formatSourceStoryboardVersionId: source });
    if (request.current?.body !== body) request.current = { key: crypto.randomUUID(), body };
    pending.current = true;
    setCreating(true);
    setError("");
    try {
      const project = await readApi<Project>(projectsApi, {
        method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": request.current.key },
        body, signal: AbortSignal.timeout(8000),
      });
      window.location.assign(projectHref(project.id));
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "PROJECT_DELETED") request.current = null;
      setError(errorMessage(cause));
      setCreating(false);
      pending.current = false;
    }
  }

  return { create, creating, error };
}
