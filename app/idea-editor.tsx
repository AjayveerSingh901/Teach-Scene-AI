import { ShareDashboard } from "./share-dashboard.js";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { MAX_EXPLANATION_LENGTH, type Project, type ProjectDraft } from "./project-types.js";
import { ApiError, errorMessage, readApi } from "./studio-api.js";
import { StudioHeader } from "./studio-header.js";
import { LibraryIcon } from "./library-icons.js";
import { IdeaTools } from "./idea-tools.js";
import { VideoWorkspace } from "./video-workspace.js";
import type { RenderJob, VoicePreset } from "./render-types.js";
import { VideoPreview } from "./video-preview.js";
import { RenderProgress, RenderScreen, useRenderApproval } from "./render-progress.js";
import { StoryboardReview, useStoryboard } from "./storyboard-review.js";

function changedFields(base: ProjectDraft, draft: ProjectDraft): Partial<ProjectDraft> {
  const changes: Partial<ProjectDraft> = {};
  if (base.title !== draft.title) changes.title = draft.title;
  if (base.input.kind !== draft.input.kind || base.input.text !== draft.input.text) changes.input = draft.input;
  if (base.notes !== draft.notes) changes.notes = draft.notes;
  if (base.explanation !== draft.explanation) changes.explanation = draft.explanation;
  if ((base.format?.sourceStoryboardVersionId ?? null) !== (draft.format?.sourceStoryboardVersionId ?? null)) {
    changes.format = draft.format ?? null;
  }
  return changes;
}

function fields({ title, input, notes, explanation, format }: ProjectDraft): ProjectDraft {
  return { title, input, notes, explanation, format: format ?? null };
}

function topicTitle(draft: ProjectDraft) {
  return draft.title === "Untitled video" && !draft.input.text && !draft.notes && draft.explanation === undefined ? "" : draft.title;
}

function usesTopicTitle(draft: ProjectDraft) {
  return draft.input.kind === "topic" && draft.input.text === draft.title;
}

function explanationText(draft: ProjectDraft) {
  if (draft.explanation !== undefined) return draft.explanation;
  if (usesTopicTitle(draft)) return draft.notes;
  return [draft.input.text, draft.notes].filter(Boolean).join("\n\n");
}

function ideaFields(draft: ProjectDraft, title: string, notes: string): ProjectDraft {
  return { ...draft, title, input: { kind: "topic", text: title }, notes };
}

type Recovery = { message: string; latest?: Project };

