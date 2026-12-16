'use strict';

const fs = require('node:fs/promises');
const { spawn } = require('node:child_process');
const path = require('node:path');

function runCommand(cmd, args, { cwd, timeoutMs = 60000, env = {} } = {}) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const child = spawn(cmd, args, {
      cwd,
      env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({
        code: -1,
        stdout,
        stderr: `${stderr}\n${err.message}`.trim(),
        timedOut,
        durationMs: Date.now() - startedAt,
      });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        code: typeof code === 'number' ? code : -1,
        stdout,
        stderr,
        timedOut,
        durationMs: Date.now() - startedAt,
      });
    });
  });
}

async function listFilesRecursive(root, { maxFiles = 400, skipDirs = new Set(['node_modules', '.git', 'logs', '.capy']) } = {}) {
  const results = [];
  async function walk(dir, depth) {
    if (results.length >= maxFiles) return;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (results.length >= maxFiles) return;
      if (entry.name.startsWith('.') || skipDirs.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory() && depth < 6) {
        await walk(full, depth + 1);
      } else if (entry.isFile()) {
        results.push(full);
      }
    }
  }
  await walk(root, 0);
  return results;
}

class Sandbox {
  constructor(dir, originalDir) {
    this.dir = dir;
    this.originalDir = originalDir;
  }

  static async create(originalDir, { workRoot } = {}) {
    const base = workRoot || process.env.INCIDENTLENS_WORKDIR || path.join(require('node:os').tmpdir(), 'incidentlens-sandboxes');
    await fs.mkdir(base, { recursive: true });
    const dir = await fs.mkdtemp(path.join(base, 'run-'));
    await fs.cp(originalDir, dir, {
      recursive: true,
      filter: (src) => {
        const rel = path.relative(originalDir, src);
        if (!rel) return true;
        const parts = rel.split(path.sep);
        return !parts.some((p) => ['node_modules', '.git', '.capy', 'coverage'].includes(p));
      },
    });
    return new Sandbox(dir, originalDir);
  }

  resolve(relPath) {
    const normalized = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
    const full = path.resolve(this.dir, normalized);
    const rootWithSep = this.dir.endsWith(path.sep) ? this.dir : this.dir + path.sep;
    if (!full.startsWith(rootWithSep) && full !== this.dir) {
      throw new Error(`Path escapes sandbox: ${relPath}`);
    }
    return full;
  }

  async writeFile(relPath, content) {
    const full = this.resolve(relPath);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content, 'utf8');
    return path.relative(this.dir, full).split(path.sep).join('/');
  }

  async readFile(relPath) {
    return fs.readFile(this.resolve(relPath), 'utf8');
  }

  async exists(relPath) {
    try {
      await fs.access(this.resolve(relPath));
      return true;
    } catch {
      return false;
    }
  }

  async run(cmd, args, options = {}) {
    const env = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (k === 'FIREWORKS_API_KEY' || k === 'FIREWORKS_BASE_URL') continue;
      env[k] = v;
    }
    return runCommand(cmd, args, { cwd: this.dir, timeoutMs: 60000, ...options, env });
  }

  async runNodeTests(testFile) {
    const args = ['--test'];
    if (testFile) {
      args.push(testFile);
      const exists = await this.exists(testFile);
      if (!exists) {
        return { code: 1, stdout: '', stderr: `Test file not found: ${testFile}`, timedOut: false, durationMs: 0 };
      }
    } else {
      // Node's test runner auto-discovers test files under test/, tests/, etc.
    }
    const pkgPath = path.join(this.dir, 'package.json');
    let testScript = null;
    try {
      const pkg = JSON.parse(await fs.readFile(pkgPath, 'utf8'));
      testScript = pkg.scripts && pkg.scripts.test;
    } catch {
      // no package.json
    }
    if (!testFile && testScript && !/\bnode\s+--test\b/.test(testScript)) {
      return this.run('npm', ['test', '--silent'], { timeoutMs: 90000 });
    }
    return this.run(process.execPath, args, { timeoutMs: 60000 });
  }

  async diff() {
    const result = await runCommand(
      'diff',
      ['-ruN', '--exclude=node_modules', '--exclude=.git', this.originalDir, this.dir],
      { timeoutMs: 30000 }
    );
    const text = (result.stdout || '').split('\n').map((line) => {
      if (line.startsWith('--- ')) {
        return '--- a/' + line.slice(4).replace(this.originalDir + '/', '');
      }
      if (line.startsWith('+++ ')) {
        return '+++ b/' + line.slice(4).replace(this.dir + '/', '');
      }
      if (line.startsWith('diff -ruN')) {
        return line.replace(this.originalDir + '/', 'a/').replace(this.dir + '/', 'b/');
      }
      return line;
    }).join('\n');
    return text;
  }

  async cleanup() {
    await fs.rm(this.dir, { recursive: true, force: true });
  }
}

async function readRepoContext(repoDir, { maxFiles = 25, maxBytes = 6000 } = {}) {
  const files = await listFilesRecursive(repoDir, { maxFiles: 200 });
  const contextFiles = [];
  for (const full of files) {
    const rel = path.relative(repoDir, full).split(path.sep).join('/');
    if (!/\.(js|cjs|mjs|ts|json|md)$/.test(rel)) continue;
    if (rel === 'package-lock.json' || rel.startsWith('logs/')) continue;
    if (contextFiles.length >= maxFiles) break;
    const raw = await fs.readFile(full, 'utf8').catch(() => '');
    if (!raw) continue;
    contextFiles.push({
      file: rel,
      content: raw.length > maxBytes ? `${raw.slice(0, maxBytes)}\n// ... truncated (${raw.length} chars total)` : raw,
      truncated: raw.length > maxBytes,
    });
  }
  const tree = files.map((full) => path.relative(repoDir, full).split(path.sep).join('/')).filter((f) => !f.startsWith('logs/'));
  return { files: contextFiles, tree };
}

module.exports = { Sandbox, runCommand, listFilesRecursive, readRepoContext };
