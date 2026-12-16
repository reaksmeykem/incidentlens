'use strict';

const HEADER_RE =
  /^(?<ts>\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)\s+(?<level>TRACE|DEBUG|INFO|WARN|WARNING|ERROR|FATAL)\s+(?:\[(?<scope>[^\]]+)\]\s+)?(?<msg>.*)$/;
const ERROR_LINE_RE = /^(?<type>[A-Za-z_$][\w$]*(?:Error|Exception|Exit))\s*:\s*(?<msg>.*)$/;
const FRAME_RE = /^\s*at\s+(?:(?<fn>[^\s(]+)\s+\()?(?<file>[^\s()]+):(?<line>\d+):(?<col>\d+)\)?\s*$/;
const REPO_ROOT_SEGMENTS = ['src', 'lib', 'test', 'tests', 'packages', 'internal', 'app', 'server', 'cmd'];

function repoRelativePath(file) {
  if (!file) return null;
  const cleaned = file.replace(/\\/g, '/');
  if (cleaned.startsWith('node:') || cleaned.includes('node_modules/')) return null;
  for (const segment of REPO_ROOT_SEGMENTS) {
    const marker = `/${segment}/`;
    const idx = cleaned.lastIndexOf(marker);
    if (idx >= 0) {
      const candidate = cleaned.slice(idx + 1);
      if (REPO_ROOT_SEGMENTS.includes(candidate.split('/')[0])) return candidate;
    }
    if (cleaned.startsWith(`${segment}/`)) return cleaned;
  }
  const parts = cleaned.split('/');
  return parts[parts.length - 1] || cleaned;
}

function normalizeMessage(message) {
  return String(message || '')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<uuid>')
    .replace(/\b(\w+)=("[^"]*"|[^\s,;]+)/g, (match, key, rawValue) => {
      const value = rawValue.startsWith('"') ? rawValue.slice(1, -1) : rawValue;
      if (/^\d+\.\d+$/.test(value)) return `${key}=<num>`;
      if (/^\d+$/.test(value)) return `${key}=<n>`;
      if (/^(?:ORD|INV|PAY|TXN|REQ|order|ch)[-_]?[A-Za-z0-9]{2,}$/i.test(value)) return `${key}=<id>`;
      return `${key}=${value}`;
    })
    .replace(/\b(?:ORD|INV|PAY|TXN|REQ|ch)[-_][A-Za-z0-9]{2,}\b/gi, '<id>')
    .replace(/\b\d+\.\d+\b/g, '<num>')
    .replace(/\b\d+\b/g, '<n>')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractFields(message) {
  const fields = {};
  const re = /\b([a-zA-Z_][\w.-]*)=("([^"]*)"|[^\s,;]+)/g;
  let match;
  while ((match = re.exec(message))) {
    const key = match[1];
    const value = match[3] !== undefined ? match[3] : match[2];
    if (/^(order|req|request|trace|span|ts|time)$/i.test(key)) continue;
    fields[key] = value;
  }
  return fields;
}

