export function videoScreenHref(projectId: string, screen: "video" | "share" | "previous", videoId: string) {
  const project = "/projects/" + encodeURIComponent(projectId);
  if (!videoId) return project;
  const params = new URLSearchParams({ [screen === "previous" ? "video" : screen]: videoId });
  if (screen === "previous") params.set("previous", "1");
  return project + "?" + params;
}
