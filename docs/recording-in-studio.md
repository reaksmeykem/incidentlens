# Recording the official demo in the Buildathon studio

The official submission form's **Step 2 · Demo** is an in-browser recorder, not a file upload. It records the presenter's camera, the microphone (the only audio source) and a shared tab/window/screen, up to 5 minutes. The demo must include a human speaker explaining the project in their own voice; AI-generated voiceovers are prohibited.

## What is in the repository

- `docs/demo/incidentlens-demo.mp4` — the reference walkthrough (2:22, 1080p): a real IncidentLens run on ShopLite, narrated in the builder's own voice, with on-screen captions.
- `/?guided=1` (served by `server.js`, implemented in `public/guided.js`) — guided live-demo mode. It replays the same 12-beat choreography against a live run: it presses **Run IncidentLens**, waits for the report, scrolls, highlights each section, and shows every narration line as a caption to read aloud, ending on the repository end card.

## Guided recording steps (about 3 minutes)

1. In the browser window you will record from, open the live app in a new tab: `https://<preview-host>/?guided=1`. It shows the **IncidentLens live demo** start screen.
2. Open the official submission form at `https://ultra-fast-buildathon.fireworks.ai/dashboard/submit`, go to **2 Demo**.
3. Click **Turn on camera and microphone** and allow both.
4. Click **Share screen** and pick the **IncidentLens live demo** tab (not the studio tab).
5. Switch back to the studio tab, click **Start Recording**, and wait until the studio shows **Recording**.
6. Switch to the IncidentLens tab. After a 3-second countdown the demo runs itself: it clicks Run, waits for the live Nexus Auto run, scrolls through the verified report and the routing ledger, and shows each line to read aloud. Read each caption as it appears (or press **▶ Start demo now** if the countdown does not start).
7. When the end card appears and the top banner reads **Demo complete — switch back to the studio tab and stop recording**, switch back to the studio tab and stop the recording.
8. Review the take, then continue to **3 Nexus proof** → **4 Profiles** → **5 Review** and submit.

## Timing of the guided beats (seconds)

| Beat | Start | On screen |
| --- | --- | --- |
| 1 | 0.3 | Landing page, Nexus strip highlight |
| 2 | 12.8 | What IncidentLens is; raw logs opened and closed |
| 3 | 20.8 | Pipeline stepper: parse → RCA → reproduce → patch → verify |
| 4 | 37.8 | ShopLite scenario card, cursor clicks **Run IncidentLens** at ~41.5 |
| 5 | 43.7 | Live run: parser stage highlighted, Nexus Auto stages streaming |
| 6 | 55.5 | Report hero → root cause → regression test → patch |
| 7 | 72.9 | Evidence quotes verified, then sandbox test table |
| 8 | 84.9 | Failing regression row, then full-suite pass row |
| 9 | 93.5 | Verified report recap: hero, evidence, one-line fix, tests |
| 10 | 101.9 | Nexus routing ledger: each step, model, latency, tokens, cost |
| 11 | 115.6 | Favorite feature: routing ledger, model `auto`, routed model chips |
| 12 | 132.7 | End card with repository URL; completion banner at 143.2 |
