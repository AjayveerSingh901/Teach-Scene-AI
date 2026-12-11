import type { ReactNode } from "react";
import { StudioHeader } from "./studio-header.js";

export function VideoWorkspace({ title, step = "Video", headerAction, children }: {
  title: string; step?: "Video" | "Share"; headerAction?: ReactNode; children: ReactNode;
}) {
  return <div className={step === "Share" ? "delivery-workspace share-workspace" : "delivery-workspace"}>
    <StudioHeader title={title} step={step} action={headerAction} />
    <main className="delivery-main">{children}</main>
  </div>;
}