export function IdeaEditor({ projectUrl, initialProject }: {
  projectUrl: string; initialProject: Project;
}) {
  const [saved, setSaved] = useState(initialProject);
  const [draft, setDraft] = useState(() => fields(initialProject));
  const [saving, setSaving] = useState(false);
  const [loadingDraft, setLoadingDraft] = useState(false);
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const inFlight = useRef(false);
  const render = useRenderApproval(projectUrl, initialProject.recentRenderJob);
  const renderCancelled = render.job?.failure?.code === "RENDER_CANCELLED";
  const visibleRenderJob = renderCancelled ? null : render.job;
  const renderFailed = visibleRenderJob?.status === "failed";
  const renderStoryboardId = render.active || renderFailed ? render.job?.input.storyboardVersionId : undefined;
  const storyboard = useStoryboard(projectUrl, initialProject, render.active ? renderStoryboardId : undefined);
  const revisableStoryboardId = storyboard.currentSourceRevision === saved.draftRevision ? storyboard.currentId : null;
  const completedVideoId = render.job?.result?.videoVersionId;
  const [latestVideoId, setLatestVideoId] = useState(initialProject.latestReadyVideoVersionId);
  const [viewParams, setViewParams] = useState(() => new URLSearchParams(location.search));
  const shareId = viewParams.get("share");
  const editId = viewParams.get("edit");
  const pinnedVideoId = editId ?? viewParams.get("video");
  const [openingExport] = useState(pinnedVideoId !== null);
  const viewingPrevious = viewParams.get("previous") === "1";
  const sourceVideoId = render.job?.input.sourceVideoVersionId ?? render.job?.input.baseVideoVersionId;
  const trackedExportId = useRef(!viewingPrevious && render.active && sourceVideoId && sourceVideoId === pinnedVideoId ? render.job?.id : null);
  const [editingStoryboardId, setEditingStoryboardId] = useState<string | null>(null);
  const pinVideo = useCallback((id: string | null, previous = false) => {
    const url = new URL(location.href);
    url.searchParams.delete("edit");
    if (id) url.searchParams.set("video", id);
    else url.searchParams.delete("video");
    if (previous) url.searchParams.set("previous", "1");
    else url.searchParams.delete("previous");
    if (url.href === location.href) return;
    history.replaceState(history.state, "", url);
    setViewParams(url.searchParams);
  }, []);

  function trackNewExport(job: RenderJob) {
    trackedExportId.current = job.id;
    pinVideo(job.input.sourceVideoVersionId ?? job.input.baseVideoVersionId ?? null);
    setShowRender(true);
  }

  function approveVideo(storyboardId: string, voice: VoicePreset) {
    void render.approve(storyboardId, voice, trackNewExport);
  }

  function chooseVideo(id: string) {
    trackedExportId.current = null;
    pinVideo(id, viewingPrevious);
  }
  const [showVideo, setShowVideo] = useState(Boolean(latestVideoId) && (!render.active || openingExport));
  const [previewMuted, setPreviewMuted] = useState(false);
  const [showRender, setShowRender] = useState((render.active || renderFailed) && !openingExport);
  useEffect(() => {
    if (render.active && render.job?.type !== "caption_render" && !openingExport) setShowRender(true);
  }, [render.active, render.job?.type, openingExport]);
  const cancelledStoryboardId = renderCancelled ? render.job?.input.storyboardVersionId : undefined;
  useEffect(() => {
    if (!cancelledStoryboardId || !showRender) return;
    trackedExportId.current = null;
    setShowRender(false);
    const previousVideoId = sourceVideoId ?? latestVideoId;
    setShowVideo(Boolean(previousVideoId));
    pinVideo(previousVideoId, Boolean(previousVideoId));
    if (!previousVideoId) storyboard.review(cancelledStoryboardId);
    window.scrollTo(0, 0);
  }, [cancelledStoryboardId, showRender, sourceVideoId, latestVideoId, pinVideo, storyboard.review]);
  const completedRenderJobId = render.job?.id;
  useEffect(() => {
    if (completedVideoId) {
      if (trackedExportId.current === completedRenderJobId) {
        trackedExportId.current = null;
        pinVideo(completedVideoId);
      }
      setShowRender(false);
      setLatestVideoId(completedVideoId);
      setShowVideo(true);
    }
  }, [completedVideoId, completedRenderJobId, pinVideo]);

  const dirty = Object.keys(changedFields(saved, draft)).length > 0;
  const title = topicTitle(draft);
  const explanation = explanationText(draft);
  const validation = [...title.trim()].length > 120 ? "Keep the topic title within 120 characters."
    : [...explanation].length > MAX_EXPLANATION_LENGTH ? "Keep the explanation within 40,002 characters." : "";

  async function generate() {
    if (inFlight.current || !canGenerate) return;
    const snapshot = draft;
    const next = draft.explanation === undefined && (usesTopicTitle(draft) || (!draft.input.text.trim() && !draft.notes.trim()))
      ? ideaFields(draft, title.trim(), draft.notes) : { ...draft, title: title.trim() };
    const edits = changedFields(saved, next);
    inFlight.current = true;
    setSaving(true);
    setRecovery(null);

    function acknowledge(project: Project) {
      setSaved(project);
      setDraft(current => ({ ...fields(project), ...changedFields(snapshot, current) }));
    }

    async function createFor(project: Project) {
      acknowledge(project);
      await storyboard.create(project.draftRevision, project.currentStoryboardVersionId);
    }

    try {
      if (!Object.keys(edits).length) {
        await storyboard.create(saved.draftRevision, storyboard.currentId);
        return;
      }
      const project = await readApi<Project>(`${projectUrl}/draft`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseDraftRevision: saved.draftRevision, ...edits, format: undefined,
          ...(edits.format !== undefined ? { formatSourceStoryboardVersionId: edits.format?.sourceStoryboardVersionId ?? null } : {}),
        }),
        signal: AbortSignal.timeout(8000),
      });
      await createFor(project);
    } catch (error) {
      if (error instanceof ApiError && error.code === "DRAFT_REVISION_CONFLICT") {
        try {
          const latest = await readApi<Project>(projectUrl, { signal: AbortSignal.timeout(8000) });
          // The previous save may have committed even though its response never reached this tab.
          const submittedValues = { ...fields(latest), ...edits };
          if (Object.keys(changedFields(latest, submittedValues)).length === 0) {
            await createFor(latest);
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

  const canGenerate = !saving && !loadingDraft && !validation && !recovery?.latest &&
    Boolean(title.trim()) && !storyboard.active && !storyboard.submitting;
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
    <RenderProgress job={visibleRenderJob} notice={render.notice} />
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
    <button className="button" onClick={() => setShowVideo(true)}>Video</button>
  );
  function openStoryboard(id: string) {
    setEditingStoryboardId(id);
    setShowRender(false);
    setShowVideo(false);
    storyboard.review(id);
  }
  const stageShell = (content: ReactNode) => <VideoWorkspace title={saved.title}>{content}</VideoWorkspace>;
  if (shareId !== null) return <VideoWorkspace title={saved.title} step="Share">
    <ShareDashboard projectId={saved.id} title={saved.title} videoId={shareId}
      latestVideoId={latestVideoId} instagramReturn={viewParams.get("instagram")} />
  </VideoWorkspace>;

  if (showRender && render.job && (render.active || renderFailed)) {
    const previousVideoId = sourceVideoId ?? latestVideoId;
    return stageShell(<RenderScreen title={saved.title} job={render.job} notice={render.notice} videoId={previousVideoId}
      retrying={render.submitting} onRetry={() => void render.retry(trackNewExport)} onCancel={() => void render.cancel()}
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
        if (!previousVideoId) return;
        trackedExportId.current = null;
        pinVideo(previousVideoId, true);
        setShowRender(false);
        setShowVideo(true);
        window.scrollTo(0, 0);
      }} />);
  }
  if (showVideo && latestVideoId) {
    return stageShell(<VideoPreview projectUrl={projectUrl} latestId={latestVideoId} title={saved.title}
      muted={previewMuted} onMuteChange={setPreviewMuted}
      exportBusy={render.active || render.submitting} onRerender={id => void render.rerender(id, trackNewExport)}
      pinnedId={pinnedVideoId} onChooseVideo={chooseVideo} onClearPin={() => pinVideo(null, viewingPrevious)}
      onEditVideo={openStoryboard}
      onBack={() => {
        setShowVideo(false);
        if (storyboard.currentId) storyboard.review(storyboard.currentId);
      }}
      progress={viewingPrevious ? render.notice && <p className="notice" role="alert">{render.notice}</p>
        : render.active || renderFailed || render.notice ? progress : null} />);
  }

  if (storyboard.reviewing && storyboard.selectedId) {
    return <StoryboardReview key={storyboard.selectedId} id={storyboard.selectedId} projectTitle={saved.title}
      currentRevision={saved.draftRevision} currentId={storyboard.currentId} earlierIds={storyboard.earlierIds}
      busy={storyboard.active || storyboard.submitting || dirty || saving}
      draftDirty={dirty || saving}
      activeRevision={storyboard.active && job?.type === "storyboard_revision" ? job : null}
      notice={storyboard.notice || (job?.status === "failed" ? job.failure?.message : undefined)}
      onBack={storyboard.edit} onReview={storyboard.review} onRevise={storyboard.revise}
      approving={render.active || render.submitting || dirty || saving}
      approvedStoryboardId={render.job?.input.storyboardVersionId} approvedVoice={render.job?.input.voicePreset} approvedVoiceLabel={render.job?.input.voiceLabel}
      editingExport={editingStoryboardId === storyboard.selectedId}
      onCreateStoryboard={() => void generate()}
      creatingStoryboard={(storyboard.active || storyboard.submitting) && job?.type !== "storyboard_revision"}
      onApprove={approveVideo}
      onRestart={cancelledStoryboardId === storyboard.selectedId ? () => void render.retry(trackNewExport) : undefined}
      renderProgress={visibleRenderJob || render.notice || openPreview ? <>{openPreview}{progress}</> : null} />;
  }

  return <>
    <StudioHeader title={title.trim()} step="Idea" />
    <main className="idea-workspace">
      <section className="idea-editor" aria-labelledby="idea-heading">
        <div className="idea-layout">
          <form className="idea-form" onSubmit={event => { event.preventDefault(); void generate(); }}>
            <div className="idea-editor-top">
              <h1 id="idea-heading">Create an explainer</h1>
              <p>Define your topic and learning goal to create a storyboard.</p>
            </div>
            <div className="idea-editor-body">
              <div className="idea-writing">
                <label htmlFor="idea-topic-title">Topic title</label>
                <input id="idea-topic-title" type="text" value={title} required disabled={saving} aria-describedby="idea-topic-hint"
                  onChange={event => {
                    const nextTitle = event.target.value;
                    setDraft(current => current.explanation === undefined && usesTopicTitle(current)
                      ? ideaFields(current, nextTitle, current.notes) : { ...current, title: nextTitle });
                  }} />
                <p id="idea-topic-hint" className="idea-field-hint">Shown in My Videos.</p>
              </div>
              <div className="idea-writing">
                <div className="idea-field-heading">
                  <label htmlFor="idea-main-text">What should the video explain?</label>
                  <span className="idea-optional">Optional</span>
                </div>
                <textarea id="idea-main-text" rows={2} value={explanation} disabled={saving} aria-describedby="idea-explanation-hint"
                  onChange={event => {
                    const nextExplanation = event.target.value;
                    setDraft(current => ({ ...current, explanation: nextExplanation }));
                  }} />
                <p id="idea-explanation-hint" className="idea-field-hint">Add who it’s for or what viewers should understand.</p>
              </div>
              {validation && <p className="notice" role="alert">{validation}</p>}
              {recovery && (
                <div className="save-recovery">
                  <p className="notice" role="alert">{recovery.message}</p>
                  {recovery.latest && (
                    <>
                      <details>
                        <summary>Review the saved version</summary>
                        <p><strong>{recovery.latest.title}</strong></p>
                        {explanationText(recovery.latest) && <p>{explanationText(recovery.latest)}</p>}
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
              {pendingNotice && <p className="notice" role={job?.status === "failed" ? "alert" : "status"}>{pendingNotice}</p>}
            </div>
            <div className="idea-editor-footer">
              {draft.format && <div className="idea-format-summary">
                <span><LibraryIcon name="storyboard" />Format: <strong>{draft.format.title || "Saved format"}</strong></span>
                <span>Supplies the teaching structure.</span>
              </div>}
              <div className="idea-editor-actions">
                <button type="submit" className="button primary" disabled={!canGenerate} aria-describedby="idea-next-step">
                  {saving || storyboard.submitting || storyboard.active ? "Creating…" : "Create storyboard"}
                  <LibraryIcon name="forward" />
                </button>
                <p id="idea-next-step" className="idea-field-hint">{title.trim()
                  ? "Next, review the narration and planned visuals." : "Enter a topic title to continue."}</p>
              </div>
            </div>
          </form>
          {saved.ideaToolsAvailable !== false && <IdeaTools projectUrl={projectUrl} revision={saved.draftRevision} idea={{ title, explanation }} busy={saving || loadingDraft}
            format={draft.format ?? null} onLoadDraft={loadLatestDraft} loadingDraft={loadingDraft}
            onChoose={format => setDraft(current => ({ ...current, format }))}
            onApply={text => setDraft(current => ({ ...current,
              explanation: [explanationText(current), text].filter(Boolean).join("\n\n") }))} />}
        </div>
        {storyboard.currentId && <button type="button" className="button idea-saved-storyboard"
          onClick={() => storyboard.review(storyboard.currentId!)}>Review saved storyboard</button>}
        {earlierResults}
        {openPreview}
        {progress}
      </section>
    </main>
  </>;
}
