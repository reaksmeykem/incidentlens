# IncidentLens — Demo video script (≈ 2 min 30 s)

**Before recording:** run `npm start` in the project, open http://localhost:4173, and make sure the browser zoom is 100%. Have the ShopLite demo tab selected. Do a warm-up run first so nothing surprises you; then reload the page and record.

---

## Scene 1 — The problem (0:00–0:25)

**On screen:** the IncidentLens landing page with the ShopLite demo card visible (`View raw logs` closed).

**Voiceover:**
> "It's 3 a.m. Checkout is throwing 500s for some customers. You have a log file and a codebase — and you have to triage, reproduce, fix, and prove the fix before anyone can go back to bed. This is IncidentLens: an automated incident responder that closes that loop with Fireworks Nexus."

## Scene 2 — The input (0:25–0:40)

**On screen:** click **View raw logs** to show a slice of `checkout-errors.log`, scroll briefly, close it. Mention the scenario card.

**Voiceover:**
> "Here's the ShopLite storefront: 78 log lines from one morning. Most of them are noise — successful orders, warnings, a 400 for an unsupported country. But five identical HTTP 500s are hiding in there. That's all IncidentLens needs: the logs and the repo."

## Scene 3 — Live run walkthrough (0:40–1:25)

**On screen:** press **Run IncidentLens**. Let the timeline play. Point the cursor at each stage as it turns green, and at the Nexus chips showing the routed model, latency and cost. Keep the Live log visible.

**Voiceover:**
> "Step one is a deterministic parser: 78 lines collapse into six error events and two signatures. The five-time crash in `shipping.js` clearly dominates.
>
> Now the reasoning starts, and every call goes to Fireworks Nexus with model auto. Nexus picks the model for each step — here it routed triage to an ultra-fast model for a quick read of the incident. The root-cause step gets deeper reasoning; IncidentLens reads the source and verifies every cited evidence line against the real file.
>
> Next it writes a regression test and runs it in a sandbox copy of the repo. The test has to fail on the buggy code — and it does. That's the reproduction gate.
>
> Then it patches the code, reruns the regression test and the full suite. If anything fails, the output goes back to Nexus for a revision. Here it's green."

## Scene 4 — The report (1:25–2:05)

**On screen:** after the report renders, scroll through:
- Hero: severity, "Fix verified by tests", root-cause confidence, Nexus calls and spend.
- Root cause card: scroll the evidence list showing ✓ verified `src/shipping.js:23` and the quote `KH: 'sea',`.
- Verification card: the four rows — baseline passing, regression failed on buggy code, regression passes after patch, full suite passes.
- Patch card: the diff changing `KH: 'sea'` to `KH: 'APAC'`.
- Nexus routing ledger: point at the routed models, latency, tokens, total cost.

**Voiceover:**
> "Here's the whole incident in one report. The root cause: Cambodia is mapped to a shipping zone called `sea`, which doesn't exist in the rate table. The evidence quotes are verified against the actual source lines.
>
> Verification is executable: the existing ten tests passed before we started, the new regression test failed on the buggy code, and after the patch all twelve pass. The patch is a one-line data fix.
>
> And here's the Nexus routing ledger: every step, which model Nexus chose, latency, tokens, and the total cost of resolving this incident — about one cent."

## Scene 5 — Nexus feature + close (2:05–2:30)

**On screen:** hover over the routing ledger; optionally press **Download report.md** to show the button.

**Voiceover:**
> "My favorite feature about Fireworks Nexus is Nexus Auto's routing ledger. I requested model auto for every call, and Nexus decided which model handled triage, which handled root-cause reasoning, and which wrote and revised the patch. As a solo developer, that's exactly the judgment call I don't want to hard-code — and the router made a multi-model incident response cost about a cent.
>
> IncidentLens is open source, built for the Fireworks Ultra-fast Buildathon. Thanks for watching."

---

## Backup notes for narration

- If a run takes a revision on camera, that's a feature, not a bug: say "here the patch failed the suite, so IncidentLens sent the failure back to Nexus for a revision — and this is the revised patch that passes."
- Avoid promising a specific exact runtime; say "seconds" instead. Demo runs have taken between ~10 and ~50 seconds depending on Nexus routing.
- The repo, code and pipeline are identical on the CLI: `npm run demo -- --out report.md` produces the same report in Markdown.
