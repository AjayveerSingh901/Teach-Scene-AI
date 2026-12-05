import { useEffect, useState } from "react";
import { useCreateExplainer } from "./create-explainer.js";
import { FormatPicker } from "./idea-tools.js";
import type { ExplainerFormat, TemplateSettings } from "./project-types.js";
import { errorMessage, readApi } from "./studio-api.js";

const settingsUrl = "/api/v1/template-settings";

export function Templates() {
  const [selected, setSelected] = useState<ExplainerFormat | null>(null);
  const creator = useCreateExplainer();

  return <main className="library-page library-subpage">
    <div className="library-heading">
      <div><h1>Templates</h1><p>Start a new explainer with a teaching structure from one of your finished videos.</p></div>
      <a className="button" href="/studio/settings">Template settings</a>
    </div>
    {creator.error && <p role="alert" className="notice">{creator.error}</p>}
    <FormatPicker chosen={selected} onChoose={setSelected} heading="Choose a template" />
    <div className="form-actions">
      <button type="button" className="button primary" disabled={creator.creating}
        onClick={() => void creator.create(selected?.sourceStoryboardVersionId ?? null)}>
        {creator.creating ? "Creating…" : "Create an explainer"}
      </button>
    </div>
  </main>;
}

export function StudioSettings() {
  const [saved, setSaved] = useState<TemplateSettings | null>(null);
  const [selected, setSelected] = useState<ExplainerFormat | null>(null);
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const dirty = selected?.sourceStoryboardVersionId !== saved?.defaultFormat?.sourceStoryboardVersionId;

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    void readApi<TemplateSettings>(settingsUrl, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
    }).then(result => {
      if (controller.signal.aborted) return;
      setSaved(result);
      setSelected(result.defaultFormat);
    }).catch(cause => { if (!controller.signal.aborted) setError(errorMessage(cause)); });
    return () => controller.abort();
  }, [reload]);

  async function save() {
    if (!dirty || saving) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await readApi<TemplateSettings>(settingsUrl, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceStoryboardVersionId: selected?.sourceStoryboardVersionId ?? null }),
        signal: AbortSignal.timeout(8000),
      });
      setSaved(result);
    } catch (cause) {
      setError(errorMessage(cause));
      return;
    } finally {
      setSaving(false);
    }
    setNotice("Template settings saved.");
  }

  return <main className="library-page library-subpage">
    <div className="library-heading">
      <div><h1>Settings</h1><p>Set the template used when you create an explainer from My Videos.</p></div>
    </div>
    {error && <p role="alert" className="notice">{error}</p>}
    {saved ? <>
      <p className="context">Current default · {saved.defaultFormat?.title ?? "Blank format"}</p>
      <FormatPicker chosen={selected} onChoose={format => { setSelected(format); setNotice(""); }} heading="Default video template" />
      <div className="form-actions">
        <button type="button" className="button primary" disabled={!dirty || saving} onClick={() => void save()}>
          {saving ? "Saving…" : "Save template settings"}
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
    </> : error ? <button type="button" className="button" onClick={() => setReload(value => value + 1)}>Reload settings</button>
      : <p role="status">Loading template settings…</p>}
  </main>;
}
