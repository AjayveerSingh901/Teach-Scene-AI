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

### Recover projects created before accounts

Start the updated app with the SQLite workspace that contains your old projects and create or sign in to the local account you want to own them. From the repository, run the command below with that account’s email.

```powershell
npm.cmd run recover-local-projects -- --email "your-account@example.com"
```

If the studio uses a custom `TEACHSCENE_DB_PATH`, use the same setting in the recovery terminal. Refresh **My Videos** after the command. It assigns all unowned projects in that workspace to the specified account and preserves their existing project links, storyboards, and media references. It leaves already assigned projects with their current owners.

### Generate and revise a storyboard

Open a project, select **Use circuit example**, wait until the idea is saved, then select **Create storyboard** to try the offline sample. Leave additional notes empty when using that sample. In the storyboard, choose **Use sample revision** and **Create revision** to try changing the opening sentence offline.

For your own topics, set `TEACHSCENE_STORYBOARD_MODE=live` and `GEMINI_API_KEY` in the ignored `.env` or process environment, then restart the studio. `GEMINI_MODEL` overrides the repo default. Live generation sends the selected saved idea and notes to Gemini and can use provider quota. Storyboard generation requires no speech credentials.

### Render the circuit storyboard

From the current circuit storyboard, select **Generate video** to approve that version and follow render progress. The renderer uses the local Windows speech voice and Remotion. Keep the studio server running while it works. Verified output is saved under the local database directory in `media`. Set `TEACHSCENE_MEDIA_DIR` before startup to override the location.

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