function parseLogs(text) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  const events = [];
  const levelCounts = {};
  let current = null;
  let parsedHeaders = 0;

  const startEvent = (partial) => {
    const ev = {
      ts: null,
      level: 'UNKNOWN',
      scope: null,
      message: '',
      errorType: null,
      errorMessage: null,
      frames: [],
      rawLines: [],
      ...partial,
    };
    events.push(ev);
    current = ev;
    return ev;
  };

  for (const rawLine of lines) {
    const line = rawLine.replace(/\s+$/, '');
    if (!line.trim()) continue;
    const header = line.match(HEADER_RE);
    if (header && header.groups) {
      parsedHeaders += 1;
      const level = header.groups.level === 'WARNING' ? 'WARN' : header.groups.level;
      levelCounts[level] = (levelCounts[level] || 0) + 1;
      startEvent({
        ts: header.groups.ts,
        level,
        scope: header.groups.scope || null,
        message: header.groups.msg,
        rawLines: [line],
      });
      continue;
    }

    const errorLine = line.match(ERROR_LINE_RE);
    if (errorLine && errorLine.groups) {
      if (current && !current.errorType && current.ts) {
        current.errorType = errorLine.groups.type;
        current.errorMessage = errorLine.groups.msg;
        current.rawLines.push(line);
      } else {
        startEvent({
          level: 'ERROR',
          errorType: errorLine.groups.type,
          errorMessage: errorLine.groups.msg,
          rawLines: [line],
        });
      }
      continue;
    }

    const frame = line.match(FRAME_RE);
    if (frame && frame.groups) {
      const frameData = {
        fn: frame.groups.fn || '<anonymous>',
        file: frame.groups.file,
        line: Number(frame.groups.line),
        col: Number(frame.groups.col),
      };
      if (current) {
        current.frames.push(frameData);
        current.rawLines.push(line);
      } else {
        const ev = startEvent({ level: 'ERROR', rawLines: [line] });
        ev.frames.push(frameData);
      }
      continue;
    }

    if (current) {
      current.rawLines.push(line);
      if (!current.message && current.level === 'UNKNOWN') current.message = line;
      if (current.errorType && !current.errorMessage) current.errorMessage = line;
    } else {
      startEvent({ level: 'UNKNOWN', message: line, rawLines: [line] });
    }
  }

  const normalizedEvents = events.map((ev, index) => {
    const frames = ev.frames.map((frame) => {
      const rel = repoRelativePath(frame.file);
      return { ...frame, repoPath: rel, isApp: Boolean(rel) };
    });
    const appFrames = frames.filter((f) => f.isApp);
    const topFrame = appFrames[0] || null;
    const fields = extractFields(ev.message || '');
    const scanText = `${ev.message || ''} ${ev.errorMessage || ''}`;
    const orderMatch = scanText.match(/\b(?:order|orderId|ord)[=:]([A-Za-z0-9_-]+)/i);
    return {
      id: `E${index + 1}`,
      ts: ev.ts,
      level: ev.level,
      scope: ev.scope,
      message: ev.message || '',
      errorType: ev.errorType,
      errorMessage: ev.errorMessage,
      frames,
      appFrames,
      topFrame,
      fields,
      orderId: orderMatch ? orderMatch[1].toUpperCase() : null,
      rawLines: ev.rawLines,
      normalizedMessage: normalizeMessage(ev.errorType ? `${ev.errorType}: ${ev.errorMessage || ev.message}` : ev.message),
    };
  });

  const isErrorEvent = (ev) => ev.level === 'ERROR' || ev.level === 'FATAL' || Boolean(ev.errorType) || ev.frames.length > 0;

  // Correlate fields from every log line that shares an order id with an error event
  // (e.g. the INFO line "POST /api/checkout order=ORD-10482 country=KH items=2" before the crash).
  const fieldsByOrder = new Map();
  for (const ev of normalizedEvents) {
    if (!ev.orderId) continue;
    const acc = fieldsByOrder.get(ev.orderId) || {};
    for (const [k, v] of Object.entries(ev.fields)) acc[k] = v;
    fieldsByOrder.set(ev.orderId, acc);
  }
  for (const ev of normalizedEvents) {
    if (!ev.orderId || !isErrorEvent(ev)) continue;
    const ctx = fieldsByOrder.get(ev.orderId);
    if (ctx) ev.fields = { ...ctx, ...ev.fields };
  }
  const clustersByKey = new Map();
  for (const ev of normalizedEvents) {
    if (!isErrorEvent(ev)) continue;
    const errorName = ev.errorType || ev.level;
    const frameKey = ev.topFrame ? `${ev.topFrame.repoPath}:${ev.topFrame.line}:${ev.topFrame.fn}` : 'no-app-frame';
    const key = `${errorName} | ${ev.normalizedMessage} | ${frameKey}`;
    if (!clustersByKey.has(key)) clustersByKey.set(key, []);
    clustersByKey.get(key).push(ev);
  }

  const clusters = [...clustersByKey.entries()]
    .map(([key, list], index) => {
      const first = list[0];
      const tsList = list.map((e) => e.ts).filter(Boolean).sort();
      const fieldCounts = {};
      for (const ev of list) {
        for (const [k, v] of Object.entries(ev.fields)) {
          fieldCounts[k] = fieldCounts[k] || {};
          fieldCounts[k][v] = (fieldCounts[k][v] || 0) + 1;
        }
      }
      return {
        id: `C${index + 1}`,
        key,
        errorType: first.errorType || first.level,
        title: first.errorType
          ? `${first.errorType}: ${first.errorMessage || ''}`.trim()
          : first.message,
        normalizedMessage: first.normalizedMessage,
        count: list.length,
        firstTs: tsList[0] || null,
        lastTs: tsList[tsList.length - 1] || null,
        levels: [...new Set(list.map((e) => e.level))],
        topFrame: first.topFrame,
        fields: fieldCounts,
        sampleEvents: list,
        sampleLines: list.slice(0, 2).flatMap((e) => e.rawLines),
        scopes: [...new Set(list.map((e) => e.scope).filter(Boolean))],
      };
    })
    .sort((a, b) => b.count - a.count);

  const primaryCluster = clusters[0] || null;
  const eventsWithContext = normalizedEvents.filter((ev) => isErrorEvent(ev) || ev.level === 'WARN');

  return {
    lineCount: lines.filter((l) => l.trim()).length,
    parsedHeaders,
    levelCounts,
    events: normalizedEvents,
    clusters,
    primaryCluster,
    errorEventCount: normalizedEvents.filter(isErrorEvent).length,
    warnEventCount: eventsWithContext.filter((ev) => ev.level === 'WARN').length,
  };
}

function buildDigest(parsed, { maxClusters = 5, maxSampleLines = 8 } = {}) {
  return {
    linesAnalyzed: parsed.lineCount,
    logLevels: parsed.levelCounts,
    errorSignatures: parsed.clusters.length,
    clusters: parsed.clusters.slice(0, maxClusters).map((c) => ({
      id: c.id,
      title: c.title.slice(0, 300),
      count: c.count,
      firstSeen: c.firstTs,
      lastSeen: c.lastTs,
      level: c.errorType,
      topFrame: c.topFrame
        ? `${c.topFrame.repoPath}:${c.topFrame.line} in ${c.topFrame.fn}()`
        : null,
      observedFields: c.fields,
      sample: c.sampleLines.slice(0, maxSampleLines),
    })),
  };
}

module.exports = { parseLogs, buildDigest, normalizeMessage, extractFields, repoRelativePath };
