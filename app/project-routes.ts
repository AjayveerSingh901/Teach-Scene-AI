import { awaitingExport, browserExport, browserTransfer } from "./browser-transfer.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import { MAX_EXPLANATION_LENGTH, projectIdPattern, projectStages } from "./project-types.js";
import type { DraftWrite, ProjectInput } from "./project-types.js";
import { StoryboardError } from "./storyboard-generator.js";
import { isVoicePreset } from "./render-types.js";
import { narrationOptions, narrationPreview } from "./narration-voices.js";
import type { LibraryOptions, openProjects } from "./projects.js";
import type { openAtlasWorkspace } from "./atlas-workspace.js";
import type { StoryboardGeneration, StoryboardRevision } from "./storyboard-types.js";

const maxBodyBytes = 256 * 1024;

export class RequestError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: object) {
    super(message);
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalidInput(message: string): never {
  throw new RequestError(422, "INVALID_PROJECT_INPUT", message);
}

function normalizeDraft(value: unknown) {
  if (!isRecord(value) || Object.keys(value).some(key => !["title", "input", "notes", "explanation", "formatSourceStoryboardVersionId"].includes(key))) {
    return invalidInput("Provide a title, input or notes for the project.");
  }

  const title = value.title === undefined ? "Untitled video" : value.title;
  if (typeof title !== "string" || !title.trim() || [...title.trim()].length > 120) {
    return invalidInput("Enter a title with 1 to 120 characters.");
  }
  const formatId = value.formatSourceStoryboardVersionId;
  if (formatId !== undefined && formatId !== null && (typeof formatId !== "string" || !projectIdPattern.test(formatId))) {
    throw new RequestError(422, "INVALID_FORMAT_SOURCE", "Choose a format from one of your ready videos.");
  }

  const input = value.input === undefined ? { kind: "topic", text: "" } : value.input;
  if (!isRecord(input) || Object.keys(input).some(key => !["kind", "text"].includes(key))) {
    return invalidInput("Provide an input type and text.");
  }
  const { kind, text } = input;
  if (kind !== "topic" && kind !== "notes" && kind !== "script") {
    return invalidInput("Choose topic, notes or script for the input type.");
  }

  const notes = value.notes === undefined ? "" : value.notes;
  if (typeof text !== "string" || typeof notes !== "string") return invalidInput("Input and notes must be text.");
  if ([...text].length > 20000 || [...notes].length > 20000) {
    throw new RequestError(422, "INPUT_TOO_LONG", "Limit the input and notes to 20,000 characters each.");
  }
  const explanation = value.explanation;
  if (explanation !== undefined && (typeof explanation !== "string" || [...explanation].length > MAX_EXPLANATION_LENGTH)) {
    return invalidInput("Limit the explanation to 40,002 characters.");
  }
  return { title: title.trim(), input: { kind, text } satisfies ProjectInput, notes,
    ...(explanation === undefined ? {} : { explanation }),
    ...(formatId === undefined ? {} : { formatSourceStoryboardVersionId: formatId }) };
}

function normalizePatch(value: unknown): { revision: number; edits: Partial<DraftWrite> } {
  if (!isRecord(value)) return invalidInput("Provide the draft revision and at least one field to save.");
  const { baseDraftRevision, ...fields } = value;
  if (typeof baseDraftRevision !== "number" || !Number.isSafeInteger(baseDraftRevision) ||
      baseDraftRevision < 1 || Object.keys(fields).length === 0) {
    return invalidInput("Provide the draft revision and at least one field to save.");
  }
  const normalized = normalizeDraft(fields);
  const edits: Partial<DraftWrite> = {};
  if ("title" in fields) edits.title = normalized.title;
  if ("input" in fields) edits.input = normalized.input;
  if ("notes" in fields) edits.notes = normalized.notes;
  if (normalized.explanation !== undefined) edits.explanation = normalized.explanation;
  if ("formatSourceStoryboardVersionId" in fields) edits.formatSourceStoryboardVersionId = normalized.formatSourceStoryboardVersionId;
  return { revision: baseDraftRevision, edits };
}

export async function readJson(request: IncomingMessage): Promise<unknown> {
  if (request.headers["content-type"]?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
    request.resume();
    throw new RequestError(415, "JSON_CONTENT_TYPE_REQUIRED", "Send an application/json request.");
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBodyBytes) {
      request.resume();
      throw new RequestError(413, "REQUEST_TOO_LARGE", "The project data is too large.");
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new RequestError(400, "INVALID_JSON", "Send a valid JSON request.");
  }
}

function parseCursor(value: string | null, sort: LibraryOptions["sort"] = "updated"): LibraryOptions["cursor"] {
  if (value === null) return;
  try {
    if (!/^[\w-]{1,1200}$/.test(value)) throw new Error();
    const cursor: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (Array.isArray(cursor) && cursor.length === 2 && typeof cursor[1] === "string" && projectIdPattern.test(cursor[1])) {
      const key: unknown = cursor[0];
      if (sort === "title" ? typeof key === "string" && key.length <= 480 :
          typeof key === "number" && Number.isSafeInteger(key) && key >= 0) {
        return { value: key as string | number, id: cursor[1] };
      }
    }
  } catch {
    // Invalid cursors use the same error as malformed pagination parameters below.
  }
  throw new RequestError(400, "INVALID_CURSOR", "Use the cursor provided by the project list.");
}

export function projectApi(store: ReturnType<typeof openProjects> | Awaited<ReturnType<typeof openAtlasWorkspace>>) {
  function localStore() {
    if ("planning" in store) return store;
    throw new RequestError(503, "STUDIO_FEATURE_UNAVAILABLE", "This feature is unavailable in the Atlas preview.");
  }
  function enqueueStoryboard(projectId: string, accountId: string, input: StoryboardGeneration | StoryboardRevision, key: string) {
    return "planning" in store ? store.storyboards.enqueue(projectId, input, key, store.get)
      : store.storyboards.enqueue(projectId, accountId, input, key);
  }
  return async function handleProjects(request: IncomingMessage, response: ServerResponse, url: URL, accountId: string) {
    const root = "/api/v1/projects";
    const collection = url.pathname === root;
    const templateSettings = url.pathname === "/api/v1/template-settings";
    const formatCollection = url.pathname === "/api/v1/explainer-formats";
    const singleProject = /^\/api\/v1\/projects\/([^/]+)$/.exec(url.pathname);
    const deleteRequest = Boolean(singleProject && request.method === "DELETE");
    const draftMatch = /^\/api\/v1\/projects\/([^/]+)\/draft$/.exec(url.pathname);
    const planning = /^\/api\/v1\/projects\/([^/]+)\/planning-messages$/.exec(url.pathname);
    const storyboardPost = /^\/api\/v1\/projects\/([^/]+)\/(storyboard-jobs|storyboard-revisions|render-jobs|rerender-jobs)$/.exec(url.pathname);
    const renderAction = /^\/api\/v1\/jobs\/([^/]+)\/(retry|cancel)$/.exec(url.pathname);
    const storyboardResource = /^\/api\/v1\/(jobs|storyboards)\/([^/]+)$/.exec(url.pathname);
    const head = request.method === "HEAD";
    const read = request.method === "GET" || head;
    function write(status: number, payload: string) {
      response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
      response.end(head ? undefined : payload);
    }

    try {
      const transfer = /^\/api\/v1\/jobs\/([^/]+)\/export\/(\d+)\/(timeline\.json|scene_\d+\.wav|video\.mp4)$/.exec(url.pathname);
      if (browserExport && transfer) {
        const [, id, attempt, asset] = transfer;
        const job = projectIdPattern.test(id) ? await store.renders.get(id) : undefined;
        if (!job || !await store.owns(job.projectId, accountId)) {
          request.resume();
          throw new RequestError(404, "JOB_NOT_FOUND", "This render could not be found.");
        }
        return await browserTransfer(request, response, url, job, Number(attempt), asset, async () => {
          const current = await store.renders.get(id);
          return current?.status === "running" && current.attempt === job.attempt;
        });
      }
      const speech = /^\/api\/v1\/jobs\/([^/]+)\/speech\/(\d+)(?:\/(\d+))?$/.exec(url.pathname);
      if (speech && !("planning" in store)) {
        const [, id, attempt, index] = speech;
        const job = projectIdPattern.test(id) ? await store.renders.get(id) : undefined;
        if (!job || !await store.owns(job.projectId, accountId)) {
          request.resume();
          throw new RequestError(404, "JOB_NOT_FOUND", "This render could not be found.");
        }
        let upload;
        if (index !== undefined && request.method === "POST") {
          if (request.headers.origin !== url.origin || request.headers["content-type"] !== "application/octet-stream") {
            request.resume();
            throw new RequestError(403, "INVALID_UPLOAD", "Upload audio from this studio.");
          }
          const buffers: Buffer[] = [];
          let length = 0;
          for await (const part of request.iterator({destroyOnReturn: false})) {
            length += part.length;
            if (length > 2000000) {
              request.resume();
              throw new RequestError(413, "AUDIO_TOO_LARGE", "Audio segment too long.");
            }
            buffers.push(part);
          }
          if (length < 480 || length % 2) throw new RequestError(422, "INVALID_AUDIO", "Invalid PCM segment.");
          upload = {index: Number(index), pcm: Buffer.concat(buffers)};
        } else if (index !== undefined || request.method !== "GET") {
          request.resume();
          throw new RequestError(405, "INVALID_METHOD", "Invalid narration request.");
        }
        const result = await store.renders.speech(job, Number(attempt), upload);
        if (!result) throw new RequestError(409, "SPEECH_CONFLICT", "Refresh to check this render.");
        return write(200, JSON.stringify(result));
      }
      if (url.pathname === "/api/v1/narration-voices" && read) {
        return write(200, JSON.stringify(narrationOptions(process.platform === "win32")));
      }
      const voicePreview = /^\/api\/v1\/narration-voices\/([^/]+)\/preview$/.exec(url.pathname);
      if (voicePreview && request.method === "GET") {
        const preset = voicePreview[1];
        if (!isVoicePreset(preset) || preset === "windows") {
          throw new RequestError(404, "VOICE_PREVIEW_UNAVAILABLE", "This voice sample is unavailable.");
        }
        const pending = narrationPreview(preset);
        if (!pending) throw new RequestError(503, "VOICE_PREVIEW_UNAVAILABLE", "Choose an available voice and try again.");
        const audio = await pending.catch(() => {
          throw new RequestError(502, "VOICE_PREVIEW_FAILED", "Couldn’t play this voice sample. Check the narration provider’s access or quota and try again.");
        });
        response.writeHead(200, { "Content-Type": "audio/wav", "Content-Length": audio.length });
        return response.end(audio);
      }
      if (templateSettings) {
        if (read) return write(200, JSON.stringify("planning" in store ? store.templateSettings(accountId) : { defaultFormat: null }));
        if (request.method !== "PUT") {
          response.setHeader("Allow", "GET, HEAD, PUT");
          request.resume();
          throw new RequestError(405, "METHOD_NOT_ALLOWED", "Use GET or PUT for template settings.");
        }
        if (request.headers.origin !== url.origin) {
          request.resume();
          throw new RequestError(403, "LOCAL_ORIGIN_REQUIRED", "Change settings from this studio.");
        }
        const input = await readJson(request);
        if (!isRecord(input) || Object.keys(input).length !== 1 ||
            (input.sourceStoryboardVersionId !== null &&
             (typeof input.sourceStoryboardVersionId !== "string" || !projectIdPattern.test(input.sourceStoryboardVersionId)))) {
          throw new RequestError(422, "INVALID_FORMAT_SOURCE", "Choose a saved template or blank format.");
        }
        return write(200, JSON.stringify(localStore().saveTemplateSettings(accountId, input.sourceStoryboardVersionId)));
      }
      if (planning && read) {
        if (!projectIdPattern.test(planning[1]) || !await store.owns(planning[1], accountId)) {
          throw new RequestError(404, "PROJECT_NOT_FOUND", "This project could not be found.");
        }
        return write(200, JSON.stringify(localStore().planning.thread(planning[1])));
      }
      if ((collection && request.method === "POST") || (draftMatch && request.method === "PATCH") ||
          ((storyboardPost || renderAction || planning) && request.method === "POST") || deleteRequest) {
        if (request.headers.origin !== url.origin) {
          request.resume();
          throw new RequestError(403, "LOCAL_ORIGIN_REQUIRED", "Change projects from this studio.");
        }
        if (deleteRequest) {
          request.resume();
          const id = singleProject![1];
          const result = projectIdPattern.test(id) ? await store.deleteProject(id, accountId) : "not_found";
          if (result === "not_found") throw new RequestError(404, "PROJECT_NOT_FOUND", "This project could not be found.");
          if (result === "busy") throw new RequestError(409, "PROJECT_BUSY", "Wait for the current storyboard or render job to finish before deleting.");
          response.writeHead(204);
          return response.end();
        }
        if (draftMatch) {
          const id = draftMatch[1];
          if (!projectIdPattern.test(id) || !await store.owns(id, accountId)) {
            request.resume();
            throw new RequestError(404, "PROJECT_NOT_FOUND", "This project could not be found.");
          }
          const { revision, edits } = normalizePatch(await readJson(request));
          const result = await store.saveDraft(id, accountId, revision, edits);
          if (result.kind === "not_found") {
            throw new RequestError(404, "PROJECT_NOT_FOUND", "This project could not be found.");
          }
          if (result.kind === "conflict") {
            throw new RequestError(409, "DRAFT_REVISION_CONFLICT", "A newer draft is already saved.", {
              currentDraftRevision: result.currentDraftRevision,
              projectUrl: `${root}/${id}`,
            });
          }
          return write(200, JSON.stringify(result.project));
        }

        const key = request.headers["idempotency-key"];
        if (typeof key !== "string" || !/^[\x21-\x7e]{1,128}$/.test(key)) {
          request.resume();
          throw new RequestError(400, "IDEMPOTENCY_KEY_REQUIRED", "Provide a valid idempotency key.");
        }
        if (planning) {
          const store = localStore();
          const id = planning[1];
          if (!projectIdPattern.test(id) || !store.owns(id, accountId)) {
            request.resume();
            throw new RequestError(404, "PROJECT_NOT_FOUND", "This project could not be found.");
          }
          const body = await readJson(request);
          if (!isRecord(body) || Object.keys(body).some(key => !["baseDraftRevision", "message", "topic", "idea"].includes(key)) ||
              typeof body.baseDraftRevision !== "number" ||
              !Number.isSafeInteger(body.baseDraftRevision) || body.baseDraftRevision < 1 || typeof body.message !== "string" ||
              !body.message.trim() || [...body.message.trim()].length > 4000) {
            throw new RequestError(422, "INVALID_PLANNING_INPUT", "Write a planning message of up to 4,000 characters.");
          }
          const topic = body.topic;
          if (topic !== undefined && (typeof topic !== "string" || [...topic.trim()].length > 20000)) {
            throw new RequestError(422, "INVALID_PLANNING_INPUT", "Keep the topic within 20,000 characters.");
          }
          const idea = body.idea;
          let currentIdea: { title: string; explanation: string } | undefined;
          if (idea !== undefined) {
            if (topic !== undefined || !isRecord(idea) || Object.keys(idea).length !== 2 ||
                typeof idea.title !== "string" || [...idea.title.trim()].length > 120 ||
                typeof idea.explanation !== "string" || [...idea.explanation.trim()].length > MAX_EXPLANATION_LENGTH) {
              throw new RequestError(422, "INVALID_PLANNING_INPUT", "Enter a title of up to 120 characters and a valid explanation.");
            }
            currentIdea = { title: idea.title.trim(), explanation: idea.explanation.trim() };
          }
          const result = store.planning.enqueue(id, body.baseDraftRevision, body.message.trim(), key, topic?.trim(), currentIdea);
          response.setHeader("Location", result.location);
          return write(202, result.json);
        }
        if (renderAction) {
          const [, jobId, action] = renderAction;
          const job = projectIdPattern.test(jobId) ? await store.renders.get(jobId) : undefined;
          if (!job || !await store.owns(job.projectId, accountId)) {
            request.resume();
            throw new RequestError(404, "JOB_NOT_FOUND", "This render could not be found.");
          }
          const body = await readJson(request);
          if (!isRecord(body) || Object.keys(body).some(field => field !== "expectedAttempt" && (field !== "voicePreset" || action !== "retry")) ||
              typeof body.expectedAttempt !== "number" || !Number.isSafeInteger(body.expectedAttempt) || body.expectedAttempt < 1 ||
              (body.voicePreset !== undefined && !isVoicePreset(body.voicePreset))) {
            throw new RequestError(422, "INVALID_RENDER_INPUT", "Provide the render attempt number and an available voice when changing narrators.");
          }
          const result = "planning" in store
            ? action === "cancel" ? store.renders.cancel(jobId, body.expectedAttempt, key) : store.renders.retry(jobId, body.expectedAttempt, key, body.voicePreset)
            : await store.renders.updateAttempt(jobId, accountId, key, body.expectedAttempt, action === "cancel" ? "cancel" : "retry", body.voicePreset);
          response.setHeader("Location", result.location);
          return write(202, result.json);
        }
        if (storyboardPost) {
          const id = storyboardPost[1];
          if (!projectIdPattern.test(id) || !await store.owns(id, accountId)) {
            request.resume();
            throw new RequestError(404, "PROJECT_NOT_FOUND", "This project could not be found.");
          }
          const body = await readJson(request);
          if (storyboardPost[2] === "rerender-jobs") {
            if (!isRecord(body) || Object.keys(body).length !== 1 ||
                typeof body.sourceVideoVersionId !== "string" || !projectIdPattern.test(body.sourceVideoVersionId)) {
              throw new RequestError(422, "INVALID_RENDER_INPUT", "Choose a verified export to re-render.");
            }
            const result = "planning" in store ? store.renders.enqueueRerender(id, body.sourceVideoVersionId, key)
              : await store.renders.enqueueRerender(id, accountId, body.sourceVideoVersionId, key);
            response.setHeader("Location", result.location);
            return write(202, result.json);
          }
          if (storyboardPost[2] === "render-jobs") {
            if (!isRecord(body) || Object.keys(body).some(field => field !== "storyboardVersionId" && field !== "voicePreset") ||
                typeof body.storyboardVersionId !== "string" || !projectIdPattern.test(body.storyboardVersionId) ||
                (body.voicePreset !== undefined && !isVoicePreset(body.voicePreset))) {
              throw new RequestError(422, "INVALID_RENDER_INPUT", "Choose the storyboard version and a supported narration voice.");
            }
            const result = "planning" in store ? store.renders.enqueue(id, body.storyboardVersionId, key, body.voicePreset)
              : await store.renders.enqueue(id, accountId, body.storyboardVersionId, key, body.voicePreset);
            response.setHeader("Location", result.location);
            return write(202, result.json);
          }
          if (storyboardPost[2] === "storyboard-revisions") {
            if (!isRecord(body) || Object.keys(body).some(key => !["baseStoryboardVersionId", "instruction", "targetSceneId", "expectedCurrentStoryboardVersionId"].includes(key)) ||
                typeof body.baseStoryboardVersionId !== "string" || !projectIdPattern.test(body.baseStoryboardVersionId) ||
                (body.expectedCurrentStoryboardVersionId !== undefined && body.expectedCurrentStoryboardVersionId !== null &&
                  (typeof body.expectedCurrentStoryboardVersionId !== "string" || !projectIdPattern.test(body.expectedCurrentStoryboardVersionId))) ||
                typeof body.instruction !== "string" || !body.instruction.trim() || [...body.instruction.trim()].length > 4000 ||
                (body.targetSceneId !== undefined && (typeof body.targetSceneId !== "string" || body.targetSceneId.length < 1 || body.targetSceneId.length > 120))) {
              throw new RequestError(422, "INVALID_STORYBOARD_INPUT", "Provide the storyboard version and an instruction of up to 4,000 characters.");
            }
            const result = await enqueueStoryboard(id, accountId, {
              baseStoryboardVersionId: body.baseStoryboardVersionId, instruction: body.instruction.trim(),
              ...(body.expectedCurrentStoryboardVersionId === undefined ? {} : { expectedCurrentStoryboardVersionId: body.expectedCurrentStoryboardVersionId }),
              targetSceneId: typeof body.targetSceneId === "string" ? body.targetSceneId : null,
            }, key);
            response.setHeader("Location", result.location);
            return write(202, result.json);
          }
          if (!isRecord(body) || Object.keys(body).length !== 2 ||
              typeof body.baseDraftRevision !== "number" || !Number.isSafeInteger(body.baseDraftRevision) || body.baseDraftRevision < 1 ||
              (body.expectedStoryboardVersionId !== null &&
                (typeof body.expectedStoryboardVersionId !== "string" || !projectIdPattern.test(body.expectedStoryboardVersionId)))) {
            throw new RequestError(422, "INVALID_STORYBOARD_INPUT", "Provide the saved revision and expected storyboard version.");
          }
          const result = await enqueueStoryboard(id, accountId, {
            baseDraftRevision: body.baseDraftRevision, expectedStoryboardVersionId: body.expectedStoryboardVersionId,
          }, key);
          response.setHeader("Location", result.location);
          return write(202, result.json);
        }
        const input = await readJson(request);
        if (!isRecord(input)) return invalidInput("Provide a project draft.");
        const { useDefaultFormat, ...fields } = input;
        if (useDefaultFormat !== undefined && (useDefaultFormat !== true || "formatSourceStoryboardVersionId" in fields)) {
          throw new RequestError(422, "INVALID_FORMAT_SOURCE", "Choose a template or use your default.");
        }
        const draft = normalizeDraft(fields);
        const result = await store.create(accountId, draft, key, useDefaultFormat === true);
        if (!result) throw new RequestError(409, "IDEMPOTENCY_KEY_REUSED", "This key was used with different project input.");
        if (result.kind === "deleted") throw new RequestError(410, "PROJECT_DELETED", "That project was deleted. Start a new explainer to create another project.");
        response.setHeader("Location", result.location);
        return write(result.status, result.json);
      }

      if (!read || draftMatch || storyboardPost || renderAction) {
        request.resume();
        response.setHeader("Allow", planning ? "GET, HEAD, POST" : draftMatch ? "PATCH" : (storyboardPost || renderAction) ? "POST" : collection ? "GET, HEAD, POST" :
          singleProject ? "GET, HEAD, DELETE" : "GET, HEAD");
        throw new RequestError(405, "METHOD_NOT_ALLOWED", "This method is not available for this route.");
      }
      if (storyboardResource) {
        const [, resource, id] = storyboardResource;
        const result = projectIdPattern.test(id) && (resource === "storyboards" ? await store.storyboards.getVersion(id)
          : (await store.renders.get(id)) ?? (await store.storyboards.getJob(id)) ?? ("planning" in store ? store.planning.get(id) : undefined));
        if (!result || !await store.owns(result.projectId, accountId)) throw new RequestError(404, resource === "jobs" ? "JOB_NOT_FOUND" : "VERSION_NOT_FOUND",
          "This storyboard resource could not be found.");
        if ("attempt" in result && awaitingExport(result)) return write(200, JSON.stringify({...result, browserExport: true}));
        return write(200, JSON.stringify(result));
      }
      if (collection || formatCollection) {
        const rawLimit = url.searchParams.get("limit") ?? "20";
        const limit = Number(rawLimit);
        if (!/^\d{1,2}$/.test(rawLimit) || limit < 1 || limit > 50) {
          throw new RequestError(400, "INVALID_LIMIT", "Choose a project list limit from 1 to 50.");
        }
        const rawCursor = url.searchParams.get("cursor");
        if (formatCollection) {
          const cursor = parseCursor(rawCursor);
          return write(200, JSON.stringify("planning" in store ? store.listFormats(accountId, limit,
            cursor ? { updatedAtMs: Number(cursor.value), id: cursor.id } : undefined) : { items: [], nextCursor: null }));
        }
        const search = url.searchParams.get("search")?.trim() ?? "";
        const rawStatus = url.searchParams.get("status") ?? "";
        const sort = url.searchParams.get("sort") ?? "updated";
        const status = projectStages.find(value => value === rawStatus);
        if ([...search].length > 120 || (rawStatus && !status) || (sort !== "updated" && sort !== "title")) {
          throw new RequestError(400, "INVALID_PROJECT_FILTER", "Choose a valid status and sort order and keep the search within 120 characters.");
        }
        const options: LibraryOptions = { search, status: status ?? "", sort };
        if (rawCursor !== null) {
          const cursor = parseCursor(rawCursor, sort);
          if (cursor) options.cursor = { value: cursor.value, id: cursor.id };
        }
        return write(200, JSON.stringify(await store.list(accountId, limit, options)));
      }

      const id = url.pathname.slice(root.length + 1);
      const project = projectIdPattern.test(id) && await store.owns(id, accountId) ? await store.get(id, accountId) : undefined;
      if (!project) throw new RequestError(404, "PROJECT_NOT_FOUND", "This project could not be found.");
      write(200, JSON.stringify(project));
    } catch (error) {
      if (request.aborted || response.destroyed) return;
      if (error instanceof StoryboardError) {
        const status = (error.code === "PROJECT_NOT_FOUND" || error.code === "VERSION_NOT_FOUND" || error.code === "JOB_NOT_FOUND") ? 404 : error.code === "STORYBOARD_UNAVAILABLE" ? 503 :
          error.code.endsWith("CONFLICT") || error.code === "IDEMPOTENCY_KEY_REUSED" || error.code === "JOB_NOT_RETRYABLE" ? 409 : 422;
        error = new RequestError(status, error.code, error.message);
      }
      if (!(error instanceof RequestError)) {
        console.error("Project request failed.", response.getHeader("X-Request-Id"));
      }
      const failure = error instanceof RequestError ? error :
        new RequestError(500, "PROJECT_REQUEST_FAILED", "The studio could not complete the project request.");
      write(failure.status, JSON.stringify({ error: {
        code: failure.code, message: failure.message, retryable: failure.status === 500,
        requestId: response.getHeader("X-Request-Id"), details: failure.details,
      } }));
    }
  };
}
