import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

const scopes = ["instagram_business_basic", "instagram_business_content_publish"];
export const instagramCallback = "/integrations/instagram/callback";
export const instagramMedia = "/integrations/instagram/media/";

export function instagramConfig() {
  const { INSTAGRAM_APP_ID: appId, INSTAGRAM_APP_SECRET: secret, INSTAGRAM_GRAPH_VERSION: version,
    INSTAGRAM_LOGIN_CONFIGURATION_ID: configurationId,
    TEACHSCENE_INSTAGRAM_PUBLIC_ORIGIN: publicOrigin, TEACHSCENE_INSTAGRAM_TOKEN_KEY: hex } = process.env;
  if (!appId || !/^\d+$/.test(appId) || !secret || !version || !/^v\d+\.0$/.test(version) ||
      (configurationId !== undefined && !/^\d+$/.test(configurationId)) ||
      !publicOrigin || !hex || !/^[a-f0-9]{64}$/i.test(hex)) return null;
  let origin: URL;
  try { origin = new URL(publicOrigin); } catch { return null; }
  if (origin.protocol !== "https:" || origin.href !== origin.origin + "/") return null;
  return { appId, secret, version, configurationId, publicOrigin: origin.origin, key: Buffer.from(hex, "hex") };
}

type Config = NonNullable<ReturnType<typeof instagramConfig>>;

export class InstagramError extends Error {
  constructor(public providerCode?: number) { super("Instagram could not complete the request."); }
}

