# IncidentLens

**From a 3 a.m. stack trace to a merged-ready fix — routed by Fireworks Nexus.**

IncidentLens is an automated incident responder built for the **Fireworks Ultra-fast Buildathon** (Indie track). Feed it production logs and the repository they came from. It:

1. parses and clusters the logs to find the dominant failure,
2. triages the incident with **Fireworks Nexus Auto**,
3. finds the root cause in source code and **verifies every evidence quote against the real file line**,
4. writes a regression test and proves it **fails on the buggy code** in a sandbox,
5. patches the code, reruns the regression test and the full suite, and retries the fix if anything fails,
6. produces a shareable incident report with diffs, test output, and a per-step Nexus routing ledger.

Every model turn goes through `https://api.fireworks.ai/inference/v1/chat/completions` with `model: "auto"`. IncidentLens records which model Nexus routed to, latency, token usage and cost for each step — and shows it in the UI and in the report.

Zero npm dependencies. Node.js 22+ and a Fireworks/Nexus API key are all you need.

**Repository:** [github.com/reaksmeykem/incidentlens](https://github.com/reaksmeykem/incidentlens) · **HackerSquad project page:** [IncidentLens](https://hackersquad.io/events/fireworks-ultra-fast-buildathon/projects/cmxpts66r0072ps23fv9wizxr) · **Official Buildathon submission:** pending (opens Dec 18 PT; deadline Mon, Dec 21, 04:59 UTC — see [docs/official-submission-checklist.md](docs/official-submission-checklist.md))

![IncidentLens landing page](docs/screenshots/landing.png)

| Verified incident report | Root cause, evidence & Nexus routing ledger |
| --- | --- |
| ![Report hero](docs/screenshots/report-hero.png) | ![Root cause and routing ledger](docs/screenshots/report-rca-routing.png) |

![Patch diff and log triage](docs/screenshots/report-patch-triage.png)

---

## Quick start

```bash
# 1. Get a Nexus / Fireworks API key (fw_...) from https://nexus.fireworks.ai settings
export FIREWORKS_API_KEY="fw_..."

# 2. Start IncidentLens
npm start
# IncidentLens listening on http://localhost:4173

# 3. Open http://localhost:4173, keep the "ShopLite demo" tab, press "Run IncidentLens"
```

Prefer the terminal?

```bash
npm run demo                        # runs the ShopLite demo end to end and prints the report
npm run demo -- --out report.md     # also writes report.md, report.patch, report.json
```

> If you have signed in with the Nexus CLI (`nexus login`), IncidentLens also reads `~/.config/nexus/api_key`, so `FIREWORKS_API_KEY` is optional.

---

## The demo scenario: ShopLite

`examples/shoplite` is a small storefront checkout service with a passing test suite (`10` tests, `node:test`, zero dependencies). Its `logs/checkout-errors.log` contains 78 lines from a morning of traffic: 38 INFO, 4 WARN, 6 ERROR — including a 400 for an unsupported country, three 404 favicon requests, payment retry warnings, and **five identical HTTP 500 crashes for orders from Cambodia (`KH`)**.

The bug is a single bad mapping:

```js
// examples/shoplite/src/shipping.js
KH: 'sea',          // SHIPPING_RATES only defines US, CA, EU, APAC
```

`getShippingQuote()` resolves `zone = 'sea'`, `SHIPPING_RATES['sea']` is `undefined`, and `rate.baseFee` throws `TypeError: Cannot read properties of undefined (reading 'baseFee')`.

Existing tests only cover `US`, `JP` and `DE`, so the suite stays green while Cambodia checkout is down. IncidentLens has to:

- pick the 500 cluster (5×) over the handled 400 (1×) and the noise,
- connect `KH → 'sea'` to the missing rate entry,
- write a regression test for a `KH` order that fails on the current code,
- change the mapping to `KH: 'APAC'` without breaking the other 10 tests.

### Demo video

A narrated 2:22 walkthrough (screen recording of a real run, narrated in the builder's own voice with on-screen captions) is included at [`docs/demo/incidentlens-demo.mp4`](docs/demo/incidentlens-demo.mp4). It covers the problem, the live pipeline run, the verified report, and the Nexus routing ledger. The app also has a guided live-demo mode at `/?guided=1` for recording the official Buildathon demo studio take — see [`docs/recording-in-studio.md`](docs/recording-in-studio.md).

### Example run (live, captured in `docs/sample-report.md`)

| # | Step | Routed model | Nexus time | Tokens | Cost |
| --- | --- | --- | --- | --- | --- |
| 1 | Incident triage | `deepseek-v4p1-flash-1214-ultrafast` | 1.60s | 3,522 | $0.00165 |
| 2 | Root cause analysis | `deepseek-v4p1-flash-1214-ultrafast` | 3.98s | 7,184 | $0.00650 |
| 3 | Regression test generation | `deepseek-v4p1-flash-1214-ultrafast` | 1.43s | 4,139 | $0.00260 |
| 4 | Patch generation | `glm-5p3` | 4.67s | 4,108 | $0.00719 |
| | **Total** | **4 Nexus calls** | **11.68s** (12.4s end-to-end) | **18,953** | **$0.01795** |

In that run every requested model was `auto`; Nexus chose an ultra-fast model for triage, root cause and test generation, and `glm-5p3` for the patch. In other runs the assignment differs — for example `glm-5p3` handled RCA and a patch revision was routed to `deepseek-v4p1-flash-1214-ultrafast`. The report is available as Markdown and as a unified diff from the UI. See `docs/sample-report.md` for the full captured report.

---

## How it works

```mermaid
flowchart TD
    A[Production logs] --> B[Deterministic log parser<br/>clusters error signatures + fields]
    A2[Target repository] --> C
    B --> C[1 · Triage<br/>Nexus Auto]
    C --> D[2 · Root cause analysis<br/>Nexus Auto]
    D --> E[Evidence verification<br/>quotes checked against real lines]
    D --> F[3 · Regression test generation<br/>Nexus Auto]
    F --> G[Sandbox copy of repo<br/>baseline tests]
    G --> H{Test fails on buggy code?}
    H -- no --> F
    H -- yes --> I[4 · Patch generation<br/>Nexus Auto]
    I --> J[Run regression + full suite]
    J --> K{All green?}
    K -- no, up to 3 attempts --> I
    K -- yes --> L[Verified report<br/>diff · tests · routing ledger]
```

### Stage details

| Stage | Type | What happens |
| --- | --- | --- |
| **Parse & cluster** | deterministic (`lib/logParser.js`) | Recognises timestamped log headers, levels, scopes, error lines and stack frames. Strips `/app/` prefixes to repo-relative paths. Clusters by `errorType + normalised message + top app frame`, and extracts correlated fields like `country=KH` or `status=500`. Rejects runs with no error signatures. |
| **Triage** | Nexus (`model: auto`) | Sends the compact digest (clusters, samples, fields, repo tree + source) and asks for the dominant incident: title, severity, summary, affected flow, impact, suspect files and signals. |
| **Root cause** | Nexus (`model: auto`) | Reads the source and returns root cause, failure chain, fix strategy, affected files and verbatim evidence quotes. IncidentLens then **re-reads each cited file line** and marks quotes verified/unverified. Test-file and config edits are filtered out of `fixedFiles`. |
| **Reproduce** | Nexus + sandbox | Copies the repo to an isolated temp directory (skipping `node_modules`, `.git`) and runs the existing suite as a baseline. Nexus writes `test/incident-regression.test.js`; IncidentLens runs it and requires a real failure (not a syntax/import error). If it passes or fails to load, the model gets the output and up to 2 revisions. |
| **Patch** | Nexus + sandbox | Nexus returns complete replacement files (not diffs). IncidentLens rejects any path outside the repo, any edit to test files, `package.json` or lockfiles, restores files between attempts, applies the patch, runs the regression test and the full suite, and feeds failures back for up to 2 revisions. |
| **Verify & report** | deterministic | Builds per-file unified diffs, test result table, Markdown/JSON reports and the Nexus routing ledger. |

### Why Nexus is core (not an API wrapper)

- **Every reasoning step** — triage, RCA, test writing, patch writing, plus every revision — is a Nexus call with `model: "auto"`. No step is hard-coded to one model.
- **The routing itself is the product surface.** The UI and the report show which model Nexus picked for each step, how long it took, how many tokens it used, and what it cost. A step is not complete until its evidence or test proves it.
- **Multiple model tiers per incident.** Observed runs had Nexus Auto route steps across `deepseek-v4p1-flash-1214-ultrafast` and `glm-5p3`, and the assignment changed from call to call (triage, RCA, test generation, patch and revision each get routed independently). No code changes are needed when the router picks a different model.
- **Self-healing on failure.** When a test doesn't reproduce the bug, or a patch breaks the suite, IncidentLens sends the failure back through Nexus for a revision — up to 3 attempts per phase.
- **Cost visibility.** The routing ledger totals tokens and spend from the `usage` object returned by the API, so a team can see exactly what an incident costs to resolve.

---

## Using your own logs and repo

In the UI, switch to the **Custom input** tab:

- **Repository:** a local path (e.g. `examples/shoplite`, or an absolute path on the server machine) or a public HTTPS GitHub/GitLab/Bitbucket URL, which is shallow-cloned into a temp directory and removed after the run.
- **Logs:** paste any plaintext log containing at least one `ERROR` line or stack trace.

The Custom input tab expects a Node.js repository with a `package.json`; tests are run with `npm test` when the project defines a custom test script, otherwise with Node's built-in runner (`node --test`) and auto-discovered test files. Repos whose tests need `npm install` should be run from a local checkout with dependencies already installed.

Example with the CLI:

```bash
node scripts/demo-cli.js --repo /path/to/repo --logs /path/to/error.log --out incident.md
```

---

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `FIREWORKS_API_KEY` | reads `~/.config/nexus/api_key` | Fireworks/Nexus API key (`fw_...`) |
| `FIREWORKS_BASE_URL` | `https://api.fireworks.ai/inference/v1` | Inference base URL |
| `NEXUS_MODEL` | `auto` | Model requested from Nexus on every step (keep `auto` for routing) |
| `PORT` | `4173` | Web server port |
| `HOST` | `0.0.0.0` | Bind address |
| `NEXUS_TIMEOUT_MS` | `150000` | Per-request timeout before a retry |

---

## Project layout

```
incidentlens/
├── server.js                 # zero-dependency HTTP server + SSE job streaming
├── public/
│   ├── index.html            # single-page dashboard
│   ├── styles.css            # dark incident-console theme
│   └── app.js                # live timeline, report rendering, SSE client
├── lib/
│   ├── nexus.js              # Fireworks client: model "auto", JSON repair, retries, usage capture
│   ├── logParser.js          # deterministic log parsing, clustering, field correlation
│   ├── sandbox.js            # temp-copy sandbox, test runner, diffing
│   ├── pipeline.js           # the incident pipeline (triage → RCA → reproduce → patch → verify)
│   └── report.js             # Markdown report renderer
├── examples/shoplite/        # demo target repository (bug + logs + tests)
├── scripts/demo-cli.js       # terminal runner for the same pipeline
├── test/                     # unit tests for the deterministic parts
└── docs/                     # submission overview, demo script, sample report
```

### API endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Server + Nexus credential status |
| `GET` | `/api/scenarios/shoplite` | Demo logs and metadata |
| `POST` | `/api/analyze` | Start a run: `{ "scenario": "shoplite" }` or `{ "scenario": "custom", "logs": "...", "repo": "owner/repo or URL or path" }` |
| `GET` | `/api/jobs/:id` | Job status + final report |
| `GET` | `/api/jobs/:id/events` | Server-Sent Events stream (`stage`, `log`, `nexus`, `result`, `error`) |
| `GET` | `/api/jobs/:id/report.md` | Download Markdown report |
| `GET` | `/api/jobs/:id/patch.diff` | Download unified diff |

---

## Safety and limitations

- **Sandboxing:** patches and generated tests only touch a temporary copy of the repository, which is deleted after the run. Child processes run with `FIREWORKS_API_KEY` removed from the environment. This is a correctness sandbox, not a hardened security boundary — only point it at repositories and logs you trust.
- **Verified evidence:** every quoted evidence line is checked against the actual source file. Unmatched quotes are marked unverified rather than hidden.
- **Reproduction gate:** a patch is only reported as verified if the generated test failed before it and both the regression test and the full existing suite pass afterwards.
- **Node.js targets:** the demo target uses `node:test`. Repositories with custom `npm test` scripts are supported when their dependencies are already installed.
- **Plaintext logs:** structured JSON logs are parsed as best-effort text; timestamped line logs and stack traces work best.
- **Generated patches:** like any LLM-assisted fix, the diff should be reviewed before merging. IncidentLens gives reviewers the evidence, test output and full diff in one place.

---

## Tests

```bash
npm test
```

Unit tests cover the deterministic log parser (clustering, field correlation, frame normalisation) and skip any network calls.

---

## Buildathon notes

- **Track:** Indie
- **Built:** December 16–20, 2026, for the Fireworks Ultra-fast Buildathon
- **AI assistance disclosure:** written with an AI coding agent as pair programmer during the build week; the runtime uses Fireworks Nexus Auto for all model calls. See `docs/submission.md` for the full overview and `docs/demo-script.md` for the video walkthrough.

## License

MIT — see [LICENSE](LICENSE).
