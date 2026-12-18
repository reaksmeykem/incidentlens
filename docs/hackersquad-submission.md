# IncidentLens — HackerSquad submission copy (paste-ready)

## Submission status

**HackerSquad portal:** submitted Dec 16, 2026, 07:58 UTC (project ID `cmxpts66r0072ps23fv9wizxr`). **Update Dec 18:** organizers say HackerSquad-portal projects will not be reviewed — the official submission must go through https://ultra-fast-buildathon.fireworks.ai once it opens on Dec 18 (PT). See `docs/official-submission-checklist.md`.
Public project page: https://hackersquad.io/events/fireworks-ultra-fast-buildathon/projects/cmxpts66r0072ps23fv9wizxr

## Project name
IncidentLens

## One-line pitch
Automated incident responder: production logs + repository → root cause with verified evidence → failing regression test → patched code with all tests green — every reasoning step routed through Fireworks Nexus Auto.

## Track
Indie (solo builder)

## Builder
Reaksmey Dev — solo developer — Phnom Penh, Cambodia

## Coding agent & Nexus model option
- Coding agent used to build: Capy (AI coding agent) with the Fireworks Nexus CLI installed and signed in to the builder's Nexus account .
- Nexus model option: **Nexus Auto** (`model: "auto"` on every call).

## Links
- Public GitHub repository: https://github.com/reaksmeykem/incidentlens
- Demo video: `incidentlens-demo.mp4` (narrated screen recording of a real run; copy in the repo at `docs/demo/incidentlens-demo.mp4`)
- Live preview (while the build machine is awake): click **IncidentLens — live demo** in the Capy thread, route `/`

## Project overview (short version — paste into form)

**Intended user:** on-call engineers, solo developers, and small teams running Node.js services without a dedicated incident-response or SRE function.

**Problem:** when production breaks, the path from alert to merged fix is manual: sift noisy logs, trace the failing code, write a test that reproduces it, patch it without breaking anything else, and gather evidence. Chat assistants can suggest a fix but cannot prove it.

**Approach:** IncidentLens is a six-stage pipeline. A deterministic parser clusters logs into error signatures and correlates fields across request lines (`country=KH ×5`, `status=500 ×5`). Nexus Auto performs triage, root-cause analysis, regression-test generation and patch generation. IncidentLens verifies every cited evidence quote against the actual source line, runs the generated test in a sandbox copy of the repo and requires it to fail on the buggy code, then applies the patch and requires both the regression test and the full suite to pass — sending failures back through Nexus for revision (up to 3 attempts per phase). The result is a shareable verified report with diff, test output and a per-call Nexus routing ledger (routed model, latency, tokens, cost).

**Demo:** the bundled ShopLite storefront has a seeded bug (`KH: 'sea'` in `REGION_BY_COUNTRY` points at a shipping zone missing from `SHIPPING_RATES`). Live runs resolve it in 12–25 seconds for about $0.02 and 4 Nexus calls: baseline 10/10 tests pass → generated regression test fails on buggy code → one-line patch `KH: 'APAC'` → 14/14 tests pass. Evidence quotes are verified 4/4 or 5/5 depending on the run.

**How the project uses Fireworks Nexus:** every model turn goes to `https://api.fireworks.ai/inference/v1/chat/completions` with `model: "auto"`. Nexus routes each step independently — observed runs used both `deepseek-v4p1-flash-1214-ultrafast` and `glm-5p3` for different steps in the same incident, and routing changed from run to run with no code change. The UI and report show the routed model, latency, tokens and cost from each API response and total incident spend. Failure handling (test doesn't reproduce, patch breaks the suite) relies on cheap routed retries, and JSON repair/empty-response retries keep runs reliable.

**What was built during the buildathon:** all code in the repository was written during the build week (Dec 16–20, 2026): zero-dependency Node.js server and dashboard, log parser, Nexus client, sandbox/test runner, pipeline, Markdown report renderer, CLI, demo ShopLite target repo, tests and docs. No third-party packages or datasets.

**AI assistance disclosure:** built with an AI coding agent (Capy) as pair programmer. The product uses Fireworks Nexus Auto at runtime.

**Limitations:** targets Node.js repositories; cloned repos do not run `npm install`; plaintext logs work best; sandbox is a correctness boundary, not a hardened security boundary; generated patches deserve human review before merging.

**Model option / builder info for the form:**
- Track: Indie
- Builders: Reaksmey Dev (solo)
- Coding agent: Capy + Nexus CLI (`nexus login`) — SDK/inference calls sent through Nexus Auto
- Nexus model option: Nexus Auto — open-weights only (as registered on the official Buildathon site)
- Country/region: Cambodia
- Age 18+: yes

## Private Nexus usage proof — how to capture (needs your login)

The organizers require a redacted screenshot from your Nexus account dashboard. I cannot sign in to your Nexus account, so capture it yourself:

1. Open https://nexus.fireworks.ai/routing — sign in with the same method you used for Nexus .
2. Set the date range to the build window (Dec 14–20, 2026, or today Dec 16).
3. Make sure the view shows **models used** and **usage or spend**; switch to the **Cost** view if available.
4. Redact/avoid showing any API keys, emails you don't want visible, or payment details. Keep model names, dates and spend visible.
5. If the dashboard shows "estimated savings", keep that visible too.
6. Submit it through the private channel linked from the HackerSquad submission form — do **not** commit it to the public repo.

See `docs/nexus-usage-proof.md` for the usage recorded by IncidentLens itself from Fireworks API responses (as supporting evidence to attach alongside the dashboard screenshot).
