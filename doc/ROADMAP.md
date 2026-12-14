# TeachScene AI roadmap

Agreed direction as of 14 December 2026. See [current status](PROJECT-STATUS.md) for what actually shipped and [decisions](ARCHITECTURE-DECISIONS.md) for context.

## V1 browser export

**Local prototype tested.** Desktop Chrome exported both illustrated fixtures at both resolutions with prepared speech. Review [results](DEVELOPMENT-HISTORY.md) and [try the prototype](../README.md#local-browser-export-prototype) for comparison. The [opt-in local Studio integration](../README.md#browser-rendering-in-local-studio) passed the SQLite workflow with local Kokoro. Users accept keeping the tab open. Other devices and combined browser speech and video remain open.

### Test plan

1. **Establish a baseline.** Use an existing approved illustrated solar eclipse lesson and a contrasting moving scene such as the hydraulic lift. Use disposable copies or fixtures. Record the scene IDs, cue times, voice, duration and a reference local server export. Reuse the same audio for comparison.
2. **Test a short scene first.** Evaluate Remotion Web Renderer and WebCodecs. Check package compatibility, licensing, supported audio components, fonts, CSS and SVG effects. Check the device can actually encode the target MP4 before committing to a full run.
3. **Render a full lesson.** Target 60–120 seconds, 1080 × 1920, 30 fps, H.264 video and AAC audio. Compare a 720 × 1280 run for performance. A smaller test file does not establish 1080p support.
4. **Inspect the result.** Verify codecs, dimensions, duration, both tracks, seeking and playback. Compare first, middle and final frames and scene boundaries. Check moving objects, labels, shadow alignment, caption wrapping and narration sync. Watch for drift near the end.
5. **Measure and break it.** Record browser, OS, hardware, memory where measurable, first and cached load time, export time, file size and errors. Start on desktop Chrome. Test mobile and other browsers separately. Exercise cancellation, refresh, tab suspension and unsupported codecs. Preserve the storyboard and previous MP4 after failure.

**Decision point.** Bring the measured results back for review before changing production. A successful prototype produces a playable, synchronized illustrated MP4 on the tested device without invoking the server renderer. If it fails, record the exact blocker and preserve the existing server implementation.

## V1 production integration

Local SQLite passed the desktop Chrome flow. Local Atlas produced a playable browser-narrated export. Confirm final workflow assertions and hosted upload and delivery before rollout. The hosted transfer requires a single Studio process. Test the public proxy and private S3 delivery before release.

- Keep the existing Idea → Storyboard → Video → Share flow. Explain the open-tab requirement before rendering. Show capability errors and recovery actions. Avoid promising background completion.
- Keep account ownership, approved storyboard version, narrator and attempt bound to the job. Avoid racing the browser against the current Atlas worker. Keep private media isolated across projects.
- Design a limited upload path. Treat browser files as untrusted. Check size, duration, codecs, checksum and object version on the server before marking a version ready. Do not expose AWS credentials. Test interrupted uploads, duplicate completion, cancellation and cleanup.
- Check playback, download and sharing all select the verified version after refresh. Test cross-account denial. Confirm public performance and storage persistence before signing off.

## Publishing

After public export works, verify Instagram connection, callback, reconnection, draft recovery and a controlled Reel on an authorized account. Confirm the selected MP4 and caption with the owner before publishing. In V2, design scheduling, time zones, rescheduling, cancellation and restart-safe duplicate prevention.

## V2 hybrid rendering

Retain browser export and add a separate cloud worker for devices that cannot export reliably or creators who need background completion. Keep the public API independent of heavy video work. Reuse the queue, Docker bundle, job ownership and private storage where compatible.

Decide later how to select the worker, handle narration after a tab closes, cap concurrency, communicate cost and avoid duplicate exports if a browser reconnects. Benchmark the same lesson on both paths. Automatic fallback, paid plans, credit limits and a hosting provider are open decisions.
