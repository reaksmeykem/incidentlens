# Nexus usage evidence recorded by IncidentLens

> This is **supporting evidence**, not a replacement for the official private proof:
> the buildathon rules also require a redacted screenshot from the builder's Nexus
> dashboard at https://nexus.fireworks.ai/routing (see the checklist at the bottom).

Every model call made by IncidentLens goes to Fireworks Nexus with `model: "auto"`.
The figures below come straight from the `model`, `usage` and `cost` fields of the
Fireworks API responses, recorded during the build window (December 16, 2026, UTC).

## Recorded production/demo runs

| Run | Time (UTC) | Nexus calls | Routed models observed | Tokens | Nexus cost |
| --- | --- | --- | --- | --- | --- |
| CLI demo (`docs/sample-report.json`) | 2026-12-16 06:46 | 4 | `deepseek-v4p1-flash-1214-ultrafast`, `glm-5p3` | 18,953 | $0.01795 |
| UI demo (final recorded run) | 2026-12-16 06:47 | 4 | `glm-5p3`, `deepseek-v4p1-flash-1214-ultrafast` | 17,949 | $0.01957 |
| Earlier UI demo (with one patch revision) | 2026-12-16 06:40 | 5 | `glm-5p3`, `deepseek-v4p1-flash-1214-ultrafast` | 28,971 | $0.04301 |
| **Total (recorded runs)** | | **13** | | **65,873** | **$0.08053** |

Per-step detail for the captured CLI run (`docs/sample-report.json`):

| # | Step | Requested | Routed model | Latency | Tokens | Cost |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | incident triage | auto | deepseek-v4p1-flash-1214-ultrafast | 1.60s | 3,522 | $0.00165 |
| 2 | root cause analysis | auto | deepseek-v4p1-flash-1214-ultrafast | 3.98s | 7,184 | $0.00650 |
| 3 | regression test generation | auto | deepseek-v4p1-flash-1214-ultrafast | 1.43s | 4,139 | $0.00260 |
| 4 | patch generation | auto | glm-5p3 | 4.67s | 4,108 | $0.00719 |

Per-step detail for the final recorded UI run:

| # | Step | Requested | Routed model | Latency | Tokens | Cost |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | incident triage | auto | glm-5p3 | 4.14s | 3,522 | $0.00524 |
| 2 | root cause analysis | auto | deepseek-v4p1-flash-1214-ultrafast | 2.60s | — | $0.00544 |
| 3 | regression test generation | auto | glm-5p3 | 5.51s | — | $0.00643 |
| 4 | patch generation | auto | deepseek-v4p1-flash-1214-ultrafast | 1.66s | — | $0.00248 |

## How this activity connects to the project

- The builder installed the **Nexus CLI** on the build machine and signed in to the
  the builder's registered Nexus account (the credential is stored in the OS keyring
  and was also used to call the Fireworks inference API).
- IncidentLens sends **every** reasoning step of its pipeline (triage, root cause,
  regression test, patch, and any revision) to the Fireworks inference API with
  `model: "auto"`, so Nexus routed each call.
- The UI and the generated report display a **Nexus routing ledger** with the routed
  model, latency, tokens and cost for every call, plus totals. This ledger is the
  source of the numbers above.
- Observed routing during the build: `deepseek-v4p1-flash-1214-ultrafast` and
  `glm-5p3` handled different steps in the same incident, and the assignment varied
  between runs without code changes.

## Still needed from your dashboard (official private proof)

1. Sign in at https://nexus.fireworks.ai/routing with the registered Nexus account.
2. Select the build window date range (Dec 14–20, 2026).
3. Capture **Nexus Usage** (by model) and **Cost** views; include estimated savings if shown.
4. Redact keys, payment details and unrelated personal data.
5. Upload it through the private channel indicated in the HackerSquad submission form.
