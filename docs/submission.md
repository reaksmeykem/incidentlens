# IncidentLens — Submission overview

**Fireworks Ultra-fast Buildathon · Indie track · Solo builder: Reaksmey Dev**

## One-liner

IncidentLens turns production logs and a repository into a root cause, a failing regression test, a minimal patch, and proof that the fix works — with every reasoning step routed through Fireworks Nexus Auto.

## Intended user

On-call engineers, solo developers, and small teams running Node.js services without a dedicated incident-response or SRE function. These teams get a stack trace at 3 a.m. and have to triage, reproduce, fix, and verify the bug themselves — often with a slow edit → run tests → guess loop.

## Problem

When production breaks, the work between "an alert fired" and "the fix is merged" is mostly manual:

1. Read noisy logs and work out which error actually matters.
2. Trace it through unfamiliar or half-remembered code.
3. Reproduce it with a test that fails for the right reason.
4. Patch the code without breaking anything else.
5. Collect evidence for a postmortem or review.

Generic AI chat can suggest a fix, but it cannot prove it: it does not run the tests, does not verify its own citations, and leaves the developer to copy diffs around. IncidentLens closes that loop automatically.

## Approach

```
logs ─▶ deterministic parser ─▶ Nexus triage ─▶ Nexus root cause ─▶ evidence verification
                                                                         │
                     verified report ◀─ tests green ◀─ Nexus patch ◀─ failing regression test ◀─ sandbox
```

- **Deterministic where precision matters.** Log parsing, clustering by error signature + top application frame, field correlation (`country=KH`, `status=500`), sandbox setup, test execution, diff generation, and evidence verification are plain code. No model is trusted to "count" or "quote" when code can check it.
- **Nexus where judgment matters.** Triage, root-cause analysis, regression-test generation, and patch generation each go through Nexus.
- **Evidence is verified.** Every evidence quote from the RCA is checked against the actual source file line; unmatched quotes are shown as unverified.
- **The reproduction is a gate.** The generated regression test must fail on the buggy code (and fail with a real product error, not a syntax/import error). If it passes, IncidentLens asks Nexus to revise it.
- **The fix is verified.** A patch is accepted only when the regression test and the full existing suite pass. If not, the failure output is sent back to Nexus for a revised patch, up to three attempts.
- **Everything runs in a sandbox copy.** The target repo is copied to a temp directory; the original checkout is never modified.

## How the project uses Fireworks Nexus

Every model call is sent to `https://api.fireworks.ai/inference/v1/chat/completions` with `model: "auto"`:

| Pipeline step | Nexus prompt purpose | Observed routing |
| --- | --- | --- |
| Triage | `incident triage` | Fast tier (`deepseek-v4p1-flash-1214-ultrafast` in demo runs) |
| Root cause | `root cause analysis` | Often routed to a stronger reasoning model (e.g. `glm-5p3`) |
| Reproduce | `regression test generation` (+ revisions) | Fast tier for test code generation |
| Patch | `patch generation` (+ revisions) | Fast tier; revisions sometimes routed to `glm-5p3` |
| JSON repair | automatic retry when a reply is truncated/empty | Retries with a larger token budget and plain JSON mode |

**Why Nexus is meaningful here, not decorative:**

- The whole product is a multi-step coding agent, and each step has a different trade-off between speed, reasoning depth, and cost. Triage and test generation are fast, mostly mechanical turns; root-cause reasoning and failed-patch revisions benefit from deeper models. Requesting `model: "auto"` lets Nexus pick the right tier on every call without hard-coding a model.
- The UI shows a live routing strip and a per-incident **routing ledger** table: purpose, routed model, latency, tokens, and cost — taken from the API response. Costs are summed into a single "what this incident cost to resolve" figure.
- Failure handling depends on routing being cheap enough to retry: when a test doesn't reproduce the bug or a patch breaks the suite, IncidentLens sends the failure back through Nexus and asks for a revision.

## What was built during the buildathon

All application code was written during the build week (December 16–20, 2026) for this entry:

- `server.js` — zero-dependency HTTP server, SSE job streaming, report/patch downloads.
- `lib/nexus.js` — Fireworks client with JSON repair, empty-response handling, retries and usage capture.
- `lib/logParser.js` — deterministic log parser and error clusterer with field correlation.
- `lib/sandbox.js` — temp directory sandbox, test runner, diff generation.
- `lib/pipeline.js` — the triage → root cause → reproduce → patch → verify pipeline with revision loops.
- `lib/report.js` — Markdown report renderer.
- `public/` — single-page dashboard (live timeline, routing ledger, full report, downloads).
- `examples/shoplite/` — the demo target repository: a tiny storefront service with a seeded bug (a bad country→shipping-zone mapping for Cambodia), realistic logs, and a passing test suite that doesn't catch the bug.
- `scripts/demo-cli.js` — terminal runner for the same pipeline.

**Third-party work:** Node.js 22+ standard library only. No third-party packages, no datasets, no copied code. Fireworks Nexus provides the models.

**AI assistance disclosure:** built with an AI coding agent (Capy) as pair programmer during the build week. The product itself uses Fireworks Nexus Auto at runtime.

## Limitations

