# TeachScene AI

The prototype turns a five-scene circuit storyboard into a vertical MP4 with narration, motion graphics and open captions. It also revises one spoken line and renders the result so timing and audio reuse can be compared.

## Run the local studio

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

### Recover projects created before accounts

Start the updated app with the SQLite workspace that contains your old projects and create or sign in to the local account you want to own them. From the repository, run the command below with that account’s email.

```powershell
npm.cmd run recover-local-projects -- --email "your-account@example.com"
```

If the studio uses a custom `TEACHSCENE_DB_PATH`, use the same setting in the recovery terminal. Refresh **My Videos** after the command. It assigns all unowned projects in that workspace to the specified account and preserves their existing project links, storyboards, and media references. It leaves already assigned projects with their current owners.

### Generate and revise a storyboard

Open a project and enter your topic, notes, or draft script. Select **Save idea**, then **Create storyboard**. To request a revision, describe what should change and select a scene or the whole storyboard.

New storyboards and revisions use Gemini. Set `GEMINI_API_KEY` in the ignored `.env` or process environment and restart the studio. The default is `gemini-flash-lite-latest`. Set `GEMINI_MODEL` to override it. Generation sends the selected saved idea to Gemini and can use provider quota.

### Preview and export

Previously verified MP4s are available in **Video & Share**. Export support for new Gemini-generated visuals is pending.

### Run the Atlas Studio

Keep `MONGODB_URI`, `MONGODB_DATABASE=teachscene_staging`, and your Gemini API key in the ignored `.env`. Use the dedicated Atlas database user with `readWrite` access to that database. The Studio creates its indexes on startup and runs the Atlas storyboard and rendering queues while the server is running.

In PowerShell, run the Atlas preview on a separate port to leave the regular SQLite Studio available.

```powershell
$env:TEACHSCENE_STORAGE = 'atlas'
$env:TEACHSCENE_PORT = '3001'
npm run dev
```

Open `http://127.0.0.1:3001` in a separate browser profile if you keep the SQLite Studio open. Cookies are shared across ports on the same hostname. In Atlas mode, **Create storyboard** saves the topic and queues Gemini generation in one action. After reviewing the narration and visuals, request a revision for the whole storyboard or one scene. Reopen the project from **My Videos** to resume pending work or review saved versions. Approve the storyboard and choose a narrator to render a video. Open **Video** for playback and download, then open **Share** to draft a caption or connect Instagram. Atlas can use a dedicated local media directory or a private S3 bucket configured with TEACHSCENE_S3_BUCKET and AWS region and credentials. The hosted render environment needs Chromium, FFmpeg, FFprobe, and the ElevenLabs credentials used for narration. Stop the preview and clear the two overrides with `Remove-Item Env:TEACHSCENE_STORAGE, Env:TEACHSCENE_PORT` before starting the default SQLite Studio from the same shell.

### Configure Studio narration voices

**Azure Speech F0.** Create a Speech resource on the F0 pricing tier. Set **AZURE_SPEECH_KEY** and **AZURE_SPEECH_REGION** (the resource region code) in your local environment or in the Render web service environment. When both settings are present, the Studio offers the Indian English voices **Neerja** and **Prabhat**, with Neerja selected by default. Use **Listen** to check a voice before generating a video. The render worker uses Azure word timings for captions and motion cues. ElevenLabs remains available for previously approved ElevenLabs jobs when its credentials are present.

**ElevenLabs.** The Studio uses the ElevenLabs catalog for new approvals when Azure Speech is unconfigured.

Set **TEACHSCENE_VOICE_1** through **TEACHSCENE_VOICE_5** in the Render web service environment or in the local Studio environment. Each value uses **Name|ElevenLabsVoiceId**, for example **Talia|OZ0L6eISlOejga3XjDFt**. Blank slots are skipped, duplicate voice IDs use the first slot, and the first valid cloud voice is selected by default. Leave all five slots empty to use the legacy Studio catalog. Set **ELEVENLABS_API_KEY** to an account with access to the configured voices.

On Render, choose **Save and deploy** and reload the Studio when the deploy is live. Existing renders retain their approved voice and label. The standalone prototype still uses **ELEVENLABS_VOICE_ID**.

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

The [project status](doc/PROJECT-STATUS.md) records feature progress and verification.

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

[Pipeline outline](doc/PIPELINE-OUTLINE.md) · [V1 product requirements](doc/PRD.md) · [V1 system design](doc/SYSTEM-DESIGN.md)
