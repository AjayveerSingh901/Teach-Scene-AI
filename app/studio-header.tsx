import type { ReactNode } from "react";
import { LibraryIcon } from "./library-icons.js";

const workflow = ["Idea", "Storyboard", "Video", "Share"] as const;
export const studioPages = [["/studio", "My Videos"], ["/studio/templates", "Templates"], ["/studio/settings", "Settings"]] as const;

export function StudioHeader({ title, step, onIdea, activePage, unavailable, action }: {
  title?: string; step?: typeof workflow[number]; onIdea?: () => void;
  activePage?: string; unavailable?: boolean; action?: ReactNode;
}) {
  return <header className="studio-header">
    <div className="studio-header-inner">
      <a className="studio-wordmark wordmark" href="/">
        <img src="/assets/teachscene-icon.svg" width="32" height="32" alt="" />TeachScene AI
      </a>
      {activePage ? <nav className="studio-header-nav" aria-label="Studio navigation">
        <a href="/studio" aria-current={activePage === "/studio" ? "page" : undefined}>
          <LibraryIcon name="movie" />My Videos
        </a>
      </nav> : !action && <a className="studio-my-videos" href="/studio"><LibraryIcon name="movie" />My Videos</a>}
      {title && <span className="studio-project-title" title={title}>
        <LibraryIcon name="storyboard" /><span>{title}</span>
      </span>}
      {step && <nav className="studio-workflow" aria-label="Workflow steps">
        <ol>{workflow.map((name, index) => <li key={name} aria-current={name === step ? "step" : undefined}>
          {index > 0 && <LibraryIcon name="forward" />}
          <span className="studio-workflow-label">{name === "Idea" && onIdea ? <button type="button" onClick={onIdea}>{name}</button> : name}</span>
        </li>)}</ol>
      </nav>}
      {action && <div className="studio-header-action">{action}</div>}
      <details className="studio-header-account" onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }} onKeyDown={event => {
        if (event.key !== "Escape" || !event.currentTarget.open) return;
        event.preventDefault();
        event.currentTarget.open = false;
        event.currentTarget.querySelector("summary")?.focus();
      }}>
        <summary aria-label="Account"><LibraryIcon name="account" /><span>Account</span><LibraryIcon name="chevron" /></summary>
        <div className="studio-account-menu">
          <form method="post" action="/sign-out">
            <button type="submit"><LibraryIcon name="signOut" />Sign out</button>
          </form>
        </div>
      </details>
      {unavailable && <span className="studio-header-status" role="status">Server unavailable</span>}
    </div>
  </header>;
}
