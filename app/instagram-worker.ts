import type { openProjects } from "./projects.js";
import type { openAtlasWorkspace } from "./atlas-workspace.js";
import { instagramCheckInterval, type InstagramPostRow } from "./instagram-store.js";
import { InstagramError, instagramMedia, type instagramConfig, type instagramProvider } from "./instagram-provider.js";

export function startInstagramWorker(workspace: ReturnType<typeof openProjects> | Awaited<ReturnType<typeof openAtlasWorkspace>>,
  config: NonNullable<ReturnType<typeof instagramConfig>>, provider: ReturnType<typeof instagramProvider>) {
  const store = workspace.instagram;
  let active: Promise<void> | undefined;
  const timer = setInterval(() => {
    if (active) return;
    active = tick().catch(() => console.error("The Instagram worker could not update its queue."))
      .finally(() => { active = undefined; });
  }, 1000);

  async function tick() {
    const row = await store.claimNext();
    if (row) await processPost(row);
  }

  async function processPost(row: InstagramPostRow) {
    const renders = workspace.renders;
    const entry = await renders.getVideo(row.video_id);
    const video = entry?.video;
    // A link lookup must never re-enter the publication path.
    if (row.status === "published") {
      let url: string | null = null;
      if (!video || !await workspace.owns(video.projectId, row.owner_id)) {
        // Retain publication history and deduplication, but retire this lookup.
        await store.transition(row, "published", { message: "Published. The source project or video is unavailable." });
        return;
      }
      if (row.media_id) {
        const connection = await store.getConnection(row.owner_id);
        if (connection?.destination_id === row.destination_id && connection.expires_at_ms > Date.now()) {
          try {
            const token = provider.decrypt(connection.token_cipher, row.owner_id, row.destination_id);
            const current = await store.getPost(row.id);
            if (!current || current.hidden || current.claim_token !== row.claim_token) return;
            url = await provider.permalink(row.media_id, token);
          } catch { /* Retry transient failures without changing publication status. */ }
        }
      }
      const checks = row.status_checks + 1;
      await store.transition(row, "published", { url, checks,
        next: !url && row.media_id ? Date.now() + instagramCheckInterval * Math.min(1440, 2 ** (checks - 1)) : undefined,
        message: url ? undefined : "Published. The Reel link is temporarily unavailable.",
      });
      return;
    }
    const checking = row.status === "checking";

    function checkLater(message?: string) {
      const checks = row.status_checks + 1;
      const now = Date.now();
      return store.transition(row, checking ? "checking" : "processing", {
        checks, checkedAt: now, next: checks < 5 ? now + instagramCheckInterval : undefined, message,
      });
    }

    if (!video || !entry || !await workspace.owns(video.projectId, row.owner_id)) {
      await store.transition(row, checking ? "checking" : "failed", { message: "The original project is unavailable." });
      return;
    }
    const connection = await store.getConnection(row.owner_id);
    if (!connection || connection.destination_id !== row.destination_id || connection.expires_at_ms <= Date.now()) {
      await store.transition(row, checking ? "checking" : "failed", {
        message: "Reconnect the Instagram account selected for this post.",
      });
      return;
    }

    let committed = false;
    try {
      const token = provider.decrypt(connection.token_cipher, row.owner_id, row.destination_id);
      if (row.status === "preparing") {
        if (row.media_until_ms <= Date.now()) {
          await store.transition(row, "failed", { message: "The video transfer link expired. Review the video and try again." });
          return;
        }
        let transfer: string;
        if ("storage" in entry && entry.storage === "s3" && "media" in renders) {
          const versionId = await renders.media.verifyRemote(entry.fileKey, video.bytes, entry.sha256, AbortSignal.timeout(8000), entry.versionId)
            .catch(() => undefined);
          if (!versionId || versionId === "null") {
            await store.transition(row, "failed", {
              message: "The verified MP4 is unavailable for secure transfer. Check the export and try again.",
            });
            return;
          }
          transfer = await renders.media.link(entry.fileKey, "inline", versionId);
        } else {
          transfer = config.publicOrigin + instagramMedia + row.id + "/" + provider.mediaSignature(row.id, row.media_until_ms);
        }
        const container = await provider.createContainer(row.destination_id, token, transfer, row.caption);
        await store.transition(row, "processing", { container, next: Date.now() + instagramCheckInterval });
        return;
      }
      if (!row.container_id) {
        await store.transition(row, checking ? "checking" : "failed", { message: "The Instagram media container is unavailable." });
        return;
      }
      const status = await provider.containerStatus(row.container_id, token);
      if (status === "PUBLISHED") {
        await store.transition(row, "published", { message: "Instagram confirmed publication." });
      } else if (status === "ERROR" || status === "EXPIRED") {
        await store.transition(row, "failed", { message: "Instagram could not publish this video. Check the export and try again." });
      } else if (!checking && status === "FINISHED") {
        const current = await store.getConnection(row.owner_id);
        if (!await workspace.owns(video.projectId, row.owner_id) || current?.destination_id !== row.destination_id ||
            current.token_cipher !== connection.token_cipher || current.expires_at_ms <= Date.now()) {
          await store.transition(row, "failed", { message: "The project or Instagram connection changed. Review and try again." });
          return;
        }
        if (!await store.commitPublication(row, connection.token_cipher)) return;
        committed = true;
        const published = await provider.publish(row.destination_id, token, row.container_id);
        await store.transition(row, "published", { mediaId: published, checks: 0, next: Date.now(),
          message: "Published. Retrieving the Reel link." });
      } else if (!checking && row.status_checks >= 4) {
        await store.transition(row, "failed", { message: "Instagram did not finish processing this video in time. Review and try again." });
      } else {
        await checkLater(checking ? "Instagram has not confirmed publication yet." : undefined);
      }
    } catch (error) {
      const message = "Instagram could not complete the request.";
      if (error instanceof InstagramError && error.providerCode === 190) {
        await store.expireConnection(row.owner_id, connection.token_cipher);
        await store.transition(row, checking ? "checking" : "failed", {
          message: checking ? "Reconnect the original Instagram account to check this post."
            : "Instagram rejected the connection. Reconnect this account, then review and publish again.",
        });
      } else if (committed) {
        await store.transition(row, "checking", { checks: 0, next: Date.now() + instagramCheckInterval,
          message: "Checking whether Instagram published the original request." });
      } else if (checking) {
        await checkLater(message);
      } else if (row.status === "processing" && row.status_checks < 4) {
        await checkLater(message);
      } else {
        await store.transition(row, "failed", { message });
      }
    }
  }

  return async () => { clearInterval(timer); await active; };
}
