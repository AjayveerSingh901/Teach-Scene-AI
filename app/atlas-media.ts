import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { constants, createReadStream } from "node:fs";
import { copyFile, mkdir, rm, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { RenderWorkerReport } from "./render-store.js";

export function atlasMedia() {
  const root = resolve(process.env.TEACHSCENE_MEDIA_DIR ??
    join(process.env.LOCALAPPDATA ?? join(homedir(), ".local", "share"), "TeachSceneAI", "atlas-media"));
  const bucket = process.env.TEACHSCENE_S3_BUCKET?.trim();
  const s3 = bucket ? new S3Client({}) : undefined;
  const key = (fileKey: string) => "teachscene/video/" + fileKey;
  const checksum = (sha256: string) => Buffer.from(sha256, "hex").toString("base64");

  async function save(path: string, fileKey: string, info: NonNullable<RenderWorkerReport["ready"]>, signal: AbortSignal) {
    if ((await stat(path)).size !== info.bytes) throw new Error("Incomplete render output.");
    signal.throwIfAborted();
    if (s3 && bucket) {
      const body = createReadStream(path);
      try {
        const object = await s3.send(new PutObjectCommand({
          Bucket: bucket, Key: key(fileKey), Body: body, ContentLength: info.bytes, ContentType: "video/mp4",
          ChecksumSHA256: checksum(info.sha256), IfNoneMatch: "*", CacheControl: "private, no-store",
        }), { abortSignal: signal });
        return { storage: "s3" as const, versionId: object.VersionId };
      } finally {
        body.destroy();
      }
    }
    const destination = join(root, fileKey);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(path, destination, constants.COPYFILE_EXCL);
    return { storage: "disk" as const, versionId: undefined };
  }

  async function remove(fileKey: string, versionId?: string) {
    if (s3 && bucket) {
      await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key(fileKey), VersionId: versionId }));
    } else {
      await rm(join(root, fileKey), { force: true });
    }
  }

  async function verifyRemote(fileKey: string, bytes: number, sha256: string, signal: AbortSignal, versionId?: string) {
    if (!s3 || !bucket) throw new Error("Configure the bucket that holds this MP4.");
    const object = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key(fileKey), VersionId: versionId, ChecksumMode: "ENABLED" }),
      { abortSignal: signal });
    if (versionId !== undefined && object.VersionId !== versionId) throw new Error("Unexpected MP4 version.");
    if (object.ContentLength !== bytes || object.ChecksumSHA256 !== checksum(sha256)) throw new Error("The stored MP4 changed.");
    return object.VersionId;
  }

  async function link(fileKey: string, disposition: string, versionId: string) {
    if (!s3 || !bucket) throw new Error("Configure the bucket that holds this MP4.");
    return getSignedUrl(s3, new GetObjectCommand({
      Bucket: bucket, Key: key(fileKey), VersionId: versionId, ResponseContentType: "video/mp4", ResponseContentDisposition: disposition,
    }), { expiresIn: 900 });
  }

  return { root, save, remove, verifyRemote, link, close: () => s3?.destroy() };
}
