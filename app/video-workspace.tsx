import type { ReactNode } from "react";
import { LibraryIcon } from "./library-icons.js";

export function VideoWorkspace({ children }: { children: ReactNode }) {
  return <div className="delivery-workspace">
    <header className="delivery-header">
      <div className="delivery-header-inner">
        <div className="delivery-brand">
          <a href="/" className="wordmark"><img src="/assets/teachscene-icon.svg" width="28" height="28" alt="" />TeachScene AI</a>
          <a href="/studio">My Videos</a>
        </div>
        <nav className="delivery-workflow" aria-label="Workflow steps">
          <span>Idea</span><LibraryIcon name="forward" />
          <span>Storyboard</span><LibraryIcon name="forward" />
          <span aria-current="step">Video &amp; Share</span>
        </nav>
        <form action="/sign-out" method="post">
          <button type="submit" className="delivery-signout">Sign out</button>
        </form>
      </div>
    </header>
    <main className="delivery-main">{children}</main>
  </div>;
}
