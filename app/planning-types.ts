export type PlanningIdea = { title: string; explanation: string };

export type PlanningMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  sourceDraftRevision: number;
  createdAt: string;
};
export type PlanningJob = {
  id: string;
  projectId: string;
  type: "planning";
  status: "queued" | "running" | "succeeded" | "failed";
  stage: "queued" | "generating" | "ready" | "failed";
  input: { sourceDraftRevision: number };
  result: { assistantMessage: PlanningMessage } | null;
  failure: { code: string; message: string; retryable: boolean } | null;
};
export type PlanningThread = { items: PlanningMessage[]; latestJob: PlanningJob | null };
