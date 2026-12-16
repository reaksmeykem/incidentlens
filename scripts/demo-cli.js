#!/usr/bin/env node
'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { runIncidentPipeline } = require('../lib/pipeline');
const { renderMarkdown } = require('../lib/report');

const ROOT = path.join(__dirname, '..');

function parseArgs(argv) {
  const args = { scenario: 'shoplite' };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--scenario') args.scenario = argv[++i];
    else if (a === '--repo') args.repo = argv[++i];
    else if (a === '--logs') args.logs = argv[++i];
    else if (a === '--out') args.out = argv[++i];
    else if (a === '--json') args.json = true;
    else if (a === '--quiet') args.quiet = true;
    else if (a === '--help' || a === '-h') args.help = true;
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('Usage: node scripts/demo-cli.js [--scenario shoplite] [--repo <dir> --logs <file>] [--out <file>] [--json] [--quiet]');
    return;
  }

  let repoDir;
  let logs;
  let repoName;
  if (args.repo) {
    repoDir = path.resolve(args.repo);
    logs = await fs.readFile(path.resolve(args.logs), 'utf8');
    repoName = path.basename(repoDir);
  } else {
    repoDir = path.join(ROOT, 'examples', args.scenario);
    logs = await fs.readFile(path.join(repoDir, 'logs', 'checkout-errors.log'), 'utf8');
    repoName = args.scenario;
  }

  const emit = (event) => {
    if (args.quiet) return;
    if (event.type === 'stage') {
      const mark = event.status === 'done' ? 'DONE' : event.status === 'failed' ? 'FAILED' : 'RUN ';
      console.log(`\n[${mark}] ${event.title}${event.durationMs ? ` (${(event.durationMs / 1000).toFixed(1)}s)` : ''}`);
      if (event.summary) console.log(`       ${event.summary}`);
    } else if (event.type === 'log') {
      console.log(`   · ${event.message}`);
    }
  };

  const report = await runIncidentPipeline({ logs, repoDir, repoName, emit });

  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
  } else if (!args.quiet) {
    console.log('\n================ RESULT ================');
    console.log(`Incident:   ${report.incident.title} (${report.incident.severity})`);
    console.log(`Root cause: ${report.rootCause.rootCause.split('\n')[0].slice(0, 220)}`);
    console.log(`Changed:    ${report.patch.filesChanged.join(', ')}`);
    console.log(`Tests:      regression ${report.patch.verification.regression.passed ? 'PASS' : 'FAIL'} · full suite ${report.patch.verification.fullSuite.passed ? 'PASS' : 'FAIL'} (${report.patch.verification.fullSuite.passCount ?? '?'} passed)`);
    console.log(`Nexus:      ${report.nexus.totals.calls} calls · ${report.nexus.totals.totalTokens} tokens · $${report.nexus.totals.costUsd.toFixed(5)} · ${(report.durationMs / 1000).toFixed(1)}s total`);
  }

  if (args.out) {
    const outPath = path.resolve(args.out);
    await fs.writeFile(outPath, renderMarkdown(report), 'utf8');
    await fs.writeFile(outPath.replace(/\.md$/, '') + '.patch', report.patch.fullDiff, 'utf8');
    await fs.writeFile(outPath.replace(/\.md$/, '') + '.json', JSON.stringify(report, null, 2), 'utf8');
    if (!args.quiet) console.log(`\nSaved report to ${outPath} (plus .patch and .json)`);
  }
}

main().catch((err) => {
  console.error('\nIncidentLens failed:', err.message);
  process.exitCode = 1;
});