- Targets Node.js repositories. `examples/shoplite` uses `node:test` with zero dependencies; custom `npm test` scripts work when dependencies are already installed locally (cloned GitHub URLs do not run `npm install`).
- Log parsing handles plaintext timestamped logs and stack traces best; JSON-lines logs are clustered best-effort as text.
- The sandbox is a correctness boundary, not a hardened security sandbox — point it at trusted repositories and logs.
- Generated patches still deserve human review before merging; IncidentLens makes that review fast by putting evidence, reproduction, diff and test output in one report.
- Runs are stored in memory in the server process; there is no database or auth layer.

## Official submission checklist (updated Dec 18, 2026)

> **Important update from organizers:** HackerSquad-portal submissions will **not** be reviewed. Submit through the **official Buildathon website** once official submissions open on Friday, December 18 (Pacific). The deadline moved to **Sunday, December 20, 8:59 PM PST = Monday, December 21, 04:59 UTC (11:59 AM Phnom Penh)**. Demo videos must use the builder's **own real voice** — AI-generated voices/videos are not permitted.

See [`docs/official-submission-checklist.md`](official-submission-checklist.md) for full details, status, and an English + Khmer own-voice demo script.

| Item | Status |
| --- | --- |
| Official Buildathon registration | **Approved** — Indie track, Nexus Auto open-weights only (verified on the official dashboard) |
| Reply to HackerSquad urgent registration email | Sent Dec 18, 2026, 04:23 UTC confirming approved official registration |
| Official project submission | **Pending** — opens Friday, Dec 18 (Pacific); watch Gmail + https://ultra-fast-buildathon.fireworks.ai/dashboard |
| Official demo video (own voice, ≤3 min, live app run + Nexus usage) | **To record** — see scripts in `docs/official-submission-checklist.md`. The earlier `docs/demo/incidentlens-demo.mp4` has an AI voiceover and is for reference only. |
| Public GitHub repo | Done — https://github.com/reaksmeykem/incidentlens |
| Private Nexus usage proof | Screenshots captured (Nexus Analytics Dec 14–16 + Savings); submit through the private channel when instructed |

## Earlier HackerSquad portal submission (showcase only)

Status at handoff:

| Item | Status |
| --- | --- |
| Project built and verified end to end | Done |
| Public GitHub repository | Done — [github.com/reaksmeykem/incidentlens](https://github.com/reaksmeykem/incidentlens) |
| Project overview (intended user, problem, approach) | Done — this document |
| Demo video on HackerSquad (problem, walkthrough, live run, favorite Nexus feature) | Done — narrated screen recording of a real run (2:51, 1440×900, voiceover + captions): `docs/demo/incidentlens-demo.mp4` (also attached in the Capy thread). Upload the file on HackerSquad. |
| Builder + track info | Reaksmey Dev · solo · Indie track · coding agent: Capy (AI coding agent) + Nexus CLI · model option: Nexus Auto |
| Private Nexus usage proof | Partly prepared — usage recorded from Fireworks API responses is in `docs/nexus-usage-proof.md`; the official redacted **Nexus dashboard screenshot** still needs the builder's sign-in at https://nexus.fireworks.ai/routing, then upload it through the organizers' private channel |
| HackerSquad portal project | Submitted Dec 16, 2026, 07:58 UTC — project page: https://hackersquad.io/events/fireworks-ultra-fast-buildathon/projects/cmxpts66r0072ps23fv9wizxr. Per organizers' Dec 18 email, this portal submission will **not** be reviewed; the official website submission is required. |

Suggested one-paragraph blurb for the HackerSquad form:

> IncidentLens is an automated incident responder for Node.js teams. Given production logs and a repository, it deterministically clusters the failure, triages and diagnoses it through Fireworks Nexus Auto, verifies every cited evidence line against source, generates a regression test that must fail on the buggy code, writes and retries a minimal patch until the regression test and the full suite pass, and produces a verified incident report with a per-step Nexus routing ledger. Built solo for the Indie track during the build week; zero npm dependencies; demo runs resolve the seeded ShopLite checkout incident in ~12–24 seconds for about $0.02 with 4 Nexus calls.

## Links and evidence

- Public repository: [github.com/reaksmeykem/incidentlens](https://github.com/reaksmeykem/incidentlens)
- Demo video: [`docs/demo/incidentlens-demo.mp4`](demo/incidentlens-demo.mp4) (narrated screen recording of a real run, ~2:50)
- Local preview: `npm start` → http://localhost:4173
- Captured sample run: [`docs/sample-report.md`](sample-report.md) (with `sample-report.patch` and `sample-report.json`)
- Screenshots: [`docs/screenshots/`](screenshots/)
- Demo video script: [`docs/demo-script.md`](demo-script.md)

### Verified run summary (ShopLite demo, captured)

- 78 log lines → 6 error events → 2 error signatures; the dominant cluster is 5× `TypeError` at `src/shipping.js:33`, all with `country=KH` and `status=500`.
- Root cause: `REGION_BY_COUNTRY` maps `KH` to the non-existent zone `'sea'`; `SHIPPING_RATES['sea']` is `undefined` and `rate.baseFee` throws.
- Evidence: all cited quotes verified against source lines.
- Reproduction: generated regression test failed on the buggy code (3 failures; the passing assertion was an existing-behavior guard).
- Fix: 1 source file changed (`KH: 'sea'` → `KH: 'APAC'`), 1 attempt.
- Verification: baseline suite 10/10 pass → regression + full suite 14/14 pass after patch.
- Nexus: 4 calls with `model: "auto"`, routed to `glm-5p3` and `deepseek-v4p1-flash-1214-ultrafast`, ~13.9s model time, 17,949 tokens, **$0.0196** total.
