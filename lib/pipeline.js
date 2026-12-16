'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { NexusClient, NexusError, stripCodeFences } = require('./nexus');
const { parseLogs, buildDigest } = require('./logParser');
const { Sandbox, readRepoContext, runCommand } = require('./sandbox');

const TEST_FILE = 'test/incident-regression.test.js';
const MAX_TEST_ATTEMPTS = 3;
const MAX_PATCH_ATTEMPTS = 3;

const TRIAGE_SYSTEM = `You are the triage stage of IncidentLens, an automated incident-response engineer.
You receive a deterministic analysis of production logs (clustered error signatures, stack frames, observed field values) and the target repository's file tree and source files.
Pick the dominant production incident to fix: the error cluster with the highest impact. Ignore 404 noise, handled validation errors and transient warnings unless nothing else exists.
Return ONLY a JSON object matching this schema:
{
  "title": "short incident title",
  "severity": "critical|high|medium|low",
  "summary": "2-3 sentences describing what is failing, for whom, and when it started",
  "primaryClusterId": "C1",
  "affectedFlow": "request/route/job and function that fails",
  "impact": "1 sentence on user or business impact",
  "suspectedFiles": [{"file": "src/example.js", "reason": "why this file is involved"}],
  "signals": ["concrete observations from the logs that point to the culprit"]
}
Rules:
- suspectedFiles must be real repo-relative paths from the repository tree.
- Cite only facts present in the log analysis and source files.
- Never invent fields, metrics or timelines that are not in the data.`;

const RCA_SYSTEM = `You are the root-cause analysis stage of IncidentLens, a staff engineer debugging a production incident.
Using the log evidence, the triage summary and the repository source files, find the exact defect and plan the minimal fix.
Return ONLY a JSON object matching this schema:
{
  "rootCause": "1-2 paragraph explanation naming the faulty symbol, file and mechanism",
  "confidence": 0.0,
  "evidence": [
    {"file": "src/example.js", "line": 12, "quote": "exact text from that line", "explanation": "what it proves"}
  ],
  "whyItCrashes": "1-2 sentences on the failure chain from input to the observed error",
  "fixStrategy": "concise description of the minimal fix",
  "fixedFiles": ["src/example.js"],
  "regressionTestPlan": {
    "description": "what the regression test must assert",
    "cases": ["specific case or assertion"]
  }
}
Rules:
- evidence quotes must be copied verbatim from a single line in the repository files. Include the most direct proof lines (e.g., the bad mapping/data and the line that crashes).
- fixedFiles must list only existing repo-relative source files that need edits.
- Prefer the smallest correct fix in source code; do not edit test files or package config.`;

const TEST_SYSTEM = `You are the regression-test engineer in IncidentLens.
Write a single Node.js test file that reproduces the incident BEFORE the fix. It will be run against the buggy code and must FAIL, then pass after the fix.
Return ONLY a JSON object matching this schema:
{
  "testFile": "test/incident-regression.test.js",
  "content": "complete test file content",
  "explanation": "why this test reproduces the incident"
}
Rules:
- Use CommonJS require and Node's built-in test runner: const test = require('node:test'); const assert = require('node:assert/strict');
- Import the repository's modules via relative paths from the test file (e.g. require('../src/cart')).
- Exercise public APIs and assert on observable behavior, not private implementation details.
- The test must fail on the current buggy code with an assertion or thrown error from the product code (not a syntax or import error), and pass once the bug is fixed as described.
- Derive every expected numeric value by reading the actual source constants carefully. Prefer asserting the fixed behavior (e.g. the returned shipping quote) and invariants over full totals, so unrelated business rules cannot make the test flaky.
- Keep it concise: one or two test cases. No external libraries. No network access.`;

