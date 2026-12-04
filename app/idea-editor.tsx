import { useEffect, useRef, useState } from "react";
import type { Project, ProjectDraft, ProjectInput } from "./project-types.js";
import { ApiError, errorMessage, readApi } from "./studio-api.js";
import { IdeaTools } from "./idea-tools.js";
import { VideoPreview } from "./video-preview.js";
import { RenderProgress, RenderScreen, useRenderApproval } from "./render-progress.js";
import { StoryboardReview, useStoryboard } from "./storyboard-review.js";

function changedFields(base: ProjectDraft, draft: ProjectDraft): Partial<ProjectDraft> {
  const changes: Partial<ProjectDraft> = {};
  if (base.title !== draft.title) changes.title = draft.title;
  if (base.input.kind !== draft.input.kind || base.input.text !== draft.input.text) changes.input = draft.input;
  if (base.notes !== draft.notes) changes.notes = draft.notes;
  if ((base.format?.sourceStoryboardVersionId ?? null) !== (draft.format?.sourceStoryboardVersionId ?? null)) {
    changes.format = draft.format ?? null;
  }
  return changes;
}

function fields({ title, input, notes, format }: ProjectDraft): ProjectDraft {
  return { title, input, notes, format: format ?? null };
}

function validate(draft: ProjectDraft) {
  if (!draft.title.trim() || [...draft.title.trim()].length > 120) return "Enter a title with 1 to 120 characters.";
  if ([...draft.input.text].length > 20000 || [...draft.notes].length > 20000) {
    return "Keep the idea and additional notes within 20,000 characters each.";
  }
  return "";
}

type Recovery = { message: string; latest?: Project };

