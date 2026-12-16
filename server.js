#!/usr/bin/env node
'use strict';

const http = require('node:http');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { runIncidentPipeline } = require('./lib/pipeline');
const { renderMarkdown } = require('./lib/report');
const { loadApiKey } = require('./lib/nexus');
const { runCommand } = require('./lib/sandbox');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const EXAMPLES_DIR = path.join(ROOT, 'examples');
const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '0.0.0.0';

const SCENARIOS = {
  shoplite: {
    id: 'shoplite',
    name: 'ShopLite storefront',
    description: 'Checkout requests are failing with HTTP 500 for some customers.',
    repoDir: path.join(EXAMPLES_DIR, 'shoplite'),
    logsPath: path.join(EXAMPLES_DIR, 'shoplite', 'logs', 'checkout-errors.log'),
    repoLabel: 'examples/shoplite',
  },
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.map': 'application/json',
};

const jobs = new Map();
const MAX_JOBS = 50;

function nexusConfigured() {
  try {
    loadApiKey();
    return true;
  } catch {
    return false;
  }
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(body);
}

function sendText(res, status, text) {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(text);
}

function readBody(req, limit = 1_500_000) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('Request body is too large (1.5 MB limit)'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function writeSse(res, event) {
  try {
    res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  } catch {
    // subscriber disconnected
  }
}

function rememberJob(job) {
  jobs.set(job.id, job);
  if (jobs.size > MAX_JOBS) {
    const oldest = [...jobs.values()].sort((a, b) => a.createdAt - b.createdAt)[0];
    if (oldest && oldest.status !== 'running') jobs.delete(oldest.id);
  }
}

function runJob(job, { logs, repoDir, repoName, cleanupDir }) {
  const emit = (event) => {
    if (event.type === 'result' && event.report) {
      job.report = event.report;
      job.status = 'done';
    }
    job.events.push(event);
    for (const res of job.subscribers) writeSse(res, event);
  };

  (async () => {
    try {
      await runIncidentPipeline({ logs, repoDir, repoName, emit });
      if (job.status !== 'done') job.status = 'done';
    } catch (err) {
      job.status = 'failed';
      job.error = err.message || String(err);
      emit({ type: 'error', message: job.error });
    } finally {
      for (const res of job.subscribers) {
        try {
          res.end();
        } catch {
          // ignore
        }
      }
      job.subscribers.clear();
      if (cleanupDir) {
        fsp.rm(cleanupDir, { recursive: true, force: true }).catch(() => {});
      }
    }
  })();
}

async function scenarioPayload(scenario) {
  const logs = await fsp.readFile(scenario.logsPath, 'utf8');
  const lines = logs.split('\n').filter((l) => l.trim());
  const tsList = lines
    .map((l) => (l.match(/^(\d{4}-\d{2}-\d{2}T[0-9:.]+Z?)/) || [])[1])
    .filter(Boolean)
    .sort();
  return {
    id: scenario.id,
    name: scenario.name,
    description: scenario.description,
    repoLabel: scenario.repoLabel,
    logs,
    lineCount: lines.length,
    errorLineCount: lines.filter((l) => / ERROR | FATAL /.test(l)).length,
    firstTs: tsList[0] || null,
    lastTs: tsList[tsList.length - 1] || null,
  };
}

function handleSse(req, res, job) {
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });
  res.write(': connected\n\n');
  for (const event of job.events) writeSse(res, event);
  if (job.status === 'failed' && job.error && !job.events.some((e) => e.type === 'error')) {
    writeSse(res, { type: 'error', message: job.error });
  }

  if (job.status === 'running') {
    job.subscribers.add(res);
    const ping = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        // ignore
      }
    }, 15000);
    req.on('close', () => {
      clearInterval(ping);
      job.subscribers.delete(res);
    });
  } else {
    setTimeout(() => {
      try {
        res.end();
      } catch {
        // ignore
      }
    }, 200);
  }
}

async function resolveCustomTarget(body) {
  const logs = String(body.logs || '');
  if (!logs.trim()) return { error: 'Logs are required' };
  if (logs.length > 600000) return { error: 'Logs exceed the 600 KB limit' };
  const repo = String(body.repo || '').trim();
  if (!repo) return { error: 'Repository path or URL is required' };

  if (/^https?:\/\//i.test(repo)) {
    if (!/^https:\/\/(github\.com|gitlab\.com|bitbucket\.org)\/[\w.-]+\/[\w.-]+?(?:\.git)?\/?$/i.test(repo)) {
      return { error: 'Only GitHub, GitLab and Bitbucket HTTPS repository URLs are supported' };
    }
    const cloneDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'incidentlens-clone-'));
    const clone = await runCommand('git', ['clone', '--depth', '1', repo, cloneDir], { timeoutMs: 90000 });
    if (clone.code !== 0) {
      await fsp.rm(cloneDir, { recursive: true, force: true }).catch(() => {});
      return { error: `git clone failed: ${(clone.stderr || clone.stdout || '').slice(0, 300)}` };
    }
    const repoName = repo.replace(/\/+$/, '').split('/').pop().replace(/\.git$/, '');
    return { logs, repoDir: cloneDir, repoDirCleanup: cloneDir, repoName };
  }

  const repoDir = path.isAbsolute(repo) ? repo : path.resolve(ROOT, repo);
  const stat = await fsp.stat(repoDir).catch(() => null);
  if (!stat || !stat.isDirectory()) return { error: `Repository directory not found: ${repo}` };
  const hasPkg = await fsp
    .access(path.join(repoDir, 'package.json'))
    .then(() => true)
    .catch(() => false);
  if (!hasPkg) return { error: `Not a Node.js repository (missing package.json): ${repo}` };
  return { logs, repoDir, repoName: body.name || path.basename(repoDir) };
}

