// Only loopback Studio may implicitly use local files.
export function storageConfig(env: NodeJS.ProcessEnv = process.env) {
  const hosted = Boolean(env.TEACHSCENE_PUBLIC_ORIGIN?.trim());
  const storage = env.TEACHSCENE_STORAGE ?? "sqlite";
  const bucket = env.TEACHSCENE_S3_BUCKET?.trim();
  if (hosted && storage !== "atlas") {
    throw new Error("Hosted Studio requires TEACHSCENE_STORAGE=atlas.");
  }
  if (storage !== "sqlite" && storage !== "atlas") {
    throw new Error("TEACHSCENE_STORAGE must be sqlite or atlas.");
  }
  if (hosted && !bucket) {
    throw new Error("Hosted Studio requires TEACHSCENE_S3_BUCKET for persistent video storage.");
  }
  return { storage, bucket };
}
