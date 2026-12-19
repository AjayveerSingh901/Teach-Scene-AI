export type InstagramConnection = { id: string; username: string; reconnect: boolean };
export type InstagramPost = {
  id: string;
  destinationId: string;
  destination: string;
  caption: string;
  status: "queued" | "preparing" | "processing" | "publishing" | "checking" | "published" | "failed";
  linkRetryAt?: number;
  permalink: string | null;
  message: string | null;
  createdAt: string;
};
export type InstagramSharing = {
  configured: boolean;
  connection: InstagramConnection | null;
  latestPublishedId: string | null;
  posts: InstagramPost[];
};