async function handleApi(req, res, url) {
  const { pathname } = url;

  if (req.method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, {
      ok: true,
      nexusConfigured: nexusConfigured(),
      model: process.env.NEXUS_MODEL || 'auto',
      node: process.version,
      scenarios: Object.keys(SCENARIOS),
    });
  }

  if (req.method === 'GET' && pathname === '/api/scenarios') {
    const list = await Promise.all(
      Object.values(SCENARIOS).map(async (s) => {
        const payload = await scenarioPayload(s);
        return {
          id: payload.id,
          name: payload.name,
          description: payload.description,
          repoLabel: payload.repoLabel,
          lineCount: payload.lineCount,
          errorLineCount: payload.errorLineCount,
        };
      })
    );
    return sendJson(res, 200, { scenarios: list });
  }

  const scenarioMatch = pathname.match(/^\/api\/scenarios\/([\w-]+)$/);
  if (req.method === 'GET' && scenarioMatch) {
    const scenario = SCENARIOS[scenarioMatch[1]];
    if (!scenario) return sendJson(res, 404, { error: 'Scenario not found' });
    return sendJson(res, 200, await scenarioPayload(scenario));
  }

  if (req.method === 'POST' && pathname === '/api/analyze') {
    let body;
    try {
      body = JSON.parse((await readBody(req)) || '{}');
    } catch (err) {
      return sendJson(res, 400, { error: `Invalid JSON body: ${err.message}` });
    }

    if (!nexusConfigured()) {
      return sendJson(res, 503, {
        error: 'Fireworks Nexus is not configured. Set FIREWORKS_API_KEY or run `nexus login` and restart the server.',
      });
    }

    let logs;
    let repoDir;
    let repoName;
    let cleanupDir = null;
    const scenarioId = body.scenario || 'shoplite';
    if (scenarioId === 'custom') {
      const target = await resolveCustomTarget(body);
      if (target.error) return sendJson(res, 400, { error: target.error });
      logs = target.logs;
      repoDir = target.repoDir;
      repoName = target.repoName;
      cleanupDir = target.repoDirCleanup || null;
    } else {
      const scenario = SCENARIOS[scenarioId];
      if (!scenario) return sendJson(res, 400, { error: `Unknown scenario: ${scenarioId}` });
      logs = await fsp.readFile(scenario.logsPath, 'utf8');
      repoDir = scenario.repoDir;
      repoName = scenario.name;
    }

    const job = {
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      status: 'running',
      events: [],
      subscribers: new Set(),
      report: null,
      error: null,
    };
    rememberJob(job);
    runJob(job, { logs, repoDir, repoName, cleanupDir });
    return sendJson(res, 202, { jobId: job.id });
  }

  if (req.method === 'GET' && pathname === '/api/jobs') {
    const list = [...jobs.values()]
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((j) => ({
        id: j.id,
        status: j.status,
        createdAt: j.createdAt,
        title: j.report ? j.report.incident.title : null,
      }));
    return sendJson(res, 200, { jobs: list });
  }

  const jobMatch = pathname.match(/^\/api\/jobs\/([\w-]+)(\/events|\/report\.md|\/patch\.diff)?$/);
  if (req.method === 'GET' && jobMatch) {
    const job = jobs.get(jobMatch[1]);
    if (!job) return sendJson(res, 404, { error: 'Job not found' });
    const suffix = jobMatch[2] || '';
    if (suffix === '/events') return handleSse(req, res, job);
    if (suffix === '/report.md') {
      if (!job.report) return sendJson(res, 409, { error: 'Job is not finished yet' });
      const md = renderMarkdown(job.report);
      res.writeHead(200, {
        'content-type': 'text/markdown; charset=utf-8',
        'content-disposition': 'attachment; filename="incidentlens-report.md"',
        'cache-control': 'no-store',
      });
      return res.end(md);
    }
    if (suffix === '/patch.diff') {
      if (!job.report) return sendJson(res, 409, { error: 'Job is not finished yet' });
      res.writeHead(200, {
        'content-type': 'text/x-diff; charset=utf-8',
        'content-disposition': 'attachment; filename="incidentlens.patch"',
        'cache-control': 'no-store',
      });
      return res.end(job.report.patch.fullDiff || '');
    }
    return sendJson(res, 200, {
      id: job.id,
      status: job.status,
      error: job.error,
      report: job.report,
      eventCount: job.events.length,
    });
  }

  return sendJson(res, 404, { error: 'API route not found' });
}

async function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'Method not allowed');
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const full = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!full.startsWith(PUBLIC_DIR + path.sep) && full !== PUBLIC_DIR) return sendText(res, 403, 'Forbidden');
  try {
    const data = await fsp.readFile(full);
    res.writeHead(200, {
      'content-type': MIME[path.extname(full)] || 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
    } else {
      await serveStatic(req, res, url);
    }
  } catch (err) {
    if (!res.headersSent) {
      sendJson(res, 500, { error: err.message || 'Internal server error' });
    } else {
      try {
        res.end();
      } catch {
        // ignore
      }
    }
  }
});

server.listen(PORT, HOST, () => {
  const configured = nexusConfigured();
  console.log(`IncidentLens listening on http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  console.log(`Nexus credentials: ${configured ? 'configured' : 'MISSING (set FIREWORKS_API_KEY or run nexus login)'}`);
});

module.exports = server;
