# TeachScene AI roadmap

Reviewed 15 December 2026. See [status](PROJECT-STATUS.md) for the next action and [decisions](ARCHITECTURE-DECISIONS.md) for rationale.

## V1 implemented in main

- Sign-up, private projects, planning history, dictation controls and reusable teaching formats.
- Gemini storyboard generation and revision, visual lessons, narrator choice and version-specific approval.
- Browser Kokoro narration and illustrated MP4 export, automatic captions, recovery, verification and private versioned S3 delivery.
- Video preview, download, social caption drafting, Instagram connection, reviewed publishing and reposting, and history-only removal.

## V1 checks still open

Confirm the bucket region, s3:GetBucketVersioning permission and enabled versioning before deployment. Check the deployed revision, readiness response, Atlas persistence and versioned S3 playback after a restart. Then check that an active planning request blocks deletion of a disposable project. Verify that a real Gemini lesson starting with “Deposit twenty-five coins” after an introduction shows the same balance in review and export.

Follow the [hosted verification checklist](PROJECT-STATUS.md#follow-up-checks) after the Idea panel check. Record browser, release, results and simulated providers. Test mobile and background behavior separately.

### Repeatable export quality checks

1. **Establish a baseline.** Use an existing approved illustrated solar eclipse lesson and a contrasting moving scene such as the hydraulic lift. Use disposable copies or fixtures. Record the scene IDs, cue times, voice, duration and a reference local server export. Reuse the same audio for comparison.
2. **Test a short scene first.** Evaluate Remotion Web Renderer and WebCodecs. Check package compatibility, licensing, supported audio components, fonts, CSS and SVG effects. Check the device can actually encode the target MP4 before committing to a full run.
3. **Render a full lesson.** Target 60–120 seconds, 1080 × 1920, 30 fps, H.264 video and AAC audio. Compare a 720 × 1280 run for performance. A smaller test file does not establish 1080p support.
4. **Inspect the result.** Verify codecs, dimensions, duration, both tracks, seeking and playback. Compare first, middle and final frames and scene boundaries. Check moving objects, labels, shadow alignment, caption wrapping and narration sync. Watch for drift near the end.
5. **Measure and break it.** Record browser, OS, hardware, memory where measurable, first and cached load time, export time, file size and errors. Start on desktop Chrome. Test mobile and other browsers separately. Exercise cancellation, refresh, tab suspension and unsupported codecs. Preserve the storyboard and previous MP4 after failure.

## V1.1 currency support

V1 validates whole-coin examples. Verify the shared narration catalog in hosted Studio by correcting a flagged legacy scene and exporting the revised version. Currency support is deferred to v1.1. Define units, precision, rounding and matching narration and labels before supporting monetary examples.

## V2 scheduled publishing

Design time zones, rescheduling, cancellation, restart recovery and duplicate prevention. Keep manual publishing available. Scheduling is deferred.

## V2 hybrid rendering

Retain browser export and add a separate cloud worker for devices that cannot export reliably or creators who need background completion. Keep the public API independent of heavy video work. Reuse the queue, Docker bundle, job ownership and private storage where compatible.

Decide later how to select the worker, handle narration after a tab closes, cap concurrency, communicate cost and avoid duplicate exports if a browser reconnects. Benchmark the same lesson on both paths. Automatic fallback, paid plans, credit limits and a hosting provider are open decisions.

## Proposals awaiting a decision

Additional social platforms, analytics and monetization are suggestions only. Discuss scope, user value and cost with the owner before implementation.