const PATCH_SYSTEM = `You are the patch engineer in IncidentLens.
Apply the smallest correct fix described by the root-cause analysis. Return complete updated contents for every file you change.
Return ONLY a JSON object matching this schema:
{
  "summary": "1-2 sentences on what the patch changes",
  "changes": [
    {"file": "src/example.js", "content": "complete new file content", "explanation": "why this change fixes the incident"}
  ]
}
Rules:
- Rewrite whole files (not diffs). Preserve existing style, exports, formatting and unrelated behavior.
- Only edit existing source files that are part of the fix. Never change test files, package.json or lockfiles.
- Keep the fix minimal; do not refactor unrelated code and do not alter unrelated constants or business rules (tax tables, fee schedules, validation thresholds) unless the root cause requires it.`;

function truncate(text, max) {
  const str = String(text || '');
  if (str.length <= max) return str;
  return `${str.slice(0, max)}\n... [truncated ${str.length - max} chars]`;
}

function formatBytes(n) {
  return `${n} chars`;
}

function repoBlock(context) {
  const tree = context.tree.join('\n');
  const files = context.files
    .map((f) => `=== ${f.file} ===\n${f.content}`)
    .join('\n\n');
  return `FILE TREE:\n${tree}\n\nREPOSITORY FILES:\n${files}`;
}

