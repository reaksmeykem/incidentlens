# Official Buildathon submission — updated instructions (Dec 18, 2026)

## What changed (from organizers' emails & official dashboard)

1. **HackerSquad-only submissions will not be reviewed.** The official Buildathon website is the system of record. You must have an **approved registration on https://ultra-fast-buildathon.fireworks.ai** and submit the project + demo video through the official submission process once it opens.
2. **Your registration is already approved** (verified on the official dashboard):
   - Application: **Approved**
   - Track: **Indie**
   - Model option: **Nexus Auto — open-weights only**
   - Builder: Reaksmey Dev (solo)
3. **Official project submissions open Friday, December 18 (Pacific time).** Organizers will email approved builders with the official submission instructions/link.
4. **Deadline moved earlier:** Sunday, December 20, **8:59 PM PST** = **Monday, December 21, 04:59 UTC** = **Monday, December 21, 11:59 AM Phnom Penh** (was Dec 21, 07:59 UTC).
5. **AI-generated videos and voices are NOT permitted in project submissions or demos.** Record the demo using **your own real voice**, in whichever language you are most comfortable with (Khmer or English are both fine).
6. **Nexus usage proof:** include redacted Nexus Analytics + Savings dashboard screenshots (Dec 14–16: 136.10M tokens across deepseek-v4p1-flash-1017, glm-5p3-flash, deepseek-v4p1-flash-1214, glm-5p3; $60 spend vs est. $680, $620 saved, 96% cache hit rate), a short note on how you used Nexus, via the designated private channel when the official submission form provides it.

## Actions taken Dec 18

- Verified official registration is **Approved** on the dashboard (`https://ultra-fast-buildathon.fireworks.ai/dashboard`).
- Replied (Reply all) to Emilie Terebessy / HackerSquad `event-ops@hackersquad.io` at 04:23 UTC on Dec 18 confirming the approved official registration and that we will submit through the official process once it opens.

## Remaining steps (in order)

1. **Wait for / watch the official submission email** from Fireworks/HackerSquad (check Gmail throughout Friday Dec 18 PT). Also check https://ultra-fast-buildathon.fireworks.ai/dashboard for a "Submit project" button.
2. **Record a new demo video with Reaksmey's own voice** (see script below) showing the problem, a live run on screen, and how Nexus Auto was used. The existing AI-narrated `docs/demo/incidentlens-demo.mp4` cannot be used for the official demo; keep it only as a reference.
3. **Submit the official form** with: project name/overview, public repo `https://github.com/reaksmeykem/incidentlens`, the own-voice demo video, builder/track info, AI-assistance disclosure, and the Nexus usage proof screenshots + note.
4. **Do not rely on the HackerSquad project page** for judging (it can stay live as an extra showcase).

## Own-voice demo script — English (~75–90 seconds)

Record your screen while the IncidentLens app runs and speak naturally; no AI voice or AI avatar.

> Hi, I'm Reaksmey Dev from Cambodia. I built IncidentLens for the Fireworks Ultra-fast Buildathon with HackerSquad. IncidentLens is an automated incident responder for Node.js teams: you give it production logs and a repository, and it finds the root cause, writes a failing regression test, patches the code, and proves the fix with the full test suite.
>
> Here's the ShopLite demo. I press Run IncidentLens. First, a deterministic parser clusters the logs into error signatures. Then Fireworks Nexus Auto takes over for triage, root-cause analysis, generating the regression test, and writing the patch. IncidentLens checks every evidence quote against the real source line and runs the test in a sandbox. The generated test fails on the buggy code, then the patch makes the entire suite pass.
>
> This is the verified report: evidence quotes, the one-line fix, before/after tests, and the Nexus routing ledger showing which model Nexus chose for each step, latency, tokens, and total cost — about two cents.
>
> My favorite feature about Fireworks Nexus is Nexus Auto's routing ledger. I requested model auto every time, and Nexus picked the right model for each step; Ultra-fast made writing tests and patches really fast. The code is public at github.com/reaksmeykem/incidentlens. Thank you!

## Own-voice demo script — Khmer (~75–90 seconds)

> សួស្តី! ខ្ញុំឈ្មោះ រ៉ាក់ស្មី ដេវ មកពីប្រទេសកម្ពុជា។ ខ្ញុំបានបង្កើត IncidentLens សម្រាប់ Fireworks Ultra-fast Buildathon ជាមួយ HackerSquad។ IncidentLens ជាឧបករណ៍ជួយក្រុមអភិវឌ្ឍន៍ដោះស្រាយបញ្ហាប្រព័ន្ធ៖ អ្នកគ្រាន់តែផ្តល់ log និង repository ហើយវារកមូលហេតុ សរសេរ regression test ជួសជុលកូដ និងបញ្ជាក់ថា fix ដំណើរការដោយធ្វើឱ្យ test ទាំងអស់ជាប់។
>
> នេះជា demo ShopLite។ ខ្ញុំចុច Run IncidentLens។ ដំបូង parser បែងចែក log បន្ទាប់មក Fireworks Nexus Auto ធ្វើ triage រកមូលហេតុ សរសេរ regression test និងសរសេរ patch។ IncidentLens ពិនិត្យភស្តុតាងនីមួយៗធៀបនឹងកូដពិត ហើយរត់ test ក្នុង sandbox។ test បរាជ័យលើកូដបញ្ហា ហើយបន្ទាប់ពីដាក់ patch test ទាំងអស់ជាប់វិញ។
>
> នេះជារបាយការណ៍ដែលបានផ្ទៀងផ្ទាត់៖ ភស្តុតាង ការជួសជុលមួយបន្ទាត់ លទ្ធផល test មុននិងក្រោយ និង Nexus routing ledger ដែលបង្ហាញថា Nexus ជ្រើសរើស model ណាសម្រាប់ជំហាននីមួយៗ ពេលប៉ុន្មាន token ប៉ុន្មាន និងថ្លៃសរុបប្រហែលពីរសេន។
>
> អ្វីដែលខ្ញុំចូលចិត្តបំផុតអំពី Fireworks Nexus គឺ Nexus Auto's routing ledger។ ខ្ញុំប្រើ model auto គ្រប់ពេល ហើយ Nexus ជ្រើសរើស model ដ៏សមស្របសម្រាប់ជំហាននីមួយៗ។ Ultra-fast ជួយឱ្យការសរសេរ test និង patch លឿនណាស់។ កូដនៅ github.com/reaksmeykem/incidentlens។ សូមអរគុណ!

## Video recording tips

- Keep it clearly under 3 minutes (60–90 seconds is plenty).
- Show the actual app running on screen with a real input (ShopLite logs → Run IncidentLens → verified report + Nexus routing ledger).
- Speak in your real voice; no TTS/AI voice, no AI-generated avatar.
- If recording separately: record your screen first, then read the script as a voice memo and send both to Capy to combine.
