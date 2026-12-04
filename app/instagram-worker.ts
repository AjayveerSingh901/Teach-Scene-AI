import type { openProjects } from "./projects.js";
import { instagramCheckInterval } from "./instagram-store.js";
import { InstagramError, instagramMedia, type instagramConfig, type instagramProvider } from "./instagram-provider.js";

export function startInstagramWorker(workspace: ReturnType<typeof openProjects>,
  config: NonNullable<ReturnType<typeof instagramConfig>>, provider: ReturnType<typeof instagramProvider>) {
  const store = workspace.instagram;
  let active: Promise<void> | undefined;
  const timer = setInterval(() => {
    if (active) return;
    active = tick().catch(() => console.error("The Instagram worker could not update its queue."))
      .finally(() => { active = undefined; });
  }, 1000);

  async function tick() {
    const row = store.claimNext();
    if (row) await processPost(row);
  }

  async function processPost(row: NonNullable<ReturnType<typeof store.claimNext>>) {
    const video = workspace.renders.getVideo(row.video_id)?.video;
    const checking = row.status === "checking";

    function checkLater(message?: string) {
      const checks = row.status_checks + 1;
      const now = Date.now();
      store.transition(row, checking ? "checking" : "processing", {
        checks, checkedAt: now, next: checks < 5 ? now + instagramCheckInterval : undefined, message,
      });
    }

    if (!video || !workspace.owns(video.projectId, row.owner_id)) {
      store.transition(row, checking ? "checking" : "failed", { message: "The original project is unavailable." });
      return;
    }
    const connection = store.getConnection(row.owner_id);
    if (!connection || connection.destination_id !== row.destination_id || connection.expires_at_ms <= Date.now()) {
      store.transition(row, checking ? "checking" : "failed", {
        message: "Reconnect the Instagram account selected for this post.",
      });
      return;
    }

    let committed = false;
    try {
      const token = provider.decrypt(connection.token_cipher, row.owner_id, row.destination_id);
      if (row.status === "preparing") {
        if (row.media_until_ms <= Date.now()) {
          store.transition(row, "failed", { message: "The video transfer link expired. Review the video and try again." });
          return;
        }
        const transfer = config.publicOrigin + instagramMedia + row.id + "/" + provider.mediaSignature(row.id, row.media_until_ms);
        const container = await provider.createContainer(row.destination_id, token, transfer, row.caption);
        store.transition(row, "processing", { container, next: Date.now() + instagramCheckInterval });
        return;
      }
      if (!row.container_id) {
        store.transition(row, checking ? "checking" : "failed", { message: "The Instagram media container is unavailable." });
        return;
      }
      const status = await provider.containerStatus(row.container_id, token);
      if (status === "PUBLISHED") {
        store.transition(row, "published", { message: "Instagram confirmed publication." });
      } else if (status === "ERROR" || status === "EXPIRED") {
        store.transition(row, "failed", { message: "Instagram could not publish this video. Check the export and try again." });
      } else if (!checking && status === "FINISHED") {
        const current = store.getConnection(row.owner_id);
        if (!workspace.owns(video.projectId, row.owner_id) || current?.destination_id !== row.destination_id ||
            current.token_cipher !== connection.token_cipher || current.expires_at_ms <= Date.now()) {
          store.transition(row, "failed", { message: "The project or Instagram connection changed. Review and try again." });
          return;
        }
        if (!store.commitPublication(row, connection.token_cipher)) return;
        committed = true;
        const published = await provider.publish(row.destination_id, token, row.container_id);
        const url = await provider.permalink(published, token).catch(() => null);
        store.transition(row, "published", { url });
      } else if (!checking && row.status_checks >= 4) {
        store.transition(row, "failed", { message: "Instagram did not finish processing this video in time. Review and try again." });
      } else {
        checkLater(checking ? "Instagram has not confirmed publication yet." : undefined);
      }
    } catch (error) {
      const message = "Instagram could not complete the request.";
      if (error instanceof InstagramError && error.providerCode === 190) {
        store.expireConnection(row.owner_id, connection.token_cipher);
        store.transition(row, checking ? "checking" : "failed", {
          message: checking ? "Reconnect the original Instagram account to check this post."
            : "Instagram rejected the connection. Reconnect this account, then review and publish again.",
        });
      } else if (committed) {
        store.transition(row, "checking", { checks: 0, next: Date.now() + instagramCheckInterval,
          message: "Checking whether Instagram published the original request." });
      } else if (checking) {
        checkLater(message);
      } else if (row.status === "processing" && row.status_checks < 4) {
        checkLater(message);
      } else {
        store.transition(row, "failed", { message });
      }
    }
  }

  return async () => { clearInterval(timer); await active; };
}
