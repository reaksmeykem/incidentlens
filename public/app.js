'use strict';

const $ = (sel, root = document) => (root || document).querySelector(sel);
const $$ = (sel, root = document) => Array.from((root || document).querySelectorAll(sel));

const state = {
  tab: 'demo',
  scenario: null,
  running: false,
  jobId: null,
  es: null,
  report: null,
  stageEls: {},
  logCount: 0,
  totals: { calls: 0, tokens: 0, cost: 0 },
};

function esc(value) {
  return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

function fmtUsd(n) {
  return `$${Number(n || 0).toFixed(5)}`;
}

function fmtTokens(n) {
  return Number(n || 0).toLocaleString('en-US');
}

function fmtDuration(ms) {
  if (!Number.isFinite(ms)) return '';
  return ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`;
}

function fmtTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

function clock() {
  return new Date().toLocaleTimeString('en-GB', { hour12: false });
}

/* ------------------------------------------------------------------ init */

async function init() {
  bindTabs();
  $('#run-btn').addEventListener('click', startRun);
  await Promise.allSettled([loadScenario(), loadHealth()]);
}

function bindTabs() {
  $$('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.tab;
      state.tab = target;
      $$('.tab').forEach((t) => {
        t.classList.toggle('active', t === tab);
        t.setAttribute('aria-selected', t === tab ? 'true' : 'false');
      });
      $('#tab-demo').hidden = target !== 'demo';
      $('#tab-custom').hidden = target !== 'custom';
      $('#run-meta').textContent =
        target === 'demo'
          ? '~30s · 4 Nexus calls · ~$0.01 per incident'
          : 'Works best with Node.js repos using node:test or a zero-dependency test setup';
    });
  });
}

async function loadHealth() {
  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    if (!data.nexusConfigured) {
      $('#key-banner').hidden = false;
    }
  } catch {
    // ignore health failures
  }
}

async function loadScenario() {
  try {
    const res = await fetch('/api/scenarios/shoplite');
    if (!res.ok) throw new Error('Failed to load demo scenario');
    const data = await res.json();
    state.scenario = data;
    const lines = String(data.logs || '').split('\n').filter((l) => l.trim());
    const errLines = lines.filter((l) => / ERROR | FATAL /.test(l)).length;
    $('#scenario-name').textContent = data.name;
    $('#scenario-desc').textContent = data.description;
    $('#scenario-repo').textContent = data.repoLabel;
    const windowText = data.firstTs && data.lastTs
      ? `${String(data.firstTs).slice(0, 10)} ${String(data.firstTs).slice(11, 19)} → ${String(data.lastTs).slice(11, 19)} UTC`
      : '';
    $('#scenario-logs-meta').textContent = `${lines.length} log lines · ${errLines} error lines${windowText ? ` · ${windowText}` : ''}`;
    $('#scenario-logs').textContent = data.logs;
  } catch (err) {
    $('#scenario-desc').textContent = 'Could not load the demo scenario.';
    $('#scenario-logs').textContent = String(err.message || err);
  }
}

/* ------------------------------------------------------------------ run lifecycle */

function setRunningUi(running) {
  state.running = running;
  const btn = $('#run-btn');
  btn.disabled = running;
  btn.querySelector('.run-btn-label').textContent = running ? 'Running IncidentLens…' : 'Run IncidentLens';
}

function resetRunUi() {
  if (state.es) {
    state.es.close();
    state.es = null;
  }
  state.jobId = null;
  state.report = null;
  state.stageEls = {};
  state.logCount = 0;
  state.totals = { calls: 0, tokens: 0, cost: 0 };

  $('#empty-state').hidden = true;
  $('#run-view').hidden = false;
  $('#timeline').innerHTML = '';
  $('#log-lines').innerHTML = '';
  $('#log-count').textContent = '0 events';
  $('#report').innerHTML = '';
  $('#stat-calls').textContent = '0';
  $('#stat-tokens').textContent = '0';
  $('#stat-cost').textContent = '$0.00000';
  $('#live-title').textContent = 'Analyzing incident…';
  const status = $('#live-status');
  status.className = 'live-status working';
  status.innerHTML = '<span class="spinner"></span> working';
  $$('.step').forEach((el) => (el.className = 'step'));
}

async function startRun() {
  if (state.running) return;

  let payload;
  if (state.tab === 'demo') {
    payload = { scenario: 'shoplite' };
  } else {
    const logs = $('#logs-input').value.trim();
    const repo = $('#repo-input').value.trim() || 'examples/shoplite';
    if (!logs) {
      $('#logs-input').focus();
      $('#logs-input').style.borderColor = 'var(--red)';
      setTimeout(() => ($('#logs-input').style.borderColor = ''), 1600);
      return;
    }
    payload = { scenario: 'custom', logs, repo };
  }

  resetRunUi();
  setRunningUi(true);

  try {
    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showRunError(data.error || `Request failed (${res.status})`);
      return;
    }
    state.jobId = data.jobId;
    connectEvents(data.jobId);
  } catch (err) {
    showRunError(err.message || 'Could not reach the IncidentLens server');
  }
}

function connectEvents(jobId) {
  const es = new EventSource(`/api/jobs/${jobId}/events`);
  state.es = es;
  const parse = (e) => {
    try {
      return JSON.parse(e.data);
    } catch {
      return null;
    }
  };

  es.addEventListener('stage', (e) => {
    const ev = parse(e);
    if (ev) handleStage(ev);
  });
  es.addEventListener('log', (e) => {
    const ev = parse(e);
    if (ev) handleLog(ev);
  });
  es.addEventListener('nexus', (e) => {
    const ev = parse(e);
    if (ev) handleNexus(ev);
  });
  es.addEventListener('result', (e) => {
    const ev = parse(e);
    if (ev && ev.report) finishRun(ev.report);
    es.close();
    state.es = null;
  });
  es.addEventListener('error', (e) => {
    if (e && e.data) {
      const ev = parse(e);
      showRunError((ev && ev.message) || 'The run failed');
      es.close();
      state.es = null;
      return;
    }
    if (state.running && es.readyState === EventSource.CLOSED) {
      pollJobOnce(jobId);
    }
  });
}

async function pollJobOnce(jobId) {
  try {
    const res = await fetch(`/api/jobs/${jobId}`);
    const data = await res.json();
    if (data.status === 'done' && data.report) {
      finishRun(data.report);
    } else if (data.status === 'failed') {
      showRunError(data.error || 'The run failed');
    }
  } catch {
    // ignore
  }
}

function showRunError(message) {
  setRunningUi(false);
  const status = $('#live-status');
  status.className = 'live-status failed';
  status.innerHTML = 'run failed';
  $('#report').innerHTML = `
    <div class="card error-panel">
      <h3>Run failed</h3>
      <p>${esc(message)}</p>
    </div>`;
  appendLogLine('error', `Run stopped: ${message}`);
}

/* ------------------------------------------------------------------ live handlers */

function ensureStageCard(ev) {
  let card = state.stageEls[ev.id];
  if (!card) {
    card = document.createElement('div');
    card.className = 'stage-card';
    card.id = `stage-${ev.id}`;
    card.innerHTML = `
      <div class="stage-head">
        <span class="stage-icon"></span>
        <span class="stage-title">${esc(ev.title)}</span>
        <span class="stage-duration"></span>
      </div>
      <div class="stage-summary"></div>
      <div class="stage-calls"></div>`;
    $('#timeline').appendChild(card);
    state.stageEls[ev.id] = card;
  }
  return card;
}

function handleStage(ev) {
  const card = ensureStageCard(ev);
  card.classList.remove('running', 'done', 'failed');
  card.classList.add(ev.status);
  const duration = $('.stage-duration', card);
  duration.textContent = ev.durationMs ? fmtDuration(ev.durationMs) : '';
  const summary = $('.stage-summary', card);
  if (ev.status === 'running') {
    summary.textContent = '';
    $('#live-title').textContent = ev.title;
  } else {
    summary.textContent = ev.summary || '';
  }
  const step = $(`.step[data-step="${ev.id}"]`);
  if (step) {
    step.classList.remove('running', 'done', 'failed');
    step.classList.add(ev.status);
  }
  if (ev.status === 'done') {
    card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}

function handleNexus(ev) {
  const meta = ev.meta || {};
  state.totals.calls += 1;
  state.totals.tokens += meta.totalTokens || 0;
  state.totals.cost += meta.costUsd || 0;
  $('#stat-calls').textContent = String(state.totals.calls);
  $('#stat-tokens').textContent = fmtTokens(state.totals.tokens);
  $('#stat-cost').textContent = fmtUsd(state.totals.cost);
  if (meta.routedModel) {
    $('#nexus-pill').innerHTML = `<span class="dot"></span> auto → ${esc(meta.routedModel)}`;
  }

  const card = state.stageEls[ev.stage || (ev.meta && ev.meta.stage)];
  if (card) {
    const calls = $('.stage-calls', card);
    const row = document.createElement('div');
    row.className = 'nexus-call';
    row.innerHTML = `
      <span class="call-step">${esc(meta.purpose || 'call')}</span>
      <span class="model-chip">${esc(meta.routedModel || 'unknown')}</span>
      <span>${esc(fmtDuration(meta.latencyMs))} · ${fmtTokens(meta.totalTokens)} tok · ${esc(fmtUsd(meta.costUsd))}</span>`;
    calls.appendChild(row);
  }
}

function handleLog(ev) {
  appendLogLine(ev.tone || 'info', ev.message || '');
}

function appendLogLine(tone, message) {
  const box = $('#log-lines');
  if (!box) return;
  state.logCount += 1;
  const div = document.createElement('div');
  div.className = `log-line ${tone}`;
  div.innerHTML = `<span class="t">${clock()}</span>${esc(message)}`;
  box.appendChild(div);
  while (box.children.length > 300) box.removeChild(box.firstChild);
  box.scrollTop = box.scrollHeight;
  $('#log-count').textContent = `${state.logCount} events`;
}

function finishRun(report) {
  setRunningUi(false);
  state.report = report;
  const status = $('#live-status');
  status.className = 'live-status done';
  status.textContent = `complete · ${fmtDuration(report.durationMs)}`;
  $('#live-title').textContent = report.incident.title;
  $$('.step').forEach((el) => {
    if (!el.classList.contains('done')) el.classList.add('done');
  });
  renderReport(report);
  setTimeout(() => {
    const hero = $('.report-hero');
    if (hero) hero.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 260);
}

/* ------------------------------------------------------------------ report rendering */

function diffHtml(diff) {
  const lines = String(diff || '').split('\n');
  const out = lines.map((line) => {
    let cls = 'diff-line';
    if (line.startsWith('@@')) cls += ' hunk';
    else if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('Index:') || line.startsWith('diff ')) cls += ' meta';
    else if (line.startsWith('+')) cls += ' add';
    else if (line.startsWith('-')) cls += ' del';
    return `<span class="${cls}">${esc(line) || ' '}</span>`;
  });
  return out.join('');
}

function statusChip(passed) {
  return passed
    ? '<span class="pass-chip">✓ pass</span>'
    : '<span class="fail-chip">✕ fail</span>';
}

function renderHero(report) {
  const { incident, rootCause, nexus } = report;
  const verified = report.patch.verification.regression.passed && report.patch.verification.fullSuite.passed;
  return `
    <section class="panel report-hero">
      <div class="hero-top">
        <span class="sev-badge ${esc(incident.severity)}">${esc(incident.severity)} severity</span>
        ${verified ? '<span class="verified-badge">✓ Fix verified by tests</span>' : '<span class="fail-chip">unverified fix</span>'}
        <span class="verified-badge">${Math.round(rootCause.confidence * 100)}% root-cause confidence</span>
      </div>
      <h1 class="hero-title">${esc(incident.title)}</h1>
      <p class="hero-summary">${esc(incident.summary)}</p>
      <div class="hero-facts">
        <span class="fact">Repo <b>${esc(report.repo.name)}</b></span>
        <span class="fact">Flow <b>${esc(incident.affectedFlow)}</b></span>
        <span class="fact">Runtime <b>${fmtDuration(report.durationMs)}</b></span>
        <span class="fact">Nexus calls <b>${nexus.totals.calls}</b></span>
        <span class="fact">Nexus spend <b>${fmtUsd(nexus.totals.costUsd)}</b></span>
      </div>
      <div class="hero-actions">
        <a class="btn primary" href="/api/jobs/${esc(state.jobId)}/report.md" download="incidentlens-report.md">↓ Download report.md</a>
        <a class="btn" href="/api/jobs/${esc(state.jobId)}/patch.diff" download="incidentlens.patch">↓ Download patch.diff</a>
        <button class="btn" id="rerun-btn" type="button">↻ Run again</button>
      </div>
    </section>`;
}

function renderRcaCard(report) {
  const { rootCause, incident } = report;
  const evidence = rootCause.evidence || [];
  const verifiedCount = evidence.filter((e) => e.verified).length;
  const evidenceHtml = evidence.length
    ? evidence
        .map(
          (ev) => `
          <div class="evidence-item">
            <div class="evidence-top">
              <span class="evidence-check ${ev.verified ? '' : 'unverified'}">${ev.verified ? '✓ verified' : '⚠ unverified'}</span>
              <span class="evidence-loc">${esc(ev.file)}:${esc(ev.line)}</span>
            </div>
            <div class="code-quote">${esc(ev.quote)}</div>
            <div class="evidence-explain">${esc(ev.explanation)}</div>
          </div>`
        )
        .join('')
    : '<div class="muted">No evidence lines were returned.</div>';

  const signals = (incident.signals || []).length
    ? `<div class="subhead">Signals from the logs</div>
       <ul class="signal-list">${incident.signals.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>`
    : '';

  return `
    <section class="card">
      <div class="card-head">
        <div>
          <h3 class="card-title"><span class="ico">◈</span> Root cause</h3>
          <p class="card-sub">${esc(incident.affectedFlow)} · impact: ${esc(incident.impact)}</p>
        </div>
        <span class="confidence">${Math.round(rootCause.confidence * 100)}% confident</span>
      </div>
      <p class="rca-text">${esc(rootCause.rootCause)}</p>
      ${rootCause.whyItCrashes ? `<div class="failure-chain"><b>Failure chain:</b> ${esc(rootCause.whyItCrashes)}</div>` : ''}
      <div class="subhead">Evidence · ${verifiedCount} of ${evidence.length} quotes verified against source</div>
      <div class="evidence-list">${evidenceHtml}</div>
      <div class="subhead">Fix strategy</div>
      <div class="fix-strategy">${esc(rootCause.fixStrategy || '')}</div>
      ${signals}
    </section>`;
}

function renderVerificationCard(report) {
  const { reproduction, patch } = report;
  const rows = [
    {
      label: 'Baseline suite (before changes)',
      passed: reproduction.baseline.passed,
      counts: reproduction.baseline,
      note: 'existing tests',
    },
    {
      label: 'Regression test on buggy code',
      passed: false,
      counts: reproduction.beforeFix,
      note: reproduction.beforeFix.passed ? 'passed unexpectedly — test does not reproduce' : 'failed as expected — bug reproduced',
      expectedFail: true,
    },
    {
      label: 'Regression test after patch',
      passed: patch.verification.regression.passed,
      counts: patch.verification.regression,
      note: 'the reproduction must pass',
    },
    {
      label: 'Full test suite after patch',
      passed: patch.verification.fullSuite.passed,
      counts: patch.verification.fullSuite,
      note: 'existing + regression tests',
    },
  ];
  const rowsHtml = rows
    .map((r) => {
      const chip = r.expectedFail
        ? r.passed
          ? '<span class="fail-chip">✕ did not reproduce</span>'
          : '<span class="pass-chip">✓ reproduced</span>'
        : statusChip(r.passed);
      const counts = r.counts.passCount !== null && r.counts.passCount !== undefined
        ? `${r.counts.passCount} passed · ${r.counts.failCount ?? 0} failed`
        : `exit ${r.counts.exitCode}`;
      return `<tr><td>${esc(r.label)}<div class="hint">${esc(r.note || '')}</div></td><td>${chip}</td><td class="num">${esc(counts)}</td><td class="num">${fmtDuration(r.counts.durationMs)}</td></tr>`;
    })
    .join('');

  return `
    <section class="card">
      <div class="card-head">
        <div>
          <h3 class="card-title"><span class="ico">✓</span> Verification</h3>
          <p class="card-sub">Every run executes in an isolated sandbox copy of the repository.</p>
        </div>
      </div>
      <table class="tests-table">
        <thead><tr><th>Check</th><th>Result</th><th>Tests</th><th>Time</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <details class="output">
        <summary>Full test suite output (after patch)</summary>
        <pre>${esc(patch.verification.fullSuite.output)}</pre>
      </details>
    </section>`;
}

function renderRoutingCard(report) {
  const { nexus } = report;
  const rows = nexus.calls
    .map(
      (call, i) => `
      <tr>
        <td class="num">${i + 1}</td>
        <td>${esc(call.purpose)}<div class="hint">${esc((call.stage || '').toString())}${call.jsonAttempts > 1 ? ` · ${call.jsonAttempts} JSON attempts` : ''}</div></td>
        <td><span class="model-chip">${esc(call.routedModel || 'n/a')}</span></td>
        <td class="mono">${(call.latencyMs / 1000).toFixed(2)}s</td>
        <td class="mono">${fmtTokens(call.totalTokens)}</td>
        <td class="mono">${fmtUsd(call.costUsd)}</td>
      </tr>`
    )
    .join('');
  const distinct = [...new Set(nexus.calls.map((c) => c.routedModel).filter(Boolean))];
  return `
    <section class="card">
      <div class="card-head">
        <div>
          <h3 class="card-title"><span class="ico">⚡</span> Nexus routing ledger</h3>
          <p class="card-sub">Requested model <code>auto</code> — Nexus chose the model for each step.</p>
        </div>
      </div>
      ${distinct.length ? `<div class="hero-facts" style="margin:0 0 12px">${distinct.map((m) => `<span class="model-chip">${esc(m)}</span>`).join('')}</div>` : ''}
      <table class="routing-table">
        <thead><tr><th>#</th><th>Step</th><th>Routed model</th><th>Latency</th><th>Tokens</th><th>Cost</th></tr></thead>
        <tbody>
          ${rows}
          <tr class="routing-totals">
            <td></td><td>Total</td><td></td>
            <td class="mono">${(nexus.totals.latencyMs / 1000).toFixed(2)}s</td>
            <td class="mono">${fmtTokens(nexus.totals.totalTokens)}</td>
            <td class="mono">${fmtUsd(nexus.totals.costUsd)}</td>
          </tr>
        </tbody>
      </table>
      <div class="nexus-note">
        All ${nexus.totals.calls} model turns were sent to <code>https://api.fireworks.ai/inference/v1/chat/completions</code> with <code>model: "auto"</code>.
        Nexus routed each step on its own; the routed model, token counts and cost above come straight from the API response.
      </div>
    </section>`;
}

function renderReproductionCard(report) {
  const { reproduction } = report;
  const reproduced = !reproduction.beforeFix.passed;
  const banner = reproduced
    ? `<div class="result-banner bad"><span class="b-ico">✕</span> Reproduced: the generated test fails on the buggy code (exit ${reproduction.beforeFix.exitCode}) — before any source file was touched.</div>`
    : `<div class="result-banner warn"><span class="b-ico">!</span> The generated test passed on the buggy code — the reproduction may be weak.</div>`;
  return `
    <section class="card span-2">
      <div class="card-head">
        <div>
          <h3 class="card-title"><span class="ico">🧪</span> Regression test</h3>
          <p class="card-sub">${esc(reproduction.explanation)}</p>
        </div>
        <span class="pass-chip">${esc(reproduction.testFile)} · attempt ${reproduction.attempts}</span>
      </div>
      ${banner}
      <pre class="code-block">${esc(reproduction.content.trimEnd())}</pre>
      <details class="output">
        <summary>Test output on buggy code</summary>
        <pre>${esc(reproduction.beforeFix.output)}</pre>
      </details>
    </section>`;
}

function renderPatchCard(report) {
  const { patch } = report;
  const filesHtml = (patch.changes || [])
    .map(
      (c) => `<div class="patch-file"><span class="file-tag">${esc(c.file)}</span><span>${esc(c.explanation)}</span></div>`
    )
    .join('');
  const attemptsHtml =
    patch.attemptLog && patch.attemptLog.length > 1
      ? `<div class="subhead">Revision history · ${patch.attemptLog.length} attempts</div>
         <div class="patch-files">${patch.attemptLog
           .map((a) => {
             const outcome = a.allGreen
               ? 'all tests green'
               : `regression ${a.regressionPassed ? 'pass' : 'fail'} · full suite ${a.suitePassed ? 'pass' : 'fail'}${a.passCount !== null && a.passCount !== undefined ? ` (${a.passCount} passed, ${a.failCount} failed)` : ''}`;
             return `<div class="patch-file"><span class="file-tag">attempt ${a.attempt}</span><span>${esc(outcome)} — ${esc(a.summary || '')}</span></div>`;
           })
           .join('')}</div>`
      : '';
  return `
    <section class="card span-2">
      <div class="card-head">
        <div>
          <h3 class="card-title"><span class="ico">🛠</span> Patch</h3>
          <p class="card-sub">${esc(patch.summary)}</p>
        </div>
        <span class="verified-badge">verified in ${patch.attempts} attempt${patch.attempts > 1 ? 's' : ''}</span>
      </div>
      <div class="patch-files">${filesHtml}</div>
      ${attemptsHtml}
      <pre class="code-block tall">${diffHtml(patch.fullDiff)}</pre>
    </section>`;
}

function renderTriageCard(report) {
  const { parse } = report;
  const levelChips = Object.entries(parse.levelCounts || {})
    .map(([k, v]) => `<span class="fact">${esc(k)} <b>${v}</b></span>`)
    .join('');
  const rows = parse.clusters
    .map((c) => {
      const fields = Object.entries(c.fields || {})
        .map(([k, v]) => `${k}=${Object.entries(v).map(([val, n]) => `${val} ×${n}`).join(' | ')}`)
        .join('; ');
      return `<tr>
        <td class="num">${esc(c.id)}</td>
        <td class="num">${c.count}×</td>
        <td><b>${esc(c.title)}</b>${c.sampleLines && c.sampleLines.length ? `<details class="output"><summary>sample lines</summary><pre>${esc(c.sampleLines.join('\n'))}</pre></details>` : ''}</td>
        <td class="mono">${c.topFrame ? `${esc(c.topFrame.file)}:${c.topFrame.line} ${esc(c.topFrame.fn)}()` : '—'}</td>
        <td class="mono">${esc(fields || '—')}</td>
      </tr>`;
    })
    .join('');
  return `
    <section class="card span-2">
      <div class="card-head">
        <div>
          <h3 class="card-title"><span class="ico">≋</span> Log triage</h3>
          <p class="card-sub">${parse.lineCount} log lines → ${parse.errorEventCount} error events → ${parse.clusters.length} distinct error signature${parse.clusters.length === 1 ? '' : 's'} · ${parse.warnEventCount} warnings</p>
        </div>
        <div class="hero-facts" style="margin:0">${levelChips}</div>
      </div>
      <table class="cluster-table">
        <thead><tr><th>Cluster</th><th>Count</th><th>Signature</th><th>Top frame</th><th>Correlated fields</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </section>`;
}

function renderReport(report) {
  const container = $('#report');
  container.innerHTML = `
    ${renderHero(report)}
    <div class="report-grid">
      ${renderRcaCard(report)}
      <div class="right-stack">
        ${renderVerificationCard(report)}
        ${renderRoutingCard(report)}
      </div>
      ${renderReproductionCard(report)}
      ${renderPatchCard(report)}
      ${renderTriageCard(report)}
    </div>`;
  const rerun = $('#rerun-btn');
  if (rerun) {
    rerun.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      startRun();
    });
  }
}

document.addEventListener('DOMContentLoaded', init);
