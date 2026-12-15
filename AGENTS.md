# TeachScene AI development

## Start a session

1. Read the [AI handover](doc/AI-HANDOVER.md) and [project status](doc/PROJECT-STATUS.md). Identify the current task, release evidence and verification gaps. Check the current user request before acting. A roadmap item is not permission to implement or deploy it.
2. Check the repository, branch, recent commits and working tree. Preserve unrelated edits and existing test projects, videos and approved designs.
3. Read the relevant [decisions](doc/ARCHITECTURE-DECISIONS.md), [roadmap](doc/ROADMAP.md) and linked design documents. Trace the current code. Older historical instructions may have been superseded. Report discrepancies and update stale guidance when appropriate.

## Work and verify

Focused checks include [SQLite planning and deletion](prototype/planning-deletion.test.mjs), [Atlas planning and formats](scripts/check-atlas-ideas.mjs), [coin lessons](prototype/lesson-motion.test.mjs) and [bridge measurements](prototype/bridge-measurements.test.mjs). The Atlas script uses a disposable local MongoDB replica set and simulated Gemini.

- Build one feature at a time. Start locally with isolated data. Distinguish SQLite, local Atlas mode and the live public deployment. Keep private credentials and user content out of Git, logs and handovers.
- For code changes run `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd test` and focused checks for the affected flow. For rendering changes inspect the actual video, audio and captions. Record any skipped or blocked checks.
- For documentation changes validate paths, links, Git eligibility and `git diff --check`. Avoid changing runtime behavior during a documentation task.
- Update [project status](doc/PROJECT-STATUS.md) in the same change as each feature or code change. Keep the summary short. Append dated evidence to [history](doc/DEVELOPMENT-HISTORY.md) with changed files, environment, tests, limitations and the next action. Update decisions and roadmap when direction changes.
- Keep local verification, a GitHub push, a live deployment and a successful production workflow distinct. Commit, push, deploy or publish only within the owner’s authorization. A push to main can trigger production deployment.

## Hand off

State what changed, where it lives, what was verified and what remains open. Leave a single actionable next task. When the workflow changes, update the handover and relevant technical guide. Label owner reports, simulated checks and live results separately. A new model should be able to resume from the repository without prior chat access.