export function instagramProvider(config: Config) {
  const redirectUri = config.publicOrigin + instagramCallback;
  const graphOrigin = config.configurationId ? "https://graph.facebook.com" : "https://graph.instagram.com";
  const tokenPrefix = config.configurationId ? `unified:${config.appId}:${config.configurationId}:` : "";

  async function request(url: string | URL, options: RequestInit = {}) {
    const response = await fetch(url, { ...options, redirect: "error", signal: AbortSignal.timeout(15_000) });
    const data = await response.json();
    if (!response.ok || data.error) throw new InstagramError(data.error?.code);
    return data;
  }

  function graph(path: string, token: string, params?: Record<string, string>, post = false) {
    const url = new URL(`${graphOrigin}/${config.version}/${path}`);
    const headers = { Authorization: `Bearer ${token}` };
    if (post) return request(url, { method: "POST", headers, body: new URLSearchParams(params) });
    url.search = new URLSearchParams(params).toString();
    return request(url, { headers });
  }

  function authorizationUrl(state: string) {
    if (config.configurationId) {
      const url = new URL("https://www.facebook.com/dialog/oauth");
      url.search = new URLSearchParams({ client_id: config.appId, config_id: config.configurationId,
        redirect_uri: redirectUri, response_type: "code", prompt: "login", state }).toString();
      return url.toString();
    }
    const url = new URL("https://www.instagram.com/oauth/authorize");
    url.search = new URLSearchParams({ client_id: config.appId, redirect_uri: redirectUri, response_type: "code", scope: scopes.join(","), state }).toString();
    return url.toString();
  }

  function numericId(value: unknown) {
    if (typeof value !== "string" || !/^\d{1,32}$/.test(value)) throw new InstagramError();
    return value;
  }

  function username(value: unknown) {
    if (typeof value !== "string" || !/^[a-z0-9._]{1,30}$/i.test(value)) throw new InstagramError();
    return value;
  }

  async function exchangeUnified(code: string) {
    const url = new URL(`${graphOrigin}/${config.version}/oauth/access_token`);
    url.search = new URLSearchParams({ client_id: config.appId, client_secret: config.secret,
      redirect_uri: redirectUri, code }).toString();
    const token = await request(url);
    if (typeof token.access_token !== "string" || !token.access_token) throw new InstagramError();
    const expiresIn: unknown = token.expires_in;
    if (expiresIn !== undefined && (typeof expiresIn !== "number" || !Number.isSafeInteger(expiresIn) || expiresIn < 0)) {
      throw new InstagramError();
    }
    const accounts = await graph("me/assigned_instagram_accounts", token.access_token, { fields: "id,username", limit: "2" });
    if (!Array.isArray(accounts.data) || accounts.data.length !== 1 || accounts.paging?.next) throw new InstagramError();
    const [account] = accounts.data;
    const expiresAt = expiresIn ? Date.now() + expiresIn * 1000 : Number.MAX_SAFE_INTEGER;
    if (!Number.isSafeInteger(expiresAt)) throw new InstagramError();
    return { id: numericId(account?.id), username: username(account?.username), token: token.access_token as string, expiresAt };
  }

  async function exchange(code: string) {
    if (config.configurationId) return exchangeUnified(code);
    const form = new FormData();
    for (const [key, value] of Object.entries({ client_id: config.appId, client_secret: config.secret,
      redirect_uri: redirectUri, grant_type: "authorization_code", code })) form.set(key, value);
    const authorization = await request("https://api.instagram.com/oauth/access_token", { method: "POST", body: form });
    const granted = authorization.data?.[0] ?? authorization;
    const permissions = typeof granted.permissions === "string" ? granted.permissions.split(/[\s,]+/) : granted.permissions;
    if (!Array.isArray(permissions) || !scopes.every(scope => permissions.includes(scope)) ||
        typeof granted.access_token !== "string" || !granted.access_token) throw new InstagramError();
    const url = new URL("https://graph.instagram.com/access_token");
    url.search = new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: config.secret,
      access_token: granted.access_token }).toString();
    const token = await request(url);
    if (typeof token.access_token !== "string" || !token.access_token ||
        typeof token.expires_in !== "number" || !Number.isFinite(token.expires_in) || token.expires_in <= 0) throw new InstagramError();
    const profile = await graph("me", token.access_token, { fields: "user_id,username" });
    return { id: numericId(profile.user_id ?? profile.id), username: username(profile.username),
      token: token.access_token as string, expiresAt: Date.now() + token.expires_in * 1000 };
  }

  async function createContainer(account: string, token: string, videoUrl: string, caption: string) {
    return numericId((await graph(account + "/media", token, { media_type: "REELS", video_url: videoUrl, caption, is_ai_generated: "true" }, true)).id);
  }

  async function publish(account: string, token: string, container: string) {
    return numericId((await graph(account + "/media_publish", token, { creation_id: container }, true)).id);
  }

  async function containerStatus(id: string, token: string) {
    return (await graph(id, token, { fields: "status_code" })).status_code as unknown;
  }

  async function permalink(id: string, token: string) {
    const value: unknown = (await graph(id, token, { fields: "permalink" })).permalink;
    if (typeof value !== "string") return null;
    try {
      const url = new URL(value);
      return url.protocol === "https:" && ["www.instagram.com", "instagram.com"].includes(url.hostname) &&
        !url.username && !url.password && !url.port && /^\/(reel|p)\/[A-Za-z0-9_-]+\/?$/.test(url.pathname) ? url.origin + url.pathname : null;
    } catch { return null; }
  }

  function encrypt(token: string, owner: string, account: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", config.key, iv);
    cipher.setAAD(Buffer.from(tokenPrefix + owner + ":" + account));
    const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
    return tokenPrefix + Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64url");
  }

  function acceptsConnection(value: string) {
    return tokenPrefix ? value.startsWith(tokenPrefix) : !value.includes(":");
  }

  function decrypt(value: string, owner: string, account: string) {
    if (!acceptsConnection(value)) throw new InstagramError(190);
    const ciphertext = Buffer.from(value.slice(tokenPrefix.length), "base64url");
    const decipher = createDecipheriv("aes-256-gcm", config.key, ciphertext.subarray(0, 12));
    decipher.setAAD(Buffer.from(tokenPrefix + owner + ":" + account));
    decipher.setAuthTag(ciphertext.subarray(12, 28));
    return Buffer.concat([decipher.update(ciphertext.subarray(28)), decipher.final()]).toString("utf8");
  }

  function mediaSignature(id: string, expires: number) {
    return createHmac("sha256", config.key).update(`instagram-media:${id}:${expires}`).digest("hex");
  }

  return { authorizationUrl, exchange, createContainer, publish, containerStatus, permalink, encrypt, decrypt, acceptsConnection, mediaSignature };
}
