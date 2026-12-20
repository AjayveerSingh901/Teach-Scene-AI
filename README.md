# TeachScene AI

TeachScene AI turns a topic into a narrated vertical explainer with synchronized motion graphics and captions. Start with the [AI handover](doc/AI-HANDOVER.md), [current status](doc/PROJECT-STATUS.md), [roadmap](doc/ROADMAP.md) and [development instructions](AGENTS.md). The standalone circuit proof is separate from the public Studio.

## Hosted creator workflow

Sign in and open My Videos. In Idea, enter a topic, optionally plan or reuse a format, then create a storyboard. Review the scenes, request revisions if needed and approve one version with a narrator. Keep the browser open during narration, illustrated video encoding and upload. After verification, preview the selected version and continue to Share. Review the account, MP4 and post caption before confirming an Instagram Reel.

See [current architecture](doc/SYSTEM-DESIGN.md), [API routes](doc/API-DESIGN.md) and [Atlas collections](doc/DATABASE-DESIGN.md). Check the deployed commit separately from GitHub main.

## Run the local studio

While **Help me plan** is queued or running, wait for it to finish before deleting the project. This applies to SQLite and Atlas.

For a compound-interest example, try “Start with twenty five coins. Deposit five coins.” Review the opening balance of 25 and the new balance of 30. Studio uses an account diagram for zero or more than 14 coins. Check amounts and narration before approval, especially for unfamiliar wording.

Use Node.js 22.13 or later. Install dependencies, build the app, and start the local server.

```powershell
npm ci
npm run dev
```

