'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DEFAULT_BASE_URL = 'https://api.fireworks.ai/inference/v1';
const DEFAULT_MODEL = 'auto';

function loadApiKey() {
  if (process.env.FIREWORKS_API_KEY && process.env.FIREWORKS_API_KEY.trim()) {
    return process.env.FIREWORKS_API_KEY.trim();
  }
  const candidates = [
    path.join(os.homedir(), '.config', 'nexus', 'api_key'),
    path.join(process.cwd(), '.fireworks_key'),
  ];
  for (const file of candidates) {
    try {
      const value = fs.readFileSync(file, 'utf8').trim();
      if (value) return value;
    } catch {
      // try next candidate
    }
  }
  throw new Error('FIREWORKS_API_KEY is not set. Export it or sign in with the Nexus CLI.');
}

function extractJson(text) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('Model returned an empty response');
  }
  let cleaned = text.trim();
  const fence = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fence) cleaned = fence[1].trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    // fall through to brace extraction
  }
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(cleaned.slice(start, end + 1));
    } catch {
      // fall through
    }
  }
  throw new Error(`Could not parse JSON from model response: ${cleaned.slice(0, 240)}`);
}

function stripCodeFences(text) {
  if (typeof text !== 'string') return '';
  const trimmed = text.trim();
  const match = trimmed.match(/^```(?:[a-zA-Z0-9_-]+)?\s*\n([\s\S]*?)\n?```$/);
  return (match ? match[1] : trimmed).trim() + '\n';
}

class NexusError extends Error {
  constructor(message, meta) {
    super(message);
    this.name = 'NexusError';
    this.meta = meta;
  }
}

function mergeMeta(acc, meta) {
  if (!acc) return { ...meta, httpCalls: 1, attemptModels: meta.routedModel ? [meta.routedModel] : [] };
  const models = acc.attemptModels ? [...acc.attemptModels] : [];
  if (meta.routedModel && !models.includes(meta.routedModel)) models.push(meta.routedModel);
  return {
    purpose: meta.purpose || acc.purpose,
    requestedModel: meta.requestedModel || acc.requestedModel,
    routedModel: meta.routedModel || acc.routedModel,
    attemptModels: models,
    httpCalls: (acc.httpCalls || 1) + 1,
    latencyMs: (acc.latencyMs || 0) + (meta.latencyMs || 0),
    promptTokens: (acc.promptTokens || 0) + (meta.promptTokens || 0),
    completionTokens: (acc.completionTokens || 0) + (meta.completionTokens || 0),
    totalTokens: (acc.totalTokens || 0) + (meta.totalTokens || 0),
    reasoningTokens: (acc.reasoningTokens || 0) + (meta.reasoningTokens || 0),
    costUsd: (acc.costUsd || 0) + (meta.costUsd || 0),
    finishReason: meta.finishReason || acc.finishReason,
    ok: meta.ok !== false,
  };
}

