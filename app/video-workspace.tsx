import type { ReactNode } from "react";
import { StudioHeader } from "./studio-header.js";

export function VideoWorkspace({ title, step = "Video", children }: { title: string; step?: "Video" | "Share"; children: ReactNode }) {
  return <div className="delivery-workspace">
    <StudioHeader title={title} step={step} />
    <main className="delivery-main">{children}</main>
  </div>;
}