export function IdeaEditor({ projectUrl, initialProject }: { projectUrl: string; initialProject: Project }) {
  const [saved, setSaved] = useState(initialProject);
  const [draft, setDraft] = useState(() => fields(initialProject));
  const [saving, setSaving] = useState(false);
  const [loadingDraft, setLoadingDraft] = useState(false);
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const inFlight = useRef(false);
  const render = useRenderApproval(projectUrl, initialProject.recentRenderJob);
  const renderFailed = render.job?.status === "failed";
  const renderStoryboardId = render.active || renderFailed ? render.job?.input.storyboardVersionId : undefined;
  const storyboard = useStoryboard(projectUrl, initialProject, render.active ? renderStoryboardId : undefined);
  const revisableStoryboardId = storyboard.currentSourceRevision === saved.draftRevision ? storyboard.currentId : null;
  const completedVideoId = render.job?.result?.videoVersionId;
  const [latestVideoId, setLatestVideoId] = useState(initialProject.latestReadyVideoVersionId);
  const [returningToShare] = useState(() => new URLSearchParams(location.search).has("share"));
  const [showVideo, setShowVideo] = useState(Boolean(latestVideoId) && (!render.active || returningToShare));
  const [previewMuted, setPreviewMuted] = useState(false);
  const [showRender, setShowRender] = useState((render.active || renderFailed) && !returningToShare);
  useEffect(() => {
    if (render.active && !returningToShare) setShowRender(true);
  }, [render.active, returningToShare]);
  useEffect(() => {
    if (completedVideoId) {
      setShowRender(false);
      setLatestVideoId(completedVideoId);
      setShowVideo(true);
    }
  }, [completedVideoId]);

  const dirty = Object.keys(changedFields(saved, draft)).length > 0;
  const validation = validate(draft);

  async function save() {
    if (inFlight.current || !dirty || validation || recovery?.latest) return;
    const snapshot = draft;
    const edits = changedFields(saved, snapshot);
    if (edits.title !== undefined) edits.title = edits.title.trim();
    inFlight.current = true;
    setSaving(true);
    setRecovery(null);

    function acknowledge(project: Project) {
      setSaved(project);
      setDraft(current => ({ ...fields(project), ...changedFields(snapshot, current) }));
    }

    try {
      const project = await readApi<Project>(`${projectUrl}/draft`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseDraftRevision: saved.draftRevision, ...edits, format: undefined,
          ...(edits.format !== undefined ? { formatSourceStoryboardVersionId: edits.format?.sourceStoryboardVersionId ?? null } : {}),
        }),
        signal: AbortSignal.timeout(8000),
      });
      acknowledge(project);
    } catch (error) {
      if (error instanceof ApiError && error.code === "DRAFT_REVISION_CONFLICT") {
        try {
          const latest = await readApi<Project>(projectUrl, { signal: AbortSignal.timeout(8000) });
          // The previous save may have committed even though its response never reached this tab.
          const submittedValues = { ...fields(latest), ...edits };
          if (Object.keys(changedFields(latest, submittedValues)).length === 0) {
            acknowledge(latest);
          } else {
            setRecovery({ latest, message: "Another tab saved a newer draft. Your edits are still here." });
          }
        } catch {
          setRecovery({ message: "Couldn’t load the newer draft. Your edits are still here." });
        }
      } else {
        setRecovery({ message: errorMessage(error) });
      }
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  useEffect(() => {
    if (!dirty && !saving) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, saving]);

  useEffect(() => {
    document.title = `${saved.title} | TeachScene AI`;
  }, [saved.title]);

  function resolveConflict(latest: Project, keepEdits: boolean) {
    setSaved(latest);
    setDraft(current => keepEdits
      ? { ...fields(latest), ...changedFields(saved, current) }
      : fields(latest));
    setRecovery(null);
  }

  async function loadLatestDraft() {
    if (inFlight.current) return;
    inFlight.current = true;
    setLoadingDraft(true);
    try {
      const latest = await readApi<Project>(projectUrl, { signal: AbortSignal.timeout(8000) });
      resolveConflict(latest, true);
    } finally {
      setLoadingDraft(false);
      inFlight.current = false;
    }
  }

  const status = loadingDraft ? "Loading saved idea…" : saving ? "Saving…" : recovery?.latest ? "Save conflict" :
    recovery ? "Save failed" : dirty ? "Unsaved changes" : "Saved";
  const needsResolvedConflict = Boolean(recovery?.latest);
  const ideaText = draft.input.text.trim();
  const canGenerate = !dirty && !saving && !loadingDraft && !validation && !needsResolvedConflict &&
    Boolean(ideaText || draft.notes.trim()) && !storyboard.active && !storyboard.submitting;
  const job = storyboard.job;
  const jobStatus = storyboard.active ? (job?.status === "queued" ? "Storyboard queued…" :
    job?.type === "storyboard_revision" ? "Revising storyboard…" : "Creating storyboard…")
    : job?.status === "failed" ? job.failure?.message : "";
  const pendingNotice = storyboard.notice || jobStatus;
  const earlierResults = storyboard.earlierIds.length > 0 && (
    <details className="panel">
      <summary>Earlier storyboard results</summary>
      <div className="form-actions storyboard-history">
        {storyboard.earlierIds.map((id, index) => (
          <button key={id} type="button" className="button"
            disabled={storyboard.reviewing && storyboard.selectedId === id}
            onClick={() => storyboard.review(id)}>
            {storyboard.earlierIds.length === 1 ? "Review earlier result" : "Review earlier result " + (index + 1)}
          </button>
        ))}
      </div>
    </details>
  );

  const progress = <>
    <RenderProgress job={render.job} notice={render.notice} />
    {(render.active || renderFailed) && <button type="button" className="button" onClick={() => setShowRender(true)}>
      {render.active ? "View render progress" : "Open render recovery"}
    </button>}
    {renderStoryboardId && (showVideo || !storyboard.reviewing || storyboard.selectedId !== renderStoryboardId) && (
      <div className="form-actions storyboard-history">
        <button type="button" className="button" onClick={() => {
          setShowVideo(false);
          storyboard.review(renderStoryboardId);
        }}>View storyboard for this render</button>
      </div>
    )}
  </>;
  const openPreview = latestVideoId && (
    <button className="button" onClick={() => setShowVideo(true)}>Video &amp; Share</button>
  );
  if (showRender && render.job && (render.active || renderFailed)) {
    return <RenderScreen title={saved.title} job={render.job} notice={render.notice} videoId={latestVideoId}
      retrying={render.submitting} onRetry={() => void render.retry()}
      canReviseStoryboard={Boolean(revisableStoryboardId)}
      onRevise={() => {
        setShowRender(false);
        setShowVideo(false);
        if (revisableStoryboardId) storyboard.review(revisableStoryboardId);
        else storyboard.edit();
      }}
      onBack={() => {
        setShowRender(false);
        setShowVideo(false);
        if (renderStoryboardId) storyboard.review(renderStoryboardId);
      }}
      onPreview={() => {
        setShowRender(false);
        setShowVideo(true);
      }} />;
  }
  if (showVideo && latestVideoId) {
    return <VideoPreview projectUrl={projectUrl} latestId={latestVideoId}
      muted={previewMuted} onMuteChange={setPreviewMuted}
      exportBusy={render.active || render.submitting} onCaptionExport={render.track}
      onBack={() => {
        setShowVideo(false);
        if (storyboard.currentId) storyboard.review(storyboard.currentId);
      }}
      progress={render.active || renderFailed || render.notice ? progress : null} />;
  }

  if (storyboard.reviewing && storyboard.selectedId) {
    return <>
      {pendingNotice && <p className="notice" role="status">{pendingNotice}</p>}
      <StoryboardReview key={storyboard.selectedId} id={storyboard.selectedId}
        currentRevision={saved.draftRevision} currentId={storyboard.currentId}
        busy={storyboard.active || storyboard.submitting || dirty || saving}
        onBack={storyboard.edit} onReview={storyboard.review} onRevise={storyboard.revise}
        approving={render.active || render.submitting || dirty || saving}
        approvedStoryboardId={render.job?.input.storyboardVersionId}
        onApprove={render.approve}
        renderProgress={<>{openPreview}{progress}</>} />
      {earlierResults}
    </>;
  }

  return (
    <section className="idea-editor">
      <p className="context">Idea</p>
      <div className="dashboard-heading">
        <h1>Plan your explainer</h1>
        <p className="connection" role="status" aria-live="polite">{status}</p>
      </div>
      <form className="panel idea-form" onSubmit={event => { event.preventDefault(); void save(); }}>
        <label>
          Project title
          <input type="text" value={draft.title}
            onChange={event => setDraft({ ...draft, title: event.target.value })} />
        </label>
        <label>
          Start with a
          <select value={draft.input.kind} onChange={event => {
            const kind = event.target.value as ProjectInput["kind"];
            setDraft({ ...draft, input: { ...draft.input, kind } });
          }}>
            <option value="topic">Topic</option>
            <option value="notes">Notes</option>
            <option value="script">Draft script</option>
          </select>
        </label>
        <label>
          {draft.input.kind === "topic" ? "Topic" : draft.input.kind === "notes" ? "Notes" : "Draft script"}
          <textarea rows={6} value={draft.input.text} placeholder="Enter a topic or paste your text."
            onChange={event => setDraft({ ...draft, input: { ...draft.input, text: event.target.value } })} />
        </label>
        <label>
          Additional notes <span className="context">(optional)</span>
          <textarea rows={3} value={draft.notes}
            onChange={event => setDraft({ ...draft, notes: event.target.value })} />
        </label>
        {validation && <p className="notice" role="alert">{validation}</p>}
        {recovery && (
          <div className="save-recovery">
            <p className="notice" role="alert">{recovery.message}</p>
            {recovery.latest && (
              <>
                <details>
                  <summary>Review the saved version</summary>
                  <p><strong>{recovery.latest.title}</strong></p>
                  <p>{recovery.latest.input.text || "No idea entered."}</p>
                  {recovery.latest.notes && <p>{recovery.latest.notes}</p>}
                </details>
                <div className="form-actions">
                  <button type="button" className="button" onClick={() => resolveConflict(recovery.latest!, false)}>
                    Use saved version
                  </button>
                  <button type="button" className="button primary" disabled={Boolean(validation)}
                    onClick={() => resolveConflict(recovery.latest!, true)}>Keep my edits</button>
                </div>
              </>
            )}
          </div>
        )}
        {!needsResolvedConflict && (
          <div className="form-actions">
            <button type="submit" className="button" disabled={saving || loadingDraft || !dirty || Boolean(validation)}>
              {saving ? "Saving…" : recovery ? "Retry save" : "Save idea"}
            </button>
          </div>
        )}
        {pendingNotice && <p className="notice" role={job?.status === "failed" ? "alert" : "status"}>{pendingNotice}</p>}
        <div className="form-actions">
          <button type="button" className="button primary" disabled={!canGenerate}
            onClick={() => void storyboard.create(saved.draftRevision)}>
            {storyboard.submitting || storyboard.active ? "Creating…" : "Create storyboard"}
          </button>
          {storyboard.currentId && <button type="button" className="button"
            onClick={() => storyboard.review(storyboard.currentId!)}>Review saved storyboard</button>}
        </div>
        {dirty && !saving && <p className="context">Save your changes before creating a storyboard.</p>}
      </form>
      <IdeaTools projectUrl={projectUrl} revision={saved.draftRevision} dirty={dirty || saving || loadingDraft}
        format={draft.format ?? null} onLoadDraft={loadLatestDraft} loadingDraft={loadingDraft}
        onChoose={format => setDraft(current => ({ ...current, format }))}
        onApply={text => setDraft(current => ({ ...current, notes: [current.notes, text].filter(Boolean).join("\n\n") }))} />
      {earlierResults}
      {openPreview}
      {progress}
    </section>
  );
}