function parseTestCounts(output) {
  const text = String(output || '');
  const pass = text.match(/^[#ℹ]\s*pass\s+(\d+)/m);
  const fail = text.match(/^[#ℹ]\s*fail\s+(\d+)/m);
  return {
    pass: pass ? Number(pass[1]) : null,
    fail: fail ? Number(fail[1]) : null,
  };
}

function isLoadError(output) {
  return /SyntaxError|Cannot find module|ERR_MODULE_NOT_FOUND|ERR_REQUIRE_ESM|ReferenceError: require is not defined/.test(
    String(output || '')
  );
}

function stripAnsi(text) {
  return String(text || '').replace(/\u001b\[[0-9;]*[A-Za-z]/g, '');
}

function summariseTestRun(run) {
  const cleaned = stripAnsi(`${run.stdout}\n${run.stderr}`).trim();
  const counts = parseTestCounts(cleaned);
  const passed = run.code === 0;
  return {
    passed,
    exitCode: run.code,
    timedOut: run.timedOut,
    durationMs: run.durationMs,
    passCount: counts.pass,
    failCount: counts.fail,
    output: truncate(cleaned, 4000),
  };
}

async function fileDiff(originalPath, sandboxPath, relPath, existedBefore) {
  const args = existedBefore
    ? ['-u', '--label', `a/${relPath}`, '--label', `b/${relPath}`, originalPath, sandboxPath]
    : ['-u', '--label', '/dev/null', '--label', `b/${relPath}`, '/dev/null', sandboxPath];
  const res = await runCommand('diff', args, { timeoutMs: 15000 });
  return (res.stdout || '').trimEnd();
}

async function verifyEvidence(repoDir, evidence) {
  if (!Array.isArray(evidence)) return [];
  const out = [];
  for (const item of evidence.slice(0, 8)) {
    if (!item || typeof item.file !== 'string') continue;
    const rel = item.file.replace(/^\.?\//, '');
    let lines = [];
    try {
      const raw = await fs.readFile(path.join(repoDir, rel), 'utf8');
      lines = raw.split('\n');
    } catch {
      out.push({ ...item, verified: false, actualLine: null });
      continue;
    }
    const quote = String(item.quote || '').trim();
    let foundLine = null;
    if (quote) {
      const claimed = Number(item.line);
      if (Number.isInteger(claimed) && claimed >= 1 && claimed <= lines.length) {
        if (lines[claimed - 1].trim().includes(quote)) foundLine = claimed;
      }
      if (!foundLine) {
        const idx = lines.findIndex((l) => l.trim().includes(quote));
        if (idx >= 0) foundLine = idx + 1;
      }
    }
    out.push({
      file: rel,
      line: foundLine || Number(item.line) || null,
      quote: quote || String(item.quote || ''),
      explanation: String(item.explanation || ''),
      verified: Boolean(foundLine),
      actualLine: foundLine,
      sourceLine: foundLine ? lines[foundLine - 1].trim() : null,
    });
  }
  return out;
}

function normaliseChanges(data, repoDir, originalFiles) {
  const changes = Array.isArray(data.changes) ? data.changes : [];
  const valid = [];
  const rejected = [];
  for (const change of changes) {
    if (!change || typeof change.file !== 'string' || typeof change.content !== 'string') {
      rejected.push('change entry is missing file or content');
      continue;
    }
    const rel = change.file.replace(/^\.?\//, '').replace(/\\/g, '/');
    if (!rel || rel.startsWith('/') || rel.includes('..')) {
      rejected.push(`${rel}: invalid path`);
      continue;
    }
    if (/^(test|tests)\//.test(rel) || rel === 'package.json' || rel.endsWith('lock.json')) {
      rejected.push(`${rel}: test files and package config cannot be patched`);
      continue;
    }
    if (!originalFiles[rel]) {
      rejected.push(`${rel}: file does not exist in the repository`);
      continue;
    }
    const content = stripCodeFences(change.content);
    if (!content.trim()) {
      rejected.push(`${rel}: empty content`);
      continue;
    }
    valid.push({ file: rel, content, explanation: String(change.explanation || '') });
  }
  return { valid, rejected };
}

async function runIncidentPipeline({
  logs,
  repoDir,
  repoName,
  emit = () => {},
  nexus = new NexusClient(),
  workRoot,
}) {
  const startedAt = Date.now();
  const state = {
    nexusCalls: [],
    stages: [],
    reproduction: null,
    patch: null,
    filesBefore: {},
  };

  const stage = async (id, title, fn) => {
    const t0 = Date.now();
    emit({ type: 'stage', id, title, status: 'running' });
    try {
      const result = await fn();
      const durationMs = Date.now() - t0;
      state.stages.push({ id, title, status: 'done', durationMs, summary: result && result.summary ? result.summary : undefined });
      emit({
        type: 'stage',
        id,
        title,
        status: 'done',
        durationMs,
        summary: result && result.summary ? result.summary : undefined,
      });
      return result;
    } catch (err) {
      const durationMs = Date.now() - t0;
      state.stages.push({ id, title, status: 'failed', durationMs, summary: err.message });
      emit({ type: 'stage', id, title, status: 'failed', durationMs, summary: err.message });
      throw err;
    }
  };

  const log = (stageId, message, tone = 'info') => {
    emit({ type: 'log', stage: stageId, message, tone });
  };

  const nexusJson = async (stageId, purpose, args, jsonOptions) => {
    const started = Date.now();
    log(stageId, `Nexus call: ${purpose}`);
    try {
      const result = await nexus.chatJson(args, jsonOptions);
      const meta = {
        ...result.meta,
        purpose,
        stage: stageId,
        jsonAttempts: result.attempts,
      };
      state.nexusCalls.push(meta);
      emit({ type: 'nexus', stage: stageId, meta });
      log(
        stageId,
        `Nexus Auto routed "${purpose}" to ${meta.routedModel} - ${meta.latencyMs} ms, ${meta.totalTokens} tokens, $${meta.costUsd.toFixed(5)}`,
        'nexus'
      );
      return { data: result.data, meta, raw: result.raw };
    } catch (err) {
      if (err instanceof NexusError && err.meta) {
        const meta = { ...err.meta, purpose, stage: stageId };
        state.nexusCalls.push(meta);
        emit({ type: 'nexus', stage: stageId, meta });
      }
      throw err;
    }
  };

  let sandbox = null;
  try {
    // ------------------------------------------------------------------ PARSE
    const parseResult = await stage('parse', 'Parse logs & cluster errors', async () => {
      const parsed = parseLogs(logs);
      const summary = `${parsed.lineCount} log lines -> ${parsed.errorEventCount} error events -> ${parsed.clusters.length} distinct error signature${parsed.clusters.length === 1 ? '' : 's'}`;
      log('parse', summary);
      parsed.clusters.forEach((c) => {
        log('parse', `Cluster ${c.id}: ${c.count}x ${c.title.slice(0, 100)}${c.topFrame ? ` @ ${c.topFrame.repoPath}:${c.topFrame.line}` : ''}`, 'warn');
      });
      if (!parsed.clusters.length) {
        throw new Error('No error signatures found in the supplied logs. Provide logs that contain at least one ERROR line or stack trace.');
      }
      return { parsed, digest: buildDigest(parsed), summary };
    });

    const parsed = parseResult.parsed;
    const digest = parseResult.digest;

    // ----------------------------------------------------------------- REPO
    const context = await readRepoContext(repoDir);
    if (!context.files.length) {
      throw new Error(`No readable source files found in target repository: ${repoDir}`);
    }
    const repoText = repoBlock(context);
    const treeFiles = new Set(context.tree);
    for (const file of context.tree) {
      if (/\.(js|cjs|mjs|ts|json)$/.test(file) && !file.startsWith('logs/')) {
        state.filesBefore[file] = await fs.readFile(path.join(repoDir, file), 'utf8').catch(() => '');
      }
    }

    // ---------------------------------------------------------------- TRIAGE
    const triageResult = await stage('triage', 'Triage the incident with Nexus', async () => {
      const messages = [
        { role: 'system', content: TRIAGE_SYSTEM },
        {
          role: 'user',
          content: `LOG ANALYSIS DIGEST (timestamps UTC):\n${JSON.stringify(digest, null, 2)}\n\nREPOSITORY: ${repoName || path.basename(repoDir)}\n${repoText}\n\nAnalyse the incident and return the triage JSON.`,
        },
      ];
      const res = await nexusJson('triage', 'incident triage', { messages, maxTokens: 4200, temperature: 0.1 });
      const data = res.data;
      if (!data.title || !data.summary) throw new Error('Triage response is missing title or summary');
      data.severity = ['critical', 'high', 'medium', 'low'].includes(String(data.severity).toLowerCase())
        ? String(data.severity).toLowerCase()
        : 'high';
      const clusterIds = new Set(parsed.clusters.map((c) => c.id));
      data.primaryClusterId = clusterIds.has(data.primaryClusterId) ? data.primaryClusterId : parsed.clusters[0].id;
      const suspects = Array.isArray(data.suspectedFiles) ? data.suspectedFiles : [];
      data.suspectedFiles = suspects
        .filter((s) => s && typeof s.file === 'string')
        .map((s) => ({ file: String(s.file).replace(/^\.?\//, ''), reason: String(s.reason || '') }))
        .filter((s) => treeFiles.has(s.file));
      if (!data.suspectedFiles.length && parsed.primaryCluster && parsed.primaryCluster.topFrame) {
        data.suspectedFiles = [
          {
            file: parsed.primaryCluster.topFrame.repoPath,
            reason: 'Top application stack frame in the dominant error cluster',
          },
        ];
      }
      data.signals = Array.isArray(data.signals) ? data.signals.map(String).slice(0, 6) : [];
      log('triage', `Incident: ${data.title} (${data.severity}) · suspects: ${data.suspectedFiles.map((s) => s.file).join(', ') || 'none'}`, 'good');
      return { data, summary: `${data.title} (${data.severity})` };
    });

    const triage = triageResult.data;

    // ------------------------------------------------------------------- RCA
    const rcaResult = await stage('rca', 'Find root cause with Nexus', async () => {
      const messages = [
        { role: 'system', content: RCA_SYSTEM },
        {
          role: 'user',
          content: `TRIAGE:\n${JSON.stringify(triage, null, 2)}\n\nLOG ANALYSIS DIGEST:\n${JSON.stringify(digest, null, 2)}\n\nSAMPLE RAW LOG EVIDENCE:\n${truncate(parsed.primaryCluster.sampleLines.join('\n'), 2500)}\n\nREPOSITORY: ${repoName || path.basename(repoDir)}\n${repoText}\n\nReturn the root-cause JSON.`,
        },
      ];
      const res = await nexusJson('rca', 'root cause analysis', { messages, maxTokens: 5200, temperature: 0.1 });
      const data = res.data;
      if (!data.rootCause || typeof data.rootCause !== 'string') {
        throw new Error('RCA response is missing rootCause');
      }
      data.confidence = Math.max(0, Math.min(1, Number(data.confidence) || 0));
      let fixedFiles = Array.isArray(data.fixedFiles) ? data.fixedFiles.map((f) => String(f).replace(/^\.?\//, '')) : [];
      fixedFiles = fixedFiles.filter((f) => state.filesBefore[f] !== undefined && !/^(test|tests)\//.test(f));
      if (!fixedFiles.length) {
        fixedFiles = triage.suspectedFiles.map((s) => s.file).filter((f) => state.filesBefore[f] !== undefined);
      }
      if (!fixedFiles.length) fixedFiles = ['src/placeholder.js'];
      data.fixedFiles = [...new Set(fixedFiles)];
      data.evidence = await verifyEvidence(repoDir, data.evidence);
      const verifiedCount = data.evidence.filter((e) => e.verified).length;
      data.regressionTestPlan = data.regressionTestPlan && typeof data.regressionTestPlan === 'object'
        ? {
            description: String(data.regressionTestPlan.description || ''),
            cases: Array.isArray(data.regressionTestPlan.cases) ? data.regressionTestPlan.cases.map(String) : [],
          }
        : { description: 'Reproduce the failing behavior described in the root cause', cases: [] };
      log(
        'rca',
        `Root cause (confidence ${(data.confidence * 100).toFixed(0)}%): ${data.rootCause.slice(0, 220)}${data.rootCause.length > 220 ? '...' : ''}`,
        'good'
      );
      log('rca', `Evidence verification: ${verifiedCount}/${data.evidence.length} quotes matched source lines`, verifiedCount === data.evidence.length && verifiedCount > 0 ? 'good' : 'warn');
      log('rca', `Fix target: ${data.fixedFiles.join(', ')}`);
      return { data, summary: `${verifiedCount}/${data.evidence.length} evidence lines verified · fix in ${data.fixedFiles.join(', ')}` };
    });

    const rca = rcaResult.data;

    // ---------------------------------------------------------- SANDBOX + TEST
    const reproduction = await stage('reproduce', 'Reproduce with a failing test', async () => {
      sandbox = await Sandbox.create(repoDir, { workRoot });
      log('reproduce', `Sandbox created from ${repoDir}`);
      const baselineRun = summariseTestRun(await sandbox.runNodeTests(null));
      log(
        'reproduce',
        `Baseline existing suite: ${baselineRun.passed ? 'passing' : 'FAILING'}${baselineRun.passCount !== null ? ` (${baselineRun.passCount} passed, ${baselineRun.failCount} failed)` : ''}`,
        baselineRun.passed ? 'info' : 'warn'
      );

      const relevantFiles = [...new Set([...rca.fixedFiles, ...context.tree.filter((f) => /^(src|lib|app)\//.test(f)), ...context.tree.filter((f) => /^test\/.*\.test\.js$/.test(f)).slice(0, 1)])];
      const relevantBlock = relevantFiles
        .filter((f) => state.filesBefore[f] !== undefined)
        .map((f) => `=== ${f} ===\n${truncate(state.filesBefore[f], 6000)}`)
        .join('\n\n');

      const baseMessages = [
        { role: 'system', content: TEST_SYSTEM },
        {
          role: 'user',
          content: `INCIDENT: ${triage.title}\n${triage.summary}\n\nROOT CAUSE:\n${JSON.stringify(rca, null, 2)}\n\nLOG EVIDENCE (sample lines):\n${truncate(parsed.primaryCluster.sampleLines.join('\n'), 2000)}\n\nRELEVANT FILES:\n${relevantBlock}\n\nWrite the regression test to be saved at ${TEST_FILE}. It must fail on the current buggy code and pass after the fix. Return the JSON now.`,
        },
      ];

      let lastContent = '';
      let lastExplanation = '';
      let testData = null;
      let reproRun = null;
      let attempts = 0;
      const testMessages = [...baseMessages];

      for (let attempt = 1; attempt <= MAX_TEST_ATTEMPTS; attempt += 1) {
        attempts = attempt;
        let res;
        try {
          res = await nexusJson('reproduce', `regression test generation${attempt > 1 ? ` (revision ${attempt})` : ''}`, {
            messages: testMessages,
            maxTokens: 3600,
            temperature: 0.15,
          });
        } catch (err) {
          log('reproduce', `Test attempt ${attempt}: model call failed (${err.message.slice(0, 160)})`, 'warn');
          testMessages.push({ role: 'user', content: `Your previous reply was unusable (${err.message.slice(0, 200)}). Reply again with the JSON object now.` });
          if (attempt === MAX_TEST_ATTEMPTS) throw err;
          continue;
        }
        testData = res.data;
        lastContent = stripCodeFences(String(testData.content || ''));
        lastExplanation = String(testData.explanation || '');
        if (!lastContent.trim()) {
          throw new Error('Model returned an empty test file');
        }
        await sandbox.writeFile(TEST_FILE, lastContent);
        reproRun = summariseTestRun(await sandbox.runNodeTests(TEST_FILE));
        const failedAsExpected = !reproRun.passed && !isLoadError(reproRun.output);
        log(
          'reproduce',
          `Test attempt ${attempt}: ${reproRun.passed ? 'PASSED on buggy code (does not reproduce)' : isLoadError(reproRun.output) ? 'could not load the test file' : 'failed as expected (reproduces the bug)'}`,
          failedAsExpected ? 'good' : 'warn'
        );
        if (failedAsExpected) break;

        testMessages.push({ role: 'assistant', content: res.raw || '' });
        testMessages.push({
          role: 'user',
          content: reproRun.passed
            ? `The test PASSED against the buggy code, so it does not reproduce the incident. Revise it so it exercises the failing input/behavior described in the root cause and fails BEFORE the fix. Keep using node:test and CommonJS require. Return the full JSON again.`
            : `The test file failed to load or had a syntax/import error:\n${truncate(reproRun.output, 1800)}\n\nFix the test file so it loads cleanly and then fails on a genuine assertion or product error. Return the full JSON again.`,
        });
        if (attempt === MAX_TEST_ATTEMPTS) {
          throw new Error(`Could not produce a failing regression test after ${MAX_TEST_ATTEMPTS} attempts`);
        }
      }

      emit({
        type: 'artifact',
        name: 'regression-test',
        data: { testFile: TEST_FILE, content: lastContent, explanation: lastExplanation, attempts, beforeFix: reproRun },
      });
      state.reproduction = {
        testFile: TEST_FILE,
        content: lastContent,
        explanation: lastExplanation,
        attempts,
        beforeFix: reproRun,
        baseline: baselineRun,
      };
      return {
        testFile: TEST_FILE,
        content: lastContent,
        explanation: lastExplanation,
        attempts,
        beforeFix: reproRun,
        baseline: baselineRun,
        summary: `Reproduced on attempt ${attempts} · test fails before the fix (exit ${reproRun.exitCode})`,
      };
    });

    // ---------------------------------------------------------------- PATCH
    const patch = await stage('patch', 'Patch and verify with Nexus', async () => {
      const touched = new Set();
      const baseMessages = [
        { role: 'system', content: PATCH_SYSTEM },
        {
          role: 'user',
          content: `INCIDENT: ${triage.title}\n\nROOT CAUSE:\n${JSON.stringify(rca, null, 2)}\n\nFAILING REGRESSION TEST (${reproduction.testFile}):\n${reproduction.content}\n\nTEST OUTPUT ON BUGGY CODE:\n${truncate(reproduction.beforeFix.output, 2200)}\n\nFILES YOU MAY EDIT (complete current contents):\n${rca.fixedFiles.map((f) => `=== ${f} ===\n${state.filesBefore[f] || ''}`).join('\n\n')}\n\nOTHER REPOSITORY FILES FOR CONTEXT:\n${repoText.split('REPOSITORY FILES:')[1] ? truncate(repoText.split('REPOSITORY FILES:')[1], 9000) : ''}\n\nApply the minimal fix and return the JSON now.`,
        },
      ];
      const messages = [...baseMessages];
      let applied = null;
      let lastFailure = '';
      let attempts = 0;
      const attemptLog = [];

      for (let attempt = 1; attempt <= MAX_PATCH_ATTEMPTS; attempt += 1) {
        attempts = attempt;
        // restore files touched by an earlier failed attempt before applying the revision
        for (const rel of touched) {
          if (state.filesBefore[rel] !== undefined) await sandbox.writeFile(rel, state.filesBefore[rel]);
        }
        touched.clear();

        let res;
        try {
          res = await nexusJson('patch', `patch generation${attempt > 1 ? ` (revision ${attempt})` : ''}`, {
            messages,
            maxTokens: 6000,
            temperature: 0.1,
          });
        } catch (err) {
          lastFailure = err.message;
          log('patch', `Patch attempt ${attempt}: model call failed (${err.message.slice(0, 160)})`, 'warn');
          messages.push({ role: 'user', content: `Your previous reply was unusable (${err.message.slice(0, 200)}). Reply again with the JSON object now.` });
          if (attempt === MAX_PATCH_ATTEMPTS) throw err;
          continue;
        }
        const data = res.data;
        const { valid, rejected } = normaliseChanges(data, repoDir, state.filesBefore);
        if (!valid.length) {
          lastFailure = `No valid changes were returned. ${rejected.join('; ')}`;
          log('patch', `Patch attempt ${attempt}: rejected (${lastFailure})`, 'warn');
          messages.push({ role: 'assistant', content: res.raw || '' });
          messages.push({ role: 'user', content: `${lastFailure}. Return the JSON again with valid complete file contents for existing source files.` });
          if (attempt === MAX_PATCH_ATTEMPTS) throw new Error(`Patch did not produce valid changes after ${MAX_PATCH_ATTEMPTS} attempts: ${rejected.join('; ')}`);
          continue;
        }

        for (const change of valid) {
          await sandbox.writeFile(change.file, change.content);
          touched.add(change.file);
        }
        log('patch', `Patch attempt ${attempt}: applied ${valid.map((c) => c.file).join(', ')}`);

        const regressionRun = summariseTestRun(await sandbox.runNodeTests(TEST_FILE));
        const suiteRun = summariseTestRun(await sandbox.runNodeTests(null));
        const allGreen = regressionRun.passed && suiteRun.passed;
        emit({
          type: 'artifact',
          name: 'patch-attempt',
          data: {
            attempt,
            summary: String(data.summary || ''),
            changes: valid.map((c) => ({ file: c.file, content: c.content, explanation: c.explanation })),
            regression: regressionRun,
            suite: suiteRun,
            allGreen,
          },
        });
        log(
          'patch',
          `Verification attempt ${attempt}: regression ${regressionRun.passed ? 'pass' : 'fail'}, full suite ${suiteRun.passed ? 'pass' : 'fail'}${suiteRun.passCount !== null ? ` (${suiteRun.passCount} passed, ${suiteRun.failCount} failed)` : ''}`,
          allGreen ? 'good' : 'warn'
        );

        attemptLog.push({
          attempt,
          files: valid.map((c) => c.file),
          summary: String(data.summary || ''),
          allGreen,
          regressionPassed: regressionRun.passed,
          suitePassed: suiteRun.passed,
          passCount: suiteRun.passCount,
          failCount: suiteRun.failCount,
        });
        if (allGreen) {
          applied = {
            summary: String(data.summary || ''),
            changes: valid.map((c) => ({ file: c.file, explanation: c.explanation, diff: '' })),
            attempts,
            attemptLog,
            regressionRun,
            suiteRun,
            rejected,
          };
          break;
        }

        lastFailure = `${regressionRun.passed ? '' : `Regression test failed:\n${truncate(regressionRun.output, 1600)}\n`}${suiteRun.passed ? '' : `Existing test suite failed:\n${truncate(suiteRun.output, 1600)}\n`}`;
        messages.push({ role: 'assistant', content: res.raw || '' });
        messages.push({
          role: 'user',
          content: `The patch was applied but verification still fails.\n${lastFailure}\nRevise the fix. Return the full JSON again with complete corrected file contents for the files that need changes.`,
        });
        if (attempt === MAX_PATCH_ATTEMPTS) {
          throw new Error(`Patch did not pass verification after ${MAX_PATCH_ATTEMPTS} attempts`);
        }
      }

      for (const change of applied.changes) {
        change.diff = await fileDiff(
          path.join(repoDir, change.file),
          sandbox.resolve(change.file),
          change.file,
          true
        );
      }
      const testDiff = await fileDiff(null, sandbox.resolve(TEST_FILE), TEST_FILE, false);
      state.patch = { ...applied, testDiff, filesChanged: applied.changes.map((c) => c.file) };
      return { ...state.patch, summary: `Fixed ${applied.changes.map((c) => c.file).join(', ')} in ${attempts} attempt${attempts > 1 ? 's' : ''} · all tests pass` };
    });

    // ---------------------------------------------------------------- VERIFY
    await stage('verify', 'Compile verified incident report', async () => {
      log('verify', 'Assembling evidence, diffs and Nexus routing ledger');
      return { summary: 'Report ready' };
    });

    const nexusTotals = state.nexusCalls.reduce(
      (acc, call) => {
        acc.calls += 1;
        acc.promptTokens += call.promptTokens || 0;
        acc.completionTokens += call.completionTokens || 0;
        acc.totalTokens += call.totalTokens || 0;
        acc.costUsd += call.costUsd || 0;
        acc.latencyMs += call.latencyMs || 0;
        return acc;
      },
      { calls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0, costUsd: 0, latencyMs: 0 }
    );

    const report = {
      generatedAt: new Date().toISOString(),
      durationMs: Date.now() - startedAt,
      repo: { name: repoName || path.basename(repoDir), fileCount: context.tree.length },
      incident: triage,
      parse: {
        lineCount: parsed.lineCount,
        levelCounts: parsed.levelCounts,
        errorEventCount: parsed.errorEventCount,
        warnEventCount: parsed.warnEventCount,
        clusters: parsed.clusters.map((c) => ({
          id: c.id,
          errorType: c.errorType,
          title: c.title,
          normalizedMessage: c.normalizedMessage,
          count: c.count,
          firstTs: c.firstTs,
          lastTs: c.lastTs,
          topFrame: c.topFrame ? { fn: c.topFrame.fn, file: c.topFrame.repoPath, line: c.topFrame.line } : null,
          fields: c.fields,
          sampleLines: c.sampleLines.slice(0, 6),
        })),
      },
      rootCause: rca,
      reproduction: {
        testFile: reproduction.testFile,
        content: reproduction.content,
        explanation: reproduction.explanation,
        attempts: reproduction.attempts,
        beforeFix: reproduction.beforeFix,
        baseline: reproduction.baseline,
      },
      patch: {
        summary: state.patch.summary,
        attempts: state.patch.attempts,
        attemptLog: state.patch.attemptLog,
        changes: state.patch.changes,
        testDiff: state.patch.testDiff,
        filesChanged: state.patch.filesChanged,
        fullDiff: [
          ...state.patch.changes.map((c) => c.diff).filter(Boolean),
          state.patch.testDiff,
        ].join('\n'),
        verification: {
          regression: state.patch.regressionRun,
          fullSuite: state.patch.suiteRun,
        },
      },
      nexus: {
        calls: state.nexusCalls,
        totals: nexusTotals,
      },
      stages: state.stages,
    };

    emit({ type: 'result', report });
    return report;
  } finally {
    if (sandbox) {
      await sandbox.cleanup().catch(() => {});
    }
  }
}

module.exports = { runIncidentPipeline, TEST_FILE, parseTestCounts };
