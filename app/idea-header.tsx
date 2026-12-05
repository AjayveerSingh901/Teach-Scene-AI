import { LibraryIcon } from "./library-icons.js";

const workflow = ["Idea", "Storyboard", "Video & Share"] as const;

export function IdeaHeader({ title }: { title: string }) {
  return <header className="idea-workspace-header">
    <div className="idea-workspace-header-inner">
      <a className="idea-wordmark wordmark" href="/">
        <img src="/assets/teachscene-icon.svg" width="32" height="32" alt="" />TeachScene AI
      </a>
      <a className="idea-back-link" href="/studio"><LibraryIcon name="back" />My Videos</a>
      <span className="idea-header-project" title={title}>{title}</span>
      <nav className="idea-workflow" aria-label="Workflow steps">
        <ol>{workflow.map((step, index) => <li key={step} aria-current={index === 0 ? "step" : undefined}>
          {index > 0 && <LibraryIcon name="forward" />}
          <span className="idea-workflow-step"><span className="idea-step-number" aria-hidden="true">{index + 1}</span>{step}</span>
        </li>)}</ol>
      </nav>
      <form className="idea-signout" method="post" action="/sign-out">
        <button type="submit">Sign out<LibraryIcon name="account" /></button>
      </form>
    </div>
  </header>;
}

export function EditorTraces() {
  return <svg className="idea-editor-traces" viewBox="0 0 800 132" preserveAspectRatio="xMidYMid slice"
    fill="none" aria-hidden="true" focusable="false">
    <path d="M480 24h130l30 30h130M540 54h58l26 24h115M552 69h170l35 37h43" stroke="#b593e7" strokeOpacity=".24" />
    <path d="M0 116q150 -38 300 -12t500 -42" stroke="#d4bbff" strokeOpacity=".14" />
    <g stroke="#bc8df8" strokeOpacity=".28"><circle cx="480" cy="24" r="3"/><circle cx="770" cy="54" r="3"/><circle cx="739" cy="78" r="3"/></g>
  </svg>;
}
