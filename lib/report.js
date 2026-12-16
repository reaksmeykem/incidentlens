'use strict';

function escapeCell(value) {
  return String(value === null || value === undefined ? '' : value).replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

function renderMarkdown(report) {
  const lines = [];
  const { incident, rootCause, reproduction, patch, nexus, parse } = report;
  lines.push(`# IncidentLens Report — ${incident.title}`);
  lines.push('');
  lines.push(
    `Generated ${report.generatedAt} · Repository \`${report.repo.name}\` · Total runtime ${(report.durationMs / 1000).toFixed(1)}s · Nexus calls ${nexus.totals.calls} · Cost $${nexus.totals.costUsd.toFixed(5)}`
  );
  lines.push('');
  lines.push(`**Severity:** ${incident.severity} · **Root-cause confidence:** ${(rootCause.confidence * 100).toFixed(0)}%`);
  lines.push('');
  lines.push('## Incident summary');
  lines.push('');
  lines.push(incident.summary);
  lines.push('');
  lines.push(`- **Affected flow:** ${incident.affectedFlow}`);
  lines.push(`- **Impact:** ${incident.impact}`);
  if (incident.signals && incident.signals.length) {
    lines.push('- **Signals:**');
    for (const s of incident.signals) lines.push(`  - ${s}`);
  }
  lines.push('');
  lines.push('## Root cause');
  lines.push('');
  lines.push(rootCause.rootCause);
  lines.push('');
  if (rootCause.whyItCrashes) {
    lines.push(`**Failure chain:** ${rootCause.whyItCrashes}`);
    lines.push('');
  }
  lines.push('### Evidence');
  lines.push('');
  if (rootCause.evidence && rootCause.evidence.length) {
    rootCause.evidence.forEach((ev, i) => {
      lines.push(`${i + 1}. ${ev.verified ? 'VERIFIED' : 'UNVERIFIED'} \`${ev.file}:${ev.line}\` — ${ev.explanation}`);
      lines.push('');
      lines.push(`   \`\`\`\n   ${ev.quote}\n   \`\`\``);
      lines.push('');
    });
  } else {
    lines.push('_No evidence entries returned._');
    lines.push('');
  }
  lines.push('## Fix strategy');
  lines.push('');
  lines.push(rootCause.fixStrategy || '');
  lines.push('');
  lines.push('## Regression test (fails before fix, passes after)');
  lines.push('');
  lines.push(`${reproduction.explanation}`);
  lines.push('');
  lines.push(`- File: \`${reproduction.testFile}\` · attempts: ${reproduction.attempts}`);
  lines.push(`- Result on buggy code: ${reproduction.beforeFix.passed ? 'PASSED (unexpected)' : 'FAILED as expected'} (exit ${reproduction.beforeFix.exitCode})`);
  lines.push('');
  lines.push('```js');
  lines.push(reproduction.content.trimEnd());
  lines.push('```');
  lines.push('');
  lines.push('## Patch');
  lines.push('');
  lines.push(patch.summary);
  lines.push('');
  for (const change of patch.changes) {
    lines.push(`- **\`${change.file}\`** — ${change.explanation}`);
  }
  lines.push('');
  lines.push('```diff');
  lines.push(patch.fullDiff.trimEnd());
  lines.push('```');
  lines.push('');
  lines.push('## Verification');
  lines.push('');
  lines.push('| Check | Result | Passed | Failed |');
  lines.push('| --- | --- | --- | --- |');
  lines.push(`| Baseline suite (before changes) | ${reproduction.baseline.passed ? 'pass' : 'fail'} | ${reproduction.baseline.passCount ?? '—'} | ${reproduction.baseline.failCount ?? '—'} |`);
  lines.push(`| Regression test on buggy code | ${reproduction.beforeFix.passed ? 'pass (unexpected)' : 'fail (reproduced)'} | ${reproduction.beforeFix.passCount ?? '—'} | ${reproduction.beforeFix.failCount ?? '—'} |`);
  lines.push(`| Regression test after patch | ${patch.verification.regression.passed ? 'pass' : 'fail'} | ${patch.verification.regression.passCount ?? '—'} | ${patch.verification.regression.failCount ?? '—'} |`);
  lines.push(`| Full suite after patch | ${patch.verification.fullSuite.passed ? 'pass' : 'fail'} | ${patch.verification.fullSuite.passCount ?? '—'} | ${patch.verification.fullSuite.failCount ?? '—'} |`);
  lines.push('');
  lines.push('## Nexus routing ledger');
  lines.push('');
  lines.push('| # | Step | Requested | Routed model | Latency | Tokens | Cost |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- |');
  nexus.calls.forEach((call, i) => {
    lines.push(
      `| ${i + 1} | ${escapeCell(call.purpose)} | ${call.requestedModel} | ${escapeCell(call.routedModel || 'n/a')} | ${(call.latencyMs / 1000).toFixed(2)}s | ${call.totalTokens} | $${(call.costUsd || 0).toFixed(5)} |`
    );
  });
  lines.push(
    `| | **Total** | | | **${(nexus.totals.latencyMs / 1000).toFixed(2)}s** | **${nexus.totals.totalTokens}** | **$${nexus.totals.costUsd.toFixed(5)}** |`
  );
  lines.push('');
  lines.push('## Log triage');
  lines.push('');
  lines.push(`${parse.lineCount} log lines → ${parse.errorEventCount} error events → ${parse.clusters.length} distinct error signature(s).`);
  lines.push('');
  lines.push('| Cluster | Count | Signature | Top frame | Observed fields |');
  lines.push('| --- | --- | --- | --- | --- |');
  for (const c of parse.clusters) {
    const fields = Object.entries(c.fields || {})
      .map(([k, v]) => `${k}=${Object.entries(v).map(([val, n]) => `${val}(${n})`).join('|')}`)
      .join('; ');
    lines.push(
      `| ${c.id} | ${c.count} | ${escapeCell(c.title)} | ${c.topFrame ? `${c.topFrame.file}:${c.topFrame.line} ${c.topFrame.fn}` : '—'} | ${escapeCell(fields)} |`
    );
  }
  lines.push('');
  return lines.join('\n');
}

module.exports = { renderMarkdown };
