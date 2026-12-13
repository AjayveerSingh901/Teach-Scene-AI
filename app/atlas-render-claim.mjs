// @ts-check
export class MissingRenderClaim extends Error {}

/**
 * @param {import('mongodb').Collection<import('./atlas-workspace.js').AtlasProjectHead>} projects
 * @param {string} projectId
 * @param {string} jobId
 * @param {import('mongodb').ClientSession} session
 */
export async function markProjectRendering(projects, projectId, jobId, session) {
  const result = await projects.updateOne(
    { _id: projectId, activeRenderId: jobId },
    { $set: { displayStage: 'rendering' } },
    { session },
  );
  // Browser narration already displays "rendering" before the MP4 worker takes over.
  if (!result.matchedCount) throw new MissingRenderClaim('Queued render is missing its project claim.');
}
