// Guided live demo for recording with the official buildathon studio.
// Open /?guided=1: the page runs the ShopLite incident, scrolls through the report and
// shows each narration line as a caption so the presenter can read it aloud.
(function () {
  'use strict';

  const params = new URLSearchParams(location.search);
  if (!params.has('guided')) return;

  const SPEED = Math.max(0.25, Math.min(8, Number(params.get('speed')) || 1));
  const LEAD_SECONDS = 3;
  const TOTAL_SECONDS = 143.2;

  const CSS = `
#capy-zoom { zoom: 0.86; }
#capy-caption {
  position: fixed; left: 50%; bottom: 18px; transform: translateX(-50%);
  max-width: min(1760px, 92vw); width: max-content; padding: 12px 30px; border-radius: 16px;
  background: rgba(6,10,20,.88); border: 1px solid rgba(255,255,255,.16);
  box-shadow: 0 12px 44px rgba(0,0,0,.55); color: #fff;
  font-family: Inter, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  font-size: 26px; line-height: 1.38; font-weight: 500; text-align: center; letter-spacing: .1px;
  z-index: 2147483000; opacity: 0; transition: opacity .22s ease; pointer-events: none;
}
#capy-caption.on { opacity: 1; }
#capy-cursor {
  position: fixed; left: 0; top: 0; width: 20px; height: 20px; margin: -10px 0 0 -10px;
  border-radius: 50%; background: #fff; border: 2px solid rgba(10,14,26,.9);
  box-shadow: 0 3px 10px rgba(0,0,0,.5), 0 0 0 1px rgba(255,255,255,.25);
  z-index: 2147483200; opacity: 0; pointer-events: none;
  transition: transform .22s cubic-bezier(.2,.7,.3,1), opacity .2s ease;
}
#capy-cursor.on { opacity: 1; }
.capy-ripple {
  position: fixed; width: 20px; height: 20px; margin: -10px 0 0 -10px; border-radius: 50%;
  border: 3px solid #ffb224; z-index: 2147483199; pointer-events: none;
  animation: capyRipple .55s ease-out forwards;
}
@keyframes capyRipple { from { transform: scale(.4); opacity: .95; } to { transform: scale(2.8); opacity: 0; } }
#capy-end {
  position: fixed; inset: 0; z-index: 2147483300; display: flex; flex-direction: column;
  align-items: center; justify-content: center; text-align: center; gap: 18px;
  background: radial-gradient(900px 520px at 50% 10%, rgba(255,122,61,.26), transparent 65%),
              linear-gradient(165deg, #0c1122 0%, #070a15 58%, #05070f 100%);
  color: #fff; font-family: Inter, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  opacity: 0; transition: opacity .6s ease; pointer-events: none;
}
#capy-end.on { opacity: 1; }
#capy-end .end-brand { display: flex; align-items: center; gap: 18px; }
#capy-end .end-name {
  font-size: 72px; font-weight: 800; letter-spacing: -.02em;
  background: linear-gradient(92deg, #ffb224, #ff7a3d 55%, #ff3d6e);
  -webkit-background-clip: text; background-clip: text; color: transparent;
}
#capy-end .end-tag { font-size: 27px; color: #ffb224; font-weight: 600; letter-spacing: .01em; }
#capy-end .end-rule { width: 340px; height: 1px; background: linear-gradient(90deg, transparent, rgba(255,255,255,.35), transparent); margin: 12px 0; }
#capy-end .end-repo { font-size: 40px; font-weight: 650; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
#capy-end .end-repo span { color: #9fb0c9; font-weight: 500; font-size: 30px; font-family: Inter, system-ui, sans-serif; }
#capy-end .end-meta { font-size: 24px; color: #b8c4d8; line-height: 1.5; }
#capy-end .end-thanks { font-size: 30px; font-weight: 600; margin-top: 8px; color: #fff; }
.capy-focus {
  outline: 3px solid #ffb224 !important; outline-offset: 3px;
  box-shadow: 0 0 0 5px rgba(255,178,36,.16), 0 0 34px rgba(255,122,61,.5) !important;
  border-radius: 14px; transition: box-shadow .25s ease, outline-color .25s ease;
}
tr.capy-row-focus > td { background: rgba(255,178,36,.16) !important; }
tr.capy-row-focus > td:first-child { box-shadow: inset 3px 0 0 #ffb224; }
.capy-chip-focus { outline: 2px solid #ffb224 !important; outline-offset: 2px; box-shadow: 0 0 18px rgba(255,178,36,.55) !important; }
.evidence-item.capy-item-focus { outline: 2px solid rgba(255,178,36,.92); outline-offset: 3px; border-radius: 12px; box-shadow: 0 0 22px rgba(255,178,36,.22); }
.step.capy-focus { background: rgba(255,178,36,.09) !important; }
#guided-start, #guided-count {
  position: fixed; inset: 0; z-index: 2147483600; display: flex; align-items: center; justify-content: center;
  background: radial-gradient(900px 520px at 50% 8%, rgba(255,122,61,.22), transparent 62%),
              linear-gradient(165deg, #0c1122 0%, #070a15 58%, #05070f 100%);
  color: #fff; font-family: Inter, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  text-align: center;
}
#guided-start .gs-card { max-width: 860px; padding: 24px; }
#guided-start .gs-kicker { color: #ffb224; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; font-size: 16px; }
#guided-start h1 { font-size: 56px; margin: 14px 0 12px; letter-spacing: -.02em; }
#guided-start p { font-size: 22px; line-height: 1.5; color: #c8d3e4; margin: 0 auto 18px; max-width: 760px; }
#guided-start .gs-small { font-size: 18px; color: #93a3ba; margin-top: 18px; }
#guided-start button {
  font: inherit; font-size: 24px; font-weight: 700; color: #1a0d02; cursor: pointer;
  background: linear-gradient(92deg, #ffb224, #ff7a3d); border: 0; border-radius: 14px; padding: 16px 34px;
  box-shadow: 0 10px 34px rgba(255,122,61,.4);
}
#guided-count { background: rgba(5,7,15,.94); font-size: 200px; font-weight: 800; color: #ffb224; }
#guided-done {
  position: fixed; top: 16px; left: 50%; transform: translateX(-50%); z-index: 2147483700;
  background: rgba(6,10,20,.94); border: 1px solid rgba(255,178,36,.6); color: #fff;
  font-family: Inter, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  font-size: 22px; font-weight: 600; padding: 12px 24px; border-radius: 14px;
  box-shadow: 0 12px 40px rgba(0,0,0,.5); display: none;
}
#guided-done.on { display: block; }
#guided-err {
  position: fixed; top: 16px; left: 50%; transform: translateX(-50%); z-index: 2147483700;
  background: rgba(120,20,30,.96); border: 1px solid rgba(255,120,120,.7); color: #fff;
  font-family: Inter, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  font-size: 20px; font-weight: 600; padding: 12px 24px; border-radius: 14px; display: none;
}
#guided-err.on { display: block; }
`;

  const MARK = `<svg viewBox="0 0 40 40" width="62" height="62" fill="none"><rect width="40" height="40" rx="11" fill="url(#cg)"/><path d="M7 22h5l3.5-10L20.5 30l3.5-9 2.5 2h6.5" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><defs><linearGradient id="cg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse"><stop stop-color="#ff7a3d"/><stop offset="1" stop-color="#ff3d6e"/></linearGradient></defs></svg>`;

  const BEATS = [
    { id: 1, start: 0.30, end: 12.20, text: "Hi, I'm Reaksmey Dev from Cambodia. I built IncidentLens for the Fireworks Ultra-fast Buildathon with HackerSquad." },
    { id: 2, start: 12.84, end: 20.27, text: 'IncidentLens is an automated incident responder for Node.js teams.' },
    { id: 3, start: 20.82, end: 37.44, text: 'You give it production logs and a repository, and it finds the root cause, writes a failing regression test, patches the code, and proves the fix with the full test suite.' },
    { id: 4, start: 37.80, end: 43.18, text: "Here's the ShopLite demo. I press Run IncidentLens." },
    { id: 5, start: 43.66, end: 54.59, text: 'First, a deterministic parser clusters the logs into error signatures.' },
    { id: 6, start: 55.48, end: 71.51, text: 'Then Fireworks Nexus Auto takes over for triage, root-cause analysis, generating the regression test, and writing the patch.' },
    { id: 7, start: 72.90, end: 83.11, text: 'IncidentLens checks every evidence quote against the real source line, and runs the tests in a sandbox.' },
    { id: 8, start: 84.92, end: 92.21, text: 'The generated test fails on the buggy code — then the patch makes the entire suite pass.' },
    { id: 9, start: 93.54, end: 100.38, text: 'This is the verified report: evidence quotes, the one-line fix, and before-and-after tests.' },
    { id: 10, start: 101.88, end: 114.97, text: 'And this is the Nexus routing ledger: which model Nexus chose for each step, latency, tokens, and total cost — about two cents.' },
    { id: 11, start: 115.60, end: 131.76, text: "My favorite feature about Fireworks Nexus is Nexus Auto's routing ledger. I requested model auto every time, and Nexus picked the right model for each step." },
    { id: 12, start: 132.74, end: 141.90, text: '' },
  ];

  let cap, cur, end, zoom, startOverlay, countOverlay, doneBar, errBar;
  let scrollAnim = 0;
  let timers = [];
  let started = false;
  let failed = false;

  const absTop = (el) => el.getBoundingClientRect().top + window.scrollY;
  const cardByTitle = (needle) =>
    [...document.querySelectorAll('#report .card')].find((c) =>
      (c.querySelector('.card-title')?.textContent || '').includes(needle)
    ) || null;
  const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
  const animateScroll = (targetY, durationMs) => {
    const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const to = Math.min(max, Math.max(0, targetY));
    const from = window.scrollY;
    if (Math.abs(to - from) < 2) { window.scrollTo(0, to); return 0; }
    const dur = Math.max(260, Math.min(1100, durationMs || Math.abs(to - from) * 0.32 + 240));
    const id = ++scrollAnim;
    const start = performance.now();
    const step = (now) => {
      if (id !== scrollAnim) return;
      const p = Math.min(1, (now - start) / dur);
      window.scrollTo(0, from + (to - from) * easeInOut(p));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    return dur;
  };

  const capi = {
    caption(text, on) {
      if (text !== undefined && text !== null) cap.textContent = text;
      cap.classList.toggle('on', !!on);
    },
    cursor(on) { cur.classList.toggle('on', !!on); },
    endcard(on) { end.classList.toggle('on', !!on); },
    moveCursor(x, y) { cur.style.transform = `translate(${x}px, ${y}px)`; },
    ripple(x, y) {
      const r = document.createElement('div');
      r.className = 'capy-ripple';
      r.style.left = x + 'px';
      r.style.top = y + 'px';
      document.body.appendChild(r);
      setTimeout(() => r.remove(), 700);
    },
    goto(sel, pad = 110) {
      const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
      if (!el) return { ok: false };
      return { ok: true, durMs: animateScroll(absTop(el) - pad) };
    },
    gotoCard(title, pad = 110) {
      const el = cardByTitle(title);
      if (!el) return { ok: false };
      return { ok: true, durMs: animateScroll(absTop(el) - pad) };
    },
    focus(sel, on = true, extraClass = 'capy-focus') {
      const els = typeof sel === 'string' ? [...document.querySelectorAll(sel)] : [sel];
      els.forEach((el) => el && el.classList.toggle(extraClass, !!on));
    },
    focusCard(title, on = true, extraClass = 'capy-focus') {
      const el = cardByTitle(title);
      if (el) el.classList.toggle(extraClass, !!on);
    },
    focusSeq(sel, index, on = true, extraClass = 'capy-chip-focus') {
      const el = document.querySelectorAll(sel)[index];
      if (el) el.classList.toggle(extraClass, !!on);
    },
    focusStep(step, on = true) {
      const el = document.querySelector(`.step[data-step="${step}"]`);
      if (el) el.classList.toggle('capy-focus', !!on);
    },
    clearHighlights() {
      document.querySelectorAll('.capy-focus, .capy-row-focus, .capy-chip-focus, .capy-item-focus').forEach((el) =>
        el.classList.remove('capy-focus', 'capy-row-focus', 'capy-chip-focus', 'capy-item-focus')
      );
    },
    reportReady() { return !!document.querySelector('.report-hero'); },
  };

  function waitReport() {
    return new Promise((resolve) => {
      if (capi.reportReady()) return resolve(true);
      const t0 = performance.now();
      const tick = () => {
        if (capi.reportReady()) return resolve(true);
        if (performance.now() - t0 > 32000) return resolve(false);
        setTimeout(tick, 150);
      };
      setTimeout(tick, 150);
    });
  }

  function showError(msg) {
    failed = true;
    errBar.textContent = msg;
    errBar.classList.add('on');
  }

  function buildEvents() {
    const E = [];
    const add = (t, fn) => E.push({ t, fn });
    const capOn = (b) => add(b.start, () => capi.caption(b.text, true));
    const capOff = (b) => add(b.end, () => capi.caption(null, false));
    const focus = (t, sel, on = true, cls = 'capy-focus') => add(t, () => capi.focus(sel, on, cls));
    const focusCard = (t, title, on = true) => add(t, () => capi.focusCard(title, on));
    const focusSeq = (t, sel, index, on = true, cls = 'capy-row-focus') => add(t, () => capi.focusSeq(sel, index, on, cls));
    const stepFocus = (t, step, on = true) => add(t, () => {
      document.querySelectorAll('.step.capy-focus').forEach((el) => el.classList.remove('capy-focus'));
      capi.focusStep(step, on);
    });
    const clearAll = (t) => add(t, () => capi.clearHighlights());
    const cursor = (t, on) => add(t, () => capi.cursor(on));
    const goto = (t, sel, pad) => add(t, async () => {
      if (!(await waitReport())) return showError('The live run did not finish in time. Stop recording, reload this page and try again.');
      if (!failed) capi.goto(sel, pad);
    });
    const gotoCard = (t, title, pad) => add(t, async () => {
      if (!(await waitReport())) return showError('The live run did not finish in time. Stop recording, reload this page and try again.');
      if (!failed) capi.gotoCard(title, pad);
    });

    // Beat 1 — intro on the landing page
    capOn(BEATS[0]); capOff(BEATS[0]);
    focus(7.40, '#nexus-pill', true);
    clearAll(12.55);

    // Beat 2 — what it is; peek at the raw logs
    capOn(BEATS[1]); capOff(BEATS[1]);
    add(14.40, async () => {
      capi.cursor(true);
      const el = document.querySelector('.logs-preview summary');
      if (!el) return;
      const b = el.getBoundingClientRect();
      capi.moveCursor(b.left + b.width / 2, b.top + b.height / 2);
      await sleep(420);
      if (!failed) { capi.ripple(b.left + b.width / 2, b.top + b.height / 2); el.click(); }
    });
    cursor(15.40, false);
    add(19.20, async () => {
      capi.cursor(true);
      const el = document.querySelector('.logs-preview summary');
      if (!el) return;
      const b = el.getBoundingClientRect();
      capi.moveCursor(b.left + b.width / 2, b.top + b.height / 2);
      await sleep(420);
      if (!failed) { capi.ripple(b.left + b.width / 2, b.top + b.height / 2); el.click(); }
    });
    cursor(19.85, false);

    // Beat 3 — walk the pipeline stepper
    capOn(BEATS[2]); capOff(BEATS[2]);
    stepFocus(21.30, 'parse', true);
    stepFocus(26.00, 'rca', true);
    stepFocus(28.10, 'reproduce', true);
    stepFocus(32.10, 'patch', true);
    stepFocus(34.60, 'verify', true);
    clearAll(37.40);

    // Beat 4 — ShopLite demo, press Run IncidentLens
    capOn(BEATS[3]); capOff(BEATS[3]);
    focus(38.10, '.scenario-card', true);
    add(40.30, () => { capi.clearHighlights(); capi.focus('#run-btn', true); });
    add(41.05, async () => {
      const btn = document.querySelector('#run-btn');
      if (!btn) return;
      const b = btn.getBoundingClientRect();
      const x = b.left + b.width / 2;
      const y = b.top + b.height / 2;
      capi.cursor(true);
      capi.moveCursor(x, y);
      await sleep(480);
      if (failed) return;
      capi.ripple(x, y);
      btn.click();
    });
    add(42.35, () => capi.clearHighlights());
    cursor(42.75, false);

    // Beat 5 — deterministic parser (live run in progress)
    capOn(BEATS[4]); capOff(BEATS[4]);
    focus(44.10, '#stage-parse', true);
    focus(48.80, '#stage-parse', false);

    // Beat 6 — Nexus Auto takes over: report hero, root cause, regression test, patch
    capOn(BEATS[5]); capOff(BEATS[5]);
    goto(55.60, '.report-hero', 110);
    focus(55.75, '.report-hero', true);
    focus(59.40, '.report-hero', false);
    gotoCard(63.70, 'Root cause', 110);
    focusCard(63.85, 'Root cause', true);
    focusCard(65.70, 'Root cause', false);
    gotoCard(65.80, 'Regression test', 110);
    focusCard(65.95, 'Regression test', true);
    focusCard(69.55, 'Regression test', false);
    gotoCard(69.70, 'Patch', 110);
    focusCard(69.85, 'Patch', true);
    focusCard(72.60, 'Patch', false);

    // Beat 7 — evidence quotes verified, then tests in the sandbox
    capOn(BEATS[6]); capOff(BEATS[6]);
    goto(73.05, '.evidence-list', 130);
    [73.25, 73.87, 74.49, 75.11, 75.73, 76.35].forEach((t, i) => focusSeq(t, '.evidence-item', i, true, 'capy-item-focus'));
    goto(79.90, '.tests-table', 110);
    focusCard(80.05, 'Verification', true);
    focusCard(84.60, 'Verification', false);

    // Beat 8 — buggy-code failure row, then full suite pass row
    capOn(BEATS[7]); capOff(BEATS[7]);
    focusSeq(85.90, '.tests-table tbody tr', 1, true, 'capy-row-focus');
    focusSeq(88.05, '.tests-table tbody tr', 1, false, 'capy-row-focus');
    focusSeq(88.20, '.tests-table tbody tr', 3, true, 'capy-row-focus');
    focusSeq(93.10, '.tests-table tbody tr', 3, false, 'capy-row-focus');

    // Beat 9 — verified report: evidence quotes, one-line fix, before/after tests
    capOn(BEATS[8]); capOff(BEATS[8]);
    goto(93.62, '.report-hero', 110);
    focus(93.75, '.report-hero', true);
    focus(95.20, '.report-hero', false);
    goto(95.30, '.evidence-list', 130);
    gotoCard(97.15, 'Patch', 110);
    focus(97.30, '.code-block.tall', true);
    focus(98.85, '.code-block.tall', false);
    goto(99.00, '.tests-table', 110);
    focusCard(99.15, 'Verification', true);
    focusSeq(99.25, '.tests-table tbody tr', 1, true, 'capy-row-focus');
    focusSeq(99.55, '.tests-table tbody tr', 3, true, 'capy-row-focus');
    clearAll(101.60);

    // Beat 10 — Nexus routing ledger
    capOn(BEATS[9]); capOff(BEATS[9]);
    gotoCard(102.00, 'Nexus routing ledger', 110);
    focusCard(102.15, 'Nexus routing ledger', true);
    [105.60, 106.35, 107.10, 107.85].forEach((t, i) => focusSeq(t, '.routing-table tbody tr', i, true, 'capy-row-focus'));
    add(110.30, () => [0, 1, 2, 3].forEach((i) => capi.focusSeq('.routing-table tbody tr', i, false, 'capy-row-focus')));
    focusSeq(112.10, '.routing-table tbody tr', 4, true, 'capy-row-focus');

    // Beat 11 — favorite feature: routing ledger, model auto, routed models
    capOn(BEATS[10]); capOff(BEATS[10]);
    add(124.00, () => capi.focusSeq('.routing-table tbody tr', 4, false, 'capy-row-focus'));
    focus(124.10, '.nexus-note', true);
    focus(128.45, '.nexus-note', false);
    [128.60, 129.25, 129.90, 130.55].forEach((t, i) => focusSeq(t, '.routing-table .model-chip', i, true, 'capy-chip-focus'));

    // Beat 12 — end card
    clearAll(132.55);
    cursor(132.60, false);
    add(132.74, () => capi.endcard(true));
    add(TOTAL_SECONDS, () => doneBar.classList.add('on'));

    return E.sort((a, b) => a.t - b.t);
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));

  function inject() {
    const style = document.createElement('style');
    style.id = 'capy-style';
    style.textContent = CSS;
    document.head.appendChild(style);

    zoom = document.createElement('div');
    zoom.id = 'capy-zoom';
    while (document.body.firstChild) zoom.appendChild(document.body.firstChild);
    document.body.appendChild(zoom);

    cap = document.createElement('div');
    cap.id = 'capy-caption';
    document.body.appendChild(cap);

    cur = document.createElement('div');
    cur.id = 'capy-cursor';
    document.body.appendChild(cur);

    end = document.createElement('div');
    end.id = 'capy-end';
    end.innerHTML = `
      <div class="end-brand">${MARK}<span class="end-name">IncidentLens</span></div>
      <div class="end-tag">logs → root cause → verified fix</div>
      <div class="end-rule"></div>
      <div class="end-repo"><span>github.com/</span>reaksmeykem/incidentlens</div>
      <div class="end-meta">Built for the Fireworks Ultra-fast Buildathon · Indie track<br/>Every reasoning step routed through Fireworks Nexus Auto</div>
      <div class="end-thanks">Thank you!</div>`;
    document.body.appendChild(end);

    startOverlay = document.createElement('div');
    startOverlay.id = 'guided-start';
    startOverlay.innerHTML = `
      <div class="gs-card">
        <div class="gs-kicker">Guided live demo · about 2 min 20 s</div>
        <h1>IncidentLens live demo</h1>
        <p>Turn on your camera and microphone and share this tab in the studio first. Click <strong>Start Recording</strong> in the studio, wait until it shows <strong>Recording</strong>, then switch back to this tab: the demo starts after a 3-second countdown.</p>
        <p>The page runs the ShopLite incident, scrolls through the report and shows each line to read aloud. Just read each caption as it appears.</p>
        <button id="guided-start-btn" type="button">▶ Start demo now</button>
        <p class="gs-small">Your microphone is the only audio. If the countdown does not start by itself, press the button.</p>
      </div>`;
    document.body.appendChild(startOverlay);

    countOverlay = document.createElement('div');
    countOverlay.id = 'guided-count';
    countOverlay.style.display = 'none';
    document.body.appendChild(countOverlay);

    doneBar = document.createElement('div');
    doneBar.id = 'guided-done';
    doneBar.textContent = '✓ Demo complete — switch back to the studio tab and stop recording.';
    document.body.appendChild(doneBar);

    errBar = document.createElement('div');
    errBar.id = 'guided-err';
    document.body.appendChild(errBar);

    document.getElementById('guided-start-btn').addEventListener('click', () => begin(true));

    Element.prototype.scrollIntoView = function () {};
    window.scrollTo(0, 0);

    let wasHidden = document.visibilityState === 'hidden';
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') wasHidden = true;
      else if (wasHidden && !started && !failed) begin(false);
    });
  }

  async function countdown() {
    countOverlay.style.display = 'flex';
    startOverlay.style.display = 'none';
    for (let n = LEAD_SECONDS; n >= 1; n--) {
      countOverlay.textContent = String(n);
      await sleep(1000 / SPEED);
    }
    countOverlay.style.display = 'none';
  }

  async function begin(manual) {
    if (started || failed) return;
    started = true;
    // wait for the scenario to load and the app to be idle
    const tWait = performance.now();
    while (performance.now() - tWait < 12000) {
      const logs = document.querySelector('#scenario-logs');
      if (logs && logs.textContent && logs.textContent.length > 50) break;
      await sleep(120);
    }
    await countdown();
    if (failed) return;
    const t0 = performance.now();
    for (const e of buildEvents()) {
      const delay = t0 + (e.t * 1000) / SPEED - performance.now();
      const id = setTimeout(() => {
        if (failed) return;
        try { e.fn(); } catch (err) { showError('Demo error: ' + (err && err.message ? err.message : err)); }
      }, Math.max(0, delay));
      timers.push(id);
    }
  }

  function boot() {
    inject();
    if (params.get('autostart') === '1') begin(false);
  }

  if (document.readyState === 'complete' || document.readyState === 'interactive') setTimeout(boot, 0);
  else window.addEventListener('DOMContentLoaded', () => setTimeout(boot, 0));
})();