Open the [TeachScene AI homepage](http://127.0.0.1:3000) to try the demos. Select **Create an explainer** to make a local account or **Sign in** to return to [My videos](http://127.0.0.1:3000/studio). Choose **New video** to create a private draft. Projects are saved in SQLite at `%LOCALAPPDATA%/TeachSceneAI/data/teachscene.sqlite` by default. Set `TEACHSCENE_DB_PATH` before startup to use a different database file. Stop and rerun `npm run dev` after changing source. Use `npm run typecheck` to check the application code and `npm test` to run the prototype tests.

If port 3000 is already in use, stop the previous studio from the terminal that started it with **Ctrl+C**. To keep that process running, use a different port from PowerShell:

```powershell
$env:TEACHSCENE_PORT = '3001'
npm.cmd run dev
```

Open the URL printed by the server. Use `npm.cmd` if PowerShell blocks the `npm.ps1` launcher.

### Configure the Node server behind an HTTPS proxy

Set TEACHSCENE_PUBLIC_ORIGIN on the Node host to the public HTTPS origin, such as https://teachscene-ai.vercel.app. Hosted mode listens on 0.0.0.0 and uses the hosting provider's PORT when set. If the proxy sends the backend's hostname as the Host header, set TEACHSCENE_UPSTREAM_HOST to that hostname, with the port if the proxy includes it. The app compares writes against the configured public origin and issues Secure session cookies. Leave TEACHSCENE_PUBLIC_ORIGIN unset to use the local loopback server.

Hosted Studio requires `TEACHSCENE_STORAGE=atlas`, `MONGODB_URI`, `MONGODB_DATABASE` and a nonblank `TEACHSCENE_S3_BUCKET`. Public mode rejects SQLite and missing bucket configuration before listening. Configure a private versioned bucket and keep the AWS credentials on the server. Set `AWS_REGION` to the bucket region or provide the region through an AWS profile. The AWS SDK must resolve credentials with `s3:GetBucketVersioning` on the bucket. Studio sends a signed read-only request at startup and requires versioning to be enabled. Confirm object write, read and cleanup permissions with a real test export.

Use `GET /api/v1/health` or `GET /api/v1/ready` for deployment readiness. Both return 503 while starting or if a dependency check fails. Atlas gets a two-second timeout. If configured, S3 gets four seconds to check bucket versioning. Concurrent probes share one in-flight S3 check. Use `/api/v1/live` only for process liveness. All three accept HEAD.

After building, run `node scripts/check-readiness.mjs` for isolated HTTP checks. Run `node scripts/check-atlas-ideas.mjs --chrome --readiness` with local mongod and Chrome for the queue handoff, snapshot consistency, paginated library and simulated S3 outage checks. Add `--export` to use the same disposable replica set with the cached Kokoro assets for a full local export.

### Recover projects created before accounts

Start the updated app with the SQLite workspace that contains your old projects and create or sign in to the local account you want to own them. From the repository, run the command below with that account’s email.

```powershell
npm.cmd run recover-local-projects -- --email "your-account@example.com"
```

If the studio uses a custom `TEACHSCENE_DB_PATH`, use the same setting in the recovery terminal. Refresh **My Videos** after the command. It assigns all unowned projects in that workspace to the specified account and preserves their existing project links, storyboards, and media references. It leaves already assigned projects with their current owners.

### Generate and revise a storyboard

Enter a topic title and an optional explanation in **Idea**. Select **Create storyboard** to save the idea and start generation. To request a revision, describe what should change and select a scene or the whole storyboard.

New storyboards and revisions use Gemini. Set `GEMINI_API_KEY` in the ignored `.env` or process environment and restart the studio. The default is `gemini-flash-lite-latest`. Set `GEMINI_MODEL` to override it. Generation sends the selected saved idea to Gemini and can use provider quota.

### Preview and export

Choose one narrator and approve a storyboard. Open **Video** to select, preview and download a verified MP4. Open **Share** to prepare a post for that version. See [hosted browser export](#hosted-browser-export) for deployment requirements.

### Run the Atlas Studio

Keep `MONGODB_URI`, `MONGODB_DATABASE=teachscene_staging`, and your Gemini API key in the ignored `.env`. Use the dedicated Atlas database user with `readWrite` access to that database. The Studio creates its indexes on startup and runs the Atlas planning, storyboard and rendering queues while the server is running.

In PowerShell, run the Atlas preview on a separate port to leave the regular SQLite Studio available.

```powershell
$env:TEACHSCENE_STORAGE = 'atlas'
$env:TEACHSCENE_PORT = '3001'
npm run dev
```

Open `http://127.0.0.1:3001` in a separate browser profile if you keep the SQLite Studio open. Cookies are shared across ports on the same hostname. In Atlas mode, **Help me plan** keeps conversation history for each project. Dictation uses browser speech recognition and requires microphone permission. **Use a format** reuses the teaching beats from one of your exported videos while keeping your current topic. **Create storyboard** saves the topic and queues Gemini generation in one action. After reviewing the narration and visuals, request a revision for the whole storyboard or one scene. Reopen the project from **My Videos** to resume pending work or review saved versions. Approve the storyboard and choose a narrator to render a video. Open **Video** for playback and download, then open **Share** to draft a caption or connect Instagram. Atlas can use a dedicated local media directory or a private S3 bucket configured with TEACHSCENE_S3_BUCKET and AWS region and credentials. The hosted render environment needs Chromium, FFmpeg and FFprobe. Atlas narration runs in the browser. Stop the preview and clear the two overrides with `Remove-Item Env:TEACHSCENE_STORAGE, Env:TEACHSCENE_PORT` before starting the default SQLite Studio from the same shell.

For an isolated Idea panel check, install Chrome and make sure mongod is on PATH. Run `node scripts/check-atlas-ideas.mjs --chrome`. It starts a temporary local replica set and exercises the panel with simulated Gemini and dictation.

### Configure Studio narration voices

Atlas mode offers ten Kokoro voices in the browser. Choose **Listen** for a sample and keep the project tab open until narration finishes. The first use downloads the model and runtime. Reload the same project to resume an interrupted upload within the 30-minute inactivity window. Keep the tab open through encoding and upload when [hosted browser export](#hosted-browser-export) is enabled.

For local SQLite Kokoro, run these commands from the repository root to install the separate local runtime and cache the model. Set `TEACHSCENE_LOCAL_KOKORO=true` in the ignored local `.env` and leave `TEACHSCENE_PUBLIC_ORIGIN` unset. Restart the Studio.

```powershell
npm.cmd install --prefix artifacts/kokoro kokoro-js@1.2.1
Push-Location artifacts/kokoro
node --input-type=module -e "import {KokoroTTS} from 'kokoro-js'; await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX',{dtype:'q8',device:'cpu'})"
Pop-Location
```

Older Azure and ElevenLabs paths remain for other configurations. New Atlas approvals use Kokoro. The standalone prototype has its own provider setup below.

### Private media storage

Enable S3 Versioning before rendering for playback, downloads, and direct Instagram publishing. The web runtime and publishing worker sign the verified object version and need s3:GetObjectVersion. Unpublished render cleanup uses s3:DeleteObjectVersion for versioned objects. Render earlier unversioned S3 exports again after enabling versioning. [S3 Versioning](https://docs.aws.amazon.com/AmazonS3/latest/userguide/versioning-workflows.html) [GetObject permissions](https://docs.aws.amazon.com/AmazonS3/latest/API/API_GetObject.html) [DeleteObject permissions](https://docs.aws.amazon.com/AmazonS3/latest/API/API_DeleteObject.html)

### Test Instagram Reels publishing

Use an Instagram Creator or Business account as an Instagram Tester on your app. In **API setup with Unified login**, create a compatible system-user configuration with the Instagram account asset and content publishing permission. Remove optional permissions that the app does not use. Register the public callback URI below. During authorization, select one Instagram account for the Studio connection. [Meta Unified Login setup](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started)

Put these settings in the ignored `.env` and restart the studio.

| Setting | Value |
| --- | --- |
| `INSTAGRAM_APP_ID` | Meta App ID from App settings → Basic. |
| `INSTAGRAM_APP_SECRET` | Meta App Secret from App settings → Basic. Keep it local. |
| `INSTAGRAM_LOGIN_CONFIGURATION_ID` | Configuration ID from the compatible Unified Login configuration. |
| `INSTAGRAM_GRAPH_VERSION` | Graph API version used by your Meta app, for example `v27.0`. |
| `TEACHSCENE_INSTAGRAM_PUBLIC_ORIGIN` | Public HTTPS origin for the two paths below, for example `https://reels.example.com`. |
| `TEACHSCENE_INSTAGRAM_TOKEN_KEY` | A stable random 64-character hex key for local token encryption and transfer links. |

Generate the key locally with `node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"`. Keep it with the workspace configuration so existing connections remain readable.

For existing apps that still use Meta’s earlier Instagram Login setup, omit `INSTAGRAM_LOGIN_CONFIGURATION_ID` and use the Instagram App ID and Instagram App Secret. Reconnect after changing the login configuration.

Forward only `/integrations/instagram/callback` and `/integrations/instagram/media/*` from that HTTPS origin to the running loopback server. Preserve the path and query, set the upstream Host header to the local host and port such as `127.0.0.1:3000`, and preserve ranged media requests. Keep callback queries and signed media paths out of proxy access logs. In Meta, register the exact callback URI, for example `https://reels.example.com/integrations/instagram/callback`. Meta fetches the selected MP4 through the temporary signed URL. [Meta content publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing)

In **Video & Share**, choose a ready version and select **Share video → Connect Instagram → Review Reel → Publish Reel**. Confirm the test Reel and its AI disclosure in Instagram. Keep TeachScene AI and the HTTPS relay available until the upload finishes. For manual posting, the composer still offers **Download MP4** and **Copy caption**.

## Hosted browser export

The server enables browser encoding for illustrated videos when TEACHSCENE_PUBLIC_ORIGIN is an HTTPS origin, TEACHSCENE_STORAGE is atlas and TEACHSCENE_S3_BUCKET is configured. Set TEACHSCENE_BROWSER_EXPORT=false and restart to roll back. Local use still requires explicit opt-in.

Use a single Studio instance. Atlas keeps the approved timeline and audio in a temporary upload session for up to 30 minutes while the worker serves other projects. Chrome needs H.264 and AAC encoding support. Keep the tab open through upload. Refresh restarts unfinished encoding. Once encoding is complete, the same browser can resume acknowledged chunks if the cached MP4 and upload session are still available. A deploy or worker restart can require a retry. Each authenticated upload request carries at most 2 MiB and the full file is capped at 128 MiB. Studio checks the file hash, media profile and S3 version before publication. The checksum cannot prove that user-supplied frames match the storyboard.

After browser:prepare and the app build, run node scripts/browser-export/hosted-check.mjs for an isolated Chrome test. It uses a local test server and simulated worker. Verify HTTPS proxy forwarding, live model loading and private S3 delivery separately. Confirm Remotion license eligibility before release.

## Browser rendering in local Studio

Use desktop Chrome and the [local Kokoro setup](#configure-studio-narration-voices). Run one Studio process per development database. Stop any previous local Studio using that database first. Leave `TEACHSCENE_PUBLIC_ORIGIN` unset.

```powershell
$env:TEACHSCENE_STORAGE = 'sqlite'
$env:TEACHSCENE_LOCAL_KOKORO = 'true'
$env:TEACHSCENE_BROWSER_EXPORT = 'true'
npm.cmd run dev
```

Open an illustrated storyboard in [My Videos](http://127.0.0.1:3000/studio), select a voice and approve the video. Keep the tab open until verification. SQLite prepares narration locally. Chrome encodes the motion, captions and audio at 1080 × 1920, then sends the MP4 back to the same Studio for verification. A refresh restarts encoding from the beginning while the worker is waiting. Reopen within 30 minutes of the handoff or retry the failed job. Cancel the job if the browser cannot encode.

To return to server encoding, stop Studio, set `$env:TEACHSCENE_BROWSER_EXPORT = 'false'` and restart. The older circuit composition and caption-only renders also use the server.

For an isolated full workflow check after building, run `npm.cmd run browser:studio-check` with port 32657 free. It creates a fresh SQLite workspace under `artifacts/`, seeds a four-scene eclipse storyboard, and uses Chrome plus local Kokoro. It skips Gemini and stops before social publishing. Allow several minutes for narration and MP4 encoding.

For an Atlas check, run `npm.cmd run browser:atlas-check` with a development Atlas connection in the ignored .env file, the cached Kokoro assets and port 32659 free. This creates temporary, randomly prefixed collections and removes them on exit. It uses browser narration, browser encoding and local disk storage. S3 and public delivery require separate verification.

## Local browser export prototype

This isolated page uses two bundled storyboard fixtures. The preparation command creates Heart WAV files with the local Node Kokoro model and builds the caption and motion timeline. Chrome handles all animation frames and MP4 encoding. The live Studio and production queue are separate.

1. Follow [local Kokoro setup](#configure-studio-narration-voices) and install the root dependencies. Use a current desktop Chrome.
2. Run `npm.cmd run browser:prepare` once from the repository root. Repeat after changing either fixture. Wait for both lessons to finish.
3. Run `npm.cmd run browser:export` and open [the loopback preview](http://127.0.0.1:32652). Change `BROWSER_EXPORT_PORT` in both shells if that port is busy.
4. Choose the eclipse or hydraulic lift, clip or full lesson, and resolution. Click **Render MP4**. Keep the tab open. Check playback, then download before refreshing. Export progress and undownloaded files are held in the tab.
5. With the preview running, use a second terminal for `npm.cmd run browser:check -- --quick` or `npm.cmd run browser:check` for full exports. The checks use isolated headless Chrome and overwrite only their test downloads in `artifacts/browser-export/`. Stop the preview with Ctrl+C.

The full check compares decoded AAC to the original narration in 5 ms windows. Inspect motion, text and timing visually as well. Tests block external requests, so a renderer usage report may fail during offline QA. The prototype assumes eligibility for the Remotion free license. Review licensing before any public integration.

## Run the local proof

Use Windows x64, Node.js 22 or later, npm, and the Microsoft David Desktop speech voice. The renderer uses Chrome or Edge when it finds either in its standard install location. Set REMOTION_BROWSER_EXECUTABLE to use a different installation.

```powershell
npm ci
npm test
npm run prototype
```

The fixture run uses Windows speech and an approved storyboard. Each run prints an artifacts folder containing the two MP4s, their storyboards and timelines, three frames around each switch cue, and report.json with media and timing checks. To retry verification or finish encoding from an existing narrated fixture, run npm run prototype -- --resume fixture-<id> using the printed folder name.

## Run with live providers

Set GEMINI_API_KEY, AZURE_SPEECH_KEY and AZURE_SPEECH_REGION in the ignored .env file or your process environment. AZURE_SPEECH_VOICE defaults to en-IN-NeerjaNeural. Use the region code from the Azure Speech resource. The application remains local and uses Azure only for narration and word timing.

Test one Azure sentence before running the full pipeline.

```powershell
npm run prototype -- --check-speech
npm run prototype -- --live
```

Live mode sends the sample topic and revision to Gemini and the approved narration to Azure Speech. Allow for provider quota usage. To use ElevenLabs instead, set TEACHSCENE_SPEECH_PROVIDER=elevenlabs and configure ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID for a voice accessible through that account's API.