class NexusClient {
  constructor(options = {}) {
    this.baseUrl = (options.baseUrl || process.env.FIREWORKS_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.model = options.model || process.env.NEXUS_MODEL || DEFAULT_MODEL;
    this.apiKey = options.apiKey || null;
    this.timeoutMs = options.timeoutMs || Number(process.env.NEXUS_TIMEOUT_MS || 150000);
  }

  resolveKey() {
    if (!this.apiKey) this.apiKey = loadApiKey();
    return this.apiKey;
  }

  async chat({ messages, maxTokens = 4096, temperature = 0.15, json = false, purpose = 'step' }) {
    const startedAt = Date.now();
    const body = {
      model: this.model,
      messages,
      max_tokens: maxTokens,
      temperature,
    };
    if (json) body.response_format = { type: 'json_object' };

    const baseMeta = {
      purpose,
      requestedModel: this.model,
      routedModel: null,
      latencyMs: 0,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      costUsd: 0,
      ok: false,
    };

    let response;
    let rawBody;
    try {
      response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${this.resolveKey()}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      rawBody = await response.text();
    } catch (err) {
      const meta = { ...baseMeta, latencyMs: Date.now() - startedAt };
      throw new NexusError(`Nexus request failed: ${err.message}`, meta);
    }

    if (!response.ok) {
      const meta = { ...baseMeta, latencyMs: Date.now() - startedAt };
      throw new NexusError(`Nexus request failed (HTTP ${response.status}): ${rawBody.slice(0, 400)}`, meta);
    }

    let data;
    try {
      data = JSON.parse(rawBody);
    } catch {
      throw new NexusError('Nexus returned a non-JSON HTTP body', { ...baseMeta, latencyMs: Date.now() - startedAt });
    }

    const choice = data.choices && data.choices[0];
    const message = (choice && choice.message) || {};
    const content = message.content || '';
    const reasoningContent = message.reasoning_content || '';
    const usage = data.usage || {};
    const meta = {
      purpose,
      requestedModel: this.model,
      routedModel: data.model || 'unknown',
      latencyMs: Date.now() - startedAt,
      promptTokens: usage.prompt_tokens || 0,
      completionTokens: usage.completion_tokens || 0,
      totalTokens: usage.total_tokens || 0,
      reasoningTokens:
        (usage.completion_tokens_details && usage.completion_tokens_details.reasoning_tokens) || 0,
      costUsd: typeof usage.cost === 'number' ? usage.cost : 0,
      finishReason: (choice && choice.finish_reason) || 'unknown',
      contentChars: content.length,
      reasoningChars: reasoningContent.length,
      ok: true,
    };
    return { content, reasoningContent, meta, raw: data };
  }

  async chatJson(args, { attempts = 3 } = {}) {
    let messages = [...args.messages];
    let maxTokens = args.maxTokens || 4096;
    let useJsonFormat = args.json !== false;
    let lastError = null;
    let combined = null;

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      let result = null;
      try {
        result = await this.chat({ ...args, messages, maxTokens, json: useJsonFormat });
        combined = mergeMeta(combined, result.meta);
      } catch (err) {
        if (err instanceof NexusError && err.meta) combined = mergeMeta(combined, err.meta);
        lastError = err;
        if (attempt === attempts) break;
        messages = [
          ...args.messages,
          {
            role: 'user',
            content: `Your previous attempt failed at the transport level (${String(err.message).slice(0, 160)}). Reply now with the requested JSON object only.`,
          },
        ];
        continue;
      }

      const content = result.content && result.content.trim();
      const truncated = result.meta.finishReason === 'length';
      let parsed = null;
      if (content) {
        try {
          parsed = extractJson(result.content);
        } catch (err) {
          lastError = err;
        }
      } else {
        lastError = new Error('Model returned an empty response');
        // Some reasoning models put the drafted answer in reasoning_content when JSON mode returns empty content.
        if (result.reasoningContent && result.reasoningContent.trim()) {
          try {
            const fromReasoning = extractJson(result.reasoningContent);
            if (fromReasoning && typeof fromReasoning === 'object' && !Array.isArray(fromReasoning)) {
              parsed = fromReasoning;
            }
          } catch {
            // keep the empty-response error
          }
        }
      }

      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return {
          data: parsed,
          meta: { ...combined, jsonAttempts: attempt, jsonRepaired: !content && parsed !== null },
          raw: content || result.reasoningContent || '',
          attempts: attempt,
        };
      }

      if (attempt === attempts) break;
      if (truncated) maxTokens = Math.min(12000, Math.ceil(maxTokens * 1.75));
      if (!content) useJsonFormat = false;
      messages = [
        ...args.messages,
        ...(content ? [{ role: 'assistant', content: result.content }] : []),
        {
          role: 'user',
          content: truncated
            ? 'Your previous reply was cut off at the token limit before it finished. Reply again with compact valid JSON only, keeping every string field brief. No markdown, no commentary, no code fences.'
            : content
              ? `Your previous reply could not be parsed as valid JSON (${lastError ? lastError.message.slice(0, 120) : 'invalid JSON'}). Reply again with ONLY a valid JSON object matching the requested schema. No markdown, no commentary, no code fences.`
              : 'Your previous reply was empty. Reply again with ONLY the raw JSON object matching the requested schema. No markdown, no commentary, no code fences.',
        },
      ];
    }

    const meta = { ...(combined || {}), jsonAttempts: attempts, ok: false };
    throw new NexusError(`Model did not return usable JSON after ${attempts} attempts: ${lastError ? lastError.message : 'unknown error'}`, meta);
  }
}

module.exports = { NexusClient, NexusError, extractJson, stripCodeFences, loadApiKey };
