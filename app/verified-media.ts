import { createHash } from "node:crypto";
import { open, realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { projectIdPattern } from "./project-types.js";

export function videoVerifier(mediaRoot: string) {
  const verifiedFiles = new Map<string, string>();
  async function openVerifiedVideo(id: string, fileKey: string, bytes: number, sha256: string) {
    const parts = fileKey.split("/");
    if (parts.length !== 3 || !projectIdPattern.test(parts[0]) ||
        !projectIdPattern.test(parts[1]) || parts[2] !== "video.mp4") {
      throw new Error("Invalid media file key.");
    }

    const root = await realpath(mediaRoot);
    const path = await realpath(resolve(root, ...parts));
    const withinRoot = relative(root, path);
    if (!withinRoot || withinRoot === ".." || withinRoot.startsWith(`..${sep}`) || isAbsolute(withinRoot)) {
      throw new Error("Media file is outside the configured directory.");
    }

    const file = await open(path, "r");
    try {
      const identity = async () => {
        const stats = await file.stat({ bigint: true });
        if (!stats.isFile() || stats.size !== BigInt(bytes)) throw new Error("Media file size changed.");
        return `${path}:${stats.dev}:${stats.ino}:${stats.mtimeNs}:${stats.ctimeNs}:${sha256}`;
      };
      const fingerprint = await identity();
      if (verifiedFiles.get(id) !== fingerprint) {
        const hash = createHash("sha256");
        for await (const chunk of file.createReadStream({ start: 0, autoClose: false })) hash.update(chunk);
        if (hash.digest("hex") !== sha256 || fingerprint !== await identity()) throw new Error("Media file verification failed.");
        if (verifiedFiles.size >= 32) verifiedFiles.clear();
        verifiedFiles.set(id, fingerprint);
      }
      return file;
    } catch (error) {
      await file.close();
      throw error;
    }
  }
  return openVerifiedVideo;
}
