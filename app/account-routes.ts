import type { IncomingMessage, ServerResponse } from "node:http";
import { sessionCookie, type Accounts } from "./accounts.js";
import { projectIdPattern } from "./project-types.js";

const maxFormBytes = 8192;

const projectPrefix = "/projects/";

function returnPath(value: string | null | undefined) {
  return value?.startsWith(projectPrefix) && projectIdPattern.test(value.slice(projectPrefix.length)) ? value : "/studio";
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}

export function redirect(response: ServerResponse, location: string) {
  response.writeHead(303, { Location: location });
  response.end();
}

async function formBody(request: IncomingMessage) {
  if (request.headers["content-type"]?.split(";", 1)[0].trim().toLowerCase() !== "application/x-www-form-urlencoded") {
    request.resume();
    return;
  }
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > maxFormBytes) {
      request.resume();
      return;
    }
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
}

export function accountApi(accounts: Accounts, signIn: string, signUp: string,
    owns: (projectId: string, accountId: string) => boolean | Promise<boolean>) {
  return async (request: IncomingMessage, response: ServerResponse, url: URL) => {
    const signingUp = url.pathname === "/sign-up";
    const signingOut = url.pathname === "/sign-out";
    let next = returnPath(url.searchParams.get("next"));
    let email = "";

    async function openWorkspace(accountId: string) {
      const destination = next.startsWith(projectPrefix) && await owns(next.slice(projectPrefix.length), accountId)
        ? next : "/studio";
      return redirect(response, destination);
    }

    function page(status: number, error = "") {
      const message = error ? `<p class="account-error" tabindex="-1" role="alert">${escapeHtml(error)}</p>` : "";
      const nextQuery = next === "/studio" ? "" : `?next=${encodeURIComponent(next)}`;
      const values: Record<string, string> = { error: message, next, email: escapeHtml(email), "next-query": nextQuery };
      const html = (signingUp ? signUp : signIn).replace(/<!--auth-(error|next|email|next-query)-->/g, (_, key: string) => values[key]);
      response.writeHead(status, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      });
      response.end(request.method === "HEAD" ? undefined : html);
    }

    if (!signingOut && (request.method === "GET" || request.method === "HEAD")) {
      const accountId = await accounts.userId(request.headers.cookie);
      if (accountId) return openWorkspace(accountId);
      return page(200);
    }
    if (request.method !== "POST") {
      request.resume();
      response.writeHead(405, { Allow: signingOut ? "POST" : "GET, HEAD, POST" });
      return response.end();
    }
    if (request.headers.origin !== url.origin) {
      request.resume();
      response.writeHead(403);
      return response.end();
    }
    if (signingOut) {
      request.resume();
      await accounts.revoke(request.headers.cookie);
      response.setHeader("Set-Cookie", sessionCookie("", 0, url.protocol === "https:"));
      return redirect(response, url.searchParams.get("next") === "/" ? "/" : "/sign-in");
    }

    const form = await formBody(request);
    if (!form) return page(400, "The form could not be read. Try again.");
    next = returnPath(form.get("next"));
    email = (form.get("email") ?? "").trim().toLowerCase().slice(0, 255);
    const password = form.get("password") ?? "";
    if (email.length > 254 || !/^[a-z0-9.!#$%&'*+/=?^_{}|~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(email)) {
      return page(422, "Enter a valid email address.");
    }
    const length = [...password].length;
    if (!length || length > 128 || (signingUp && length < 15)) {
      return page(422, signingUp ? "Use a password between 15 and 128 characters." : "Enter your password.");
    }
    if (signingUp && password !== form.get("confirmPassword")) {
      return page(422, "Your passwords don’t match.");
    }

    const login = await accounts.authenticate(signingUp, email, password, request.headers.cookie);
    if (login.kind === "limited") {
      response.setHeader("Retry-After", "600");
      return page(429, "Too many attempts. Wait a few minutes and try again.");
    }
    if (login.kind === "duplicate") return page(409, "Couldn’t create that account. If you already registered, sign in.");
    if (login.kind === "invalid") return page(401, "Email or password is incorrect.");
    response.setHeader("Set-Cookie", sessionCookie(login.token, undefined, url.protocol === "https:"));
    return openWorkspace(login.accountId);
  };
}
