# TeachScene AI architecture decisions

Last reviewed 15 December 2026. Read [project status](PROJECT-STATUS.md) for implementation evidence and the [roadmap](ROADMAP.md) for planned work.

| Decision | State | Reason and consequence |
| --- | --- | --- |
| Hybrid motion graphics in V1, 20 December 2026 | Local | Reuse named simulations for well-defined mechanisms and validated vector objects for other subjects. Drive both from narration frames. Retry fade-only custom scenes within the existing two drawing attempts and preserve usable artwork when the optional redraw fails. Keep existing approved scenes and website design. |
| Public sign-up and real generation for each creator | Product requirement | Protect project ownership and private media. A demo-only experience or a worker tied to the owner’s laptop would limit independent use. |
| Topic title plus optional explanation | Implemented | Keep the entry flow short. Create storyboard persists the idea and starts generation. Preserve legacy draft content when editing. |
| Review before rendering | Implemented | Gemini generates narration and visual instructions. Keep revisions and identify the exact storyboard used by each render, including after failure. |
| Narrated coin balances | Implemented locally, 20 December 2026 | Structured steps determine account balances, narration and visuals. Import older transactions into the same template format. Keep uncatalogued explanations visible for required scene revision. Never infer earnings from artwork or certify free-form wording with keyword checks. |
| Protect active planning on deletion | Implemented locally, 15 December 2026 | SQLite and Atlas check active work in the deletion transaction. Workers also check project availability before contacting Gemini to cover older queued requests. |
| One voice per video and automatic captions | Implemented | Keep narration consistent. A Share post caption is separate from captions inside the video. |
| Kokoro for new hosted narration | Implemented | Avoid dependence on paid speech credentials. Browser model download and device memory are real costs. SQLite supports local Kokoro. Legacy provider paths may still exist. |
| SQLite locally, Atlas in production | Implemented | Maintain a simple local workspace and hosted account and queue persistence. Public mode requires Atlas and a configured S3 bucket. Readiness depends on workspace initialization, Atlas connectivity and a signed check for enabled S3 versioning. Library page reads use one snapshot for project and job state. Local mode retains disk storage. Verify each backend independently. |
| Private versioned S3 exports | Implemented, production verification pending | Playback, downloads and Instagram transfer must use the same verified object version. Keep signing credentials server-side. |
| Docker prebuild for server rendering | Deployed in 0613ae2 | Eliminated the observed runtime bundling failure. The subsequent 512 MB memory failure during encoding remains a separate constraint. |
| Browser MP4 export in V1 | Hosted Atlas with S3 defaults to browser encoding in code. Latest deployed revision unconfirmed | Reduce server memory pressure while allowing real public generation. Users can keep the tab open. Device compatibility and performance must be measured. |
| Hybrid browser and cloud rendering in V2 | Planned | Preserve server code for independent cloud rendering later. No hosting purchase, subscription model or automatic routing policy is approved. |
| Shared Idea tools in SQLite and Atlas | Implemented in 909438f | Preserve the existing panel and teaching beats. Dictation is a browser capability. |
| Separate browser upload sessions | Implemented in Atlas | One abandoned tab should not occupy the render worker. Temporary files still require one Studio instance. |
| Explicit Instagram repost and history-only removal | Implemented in a573c1e | A second post needs a fresh review. Removing history leaves Instagram media intact. Scheduling belongs to V2. |

When a decision changes, record the date, evidence, replacement decision and affected rollout. Preserve earlier observations in [development history](DEVELOPMENT-HISTORY.md).
