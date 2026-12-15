# TeachScene AI development

## Start a session

1. The owner keeps `doc/` local and outside Git. Never stage its contents. If available, read the `doc/AI-HANDOVER.md` and `doc/PROJECT-STATUS.md`. Identify the current task, release evidence and verification gaps. Check the current user request before acting. A roadmap item is not permission to implement or deploy it.
2. Check the repository, branch, recent commits and working tree. Preserve unrelated edits and existing test projects, videos and approved designs.
3. When local documentation is available, read the relevant `doc/ARCHITECTURE-DECISIONS.md`, `doc/ROADMAP.md` and linked design documents. Trace the current code. Older historical instructions may have been superseded. Report discrepancies and update stale guidance when appropriate.

## Work and verify

- Build one feature at a time. Start locally with isolated data. Distinguish SQLite, local Atlas mode and the live public deployment. Keep private credentials and user content out of Git, logs and handovers.
- For code changes run `npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd test` and focused checks for the affected flow. For rendering changes inspect the actual video, audio and captions. Record any skipped or blocked checks.
- For documentation changes validate paths, links, Git eligibility and `git diff --check`. Avoid changing runtime behavior during a documentation task.
- When the local folder is present, update `doc/PROJECT-STATUS.md` in the same change as each feature or code change. Keep the summary short. Append dated evidence to `doc/DEVELOPMENT-HISTORY.md` with changed files, environment, tests, limitations and the next action. Update decisions and roadmap when direction changes.
- Keep local verification, a GitHub push, a live deployment and a successful production workflow distinct. Commit, push, deploy or publish only within the owner’s authorization. A push to main can trigger production deployment.

## Hand off

State what changed, where it lives, what was verified and what remains open. Leave a single actionable next task. When local documentation is available and the workflow changes, update the handover and relevant technical guide. Label owner reports, simulated checks and live results separately. A new model should be able to resume from the repository without prior chat access.
