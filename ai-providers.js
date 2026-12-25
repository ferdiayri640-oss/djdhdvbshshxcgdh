// Free models from OpenTyphoon, Merkium and Kilo AI Gateway, used by /api/ai (api/ai.js).
// Keys come from environment variables only. They are never sent to the browser.
// Vercel environment variables: TYPHON_KEY and MERKIUM_KEY (older names are accepted too).
// Kilo free models work without a key (200 requests per hour per IP). KILO_KEY is optional.

const TYPHOON = { url: 'https://api.opentyphoon.ai/v1/chat/completions', envs: ['TYPHON_KEY', 'TYPHOON_API_KEY', 'TYPHOON_KEY'], minGapMs: 0 };
// Merkium allows one request every 2 seconds per key. All website users share one key,
// so requests are spaced out and busy errors (body code 429) are retried after a wait.
const MERKIUM = { url: 'https://chat.merkium.nl/api/v1/chat/completions', envs: ['MERKIUM_KEY', 'MERKIUM_API_KEY'], minGapMs: 2300 };
// Kilo free chat models: fast, free, no daily limit published. Anonymous requests need no key.
const KILO = { url: 'https://ai-gateway.kilo.ai/api/v1/chat/completions', envs: ['KILO_KEY', 'KILO_API_KEY'], keyless: true, minGapMs: 0 };

export const FALLBACK_MODEL = 'typhoon-v2.5-30b-a3b-instruct';

export const EXTERNAL_MODELS = {
  'typhoon-v2.5-30b-a3b-instruct': { label: 'Typhoon 2.5 30B', provider: TYPHOON },
  'nvidia/nemotron-3.5-lightning:free': { label: 'Nemotron 3.5 Lightning', provider: KILO },
  'kilo-auto/free': { label: 'Kilo Auto', provider: KILO },
  'upstage/solar-mini-4-5-free': { label: 'Solar Mini 4.5', provider: KILO },
  'neptune-1.1': { label: 'Neptune 1.1', provider: MERKIUM },
  'charon-1.2': { label: 'Charon 1.2', provider: MERKIUM },
  'charon-1.2-rp': { label: 'Charon 1.2 RP', provider: MERKIUM },
};

const SYSTEM_PROMPT = 'You are Oblivion AI, the assistant on the Oblivion website (a Lua and Luau deobfuscator). ' +
  'Help with Lua, Luau, obfuscation, deobfuscation, scripting and how to use the Oblivion site and API. ' +
  'Give clear, practical answers. Answer in the language of the user. ' +
  'Refuse requests that ask for malware, phishing, account theft or other clearly harmful code.';

export function isExternalModel(id) {
  return Object.prototype.hasOwnProperty.call(EXTERNAL_MODELS, id);
}

function providerKey(provider) {
  for (const name of provider.envs) {
    const value = String(process.env[name] || '').trim();
    if (value) return value;
  }
  return '';
}

export function isExternalModelConfigured(id) {
  const model = EXTERNAL_MODELS[id];
  if (!model) return false;
  if (model.provider.keyless) return true;
  return !!providerKey(model.provider);
}

function providerError(message, status) {
  const error = new Error(message);
  error.status = status || 502;
  return error;
}

function replyFrom(data) {
  const message = data && data.choices && data.choices[0] && data.choices[0].message;
  const content = message && message.content;
  if (typeof content === 'string') return content.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  if (Array.isArray(content)) {
    return content
      .map(part => (typeof part === 'string' ? part : (part && part.text) || ''))
      .join('')
      .replace(/<think>[\s\S]*?<\/think>/g, '')
      .trim();
  }
  return '';
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Keep a minimum gap between requests to the same provider (per isolate).
const slots = new WeakMap();
async function waitForSlot(provider) {
  const gap = provider.minGapMs || 0;
  if (!gap) return;
  const prev = slots.get(provider) || Promise.resolve();
  let release;
  const next = new Promise(r => { release = r; });
  slots.set(provider, next);
  await prev;
  const wait = (provider.lastStart || 0) + gap - Date.now();
  if (wait > 0) await sleep(wait);
  provider.lastStart = Date.now();
  release();
}

// Send a chat to the model's own provider. The model name goes to the provider unchanged,
// so each model card on the website really uses that model.
// Merkium answers 502 with body code 429 when the model is busy or requests come too fast.
// Wait and retry so the answer still arrives.
export async function askExternal({ model, messages, maxTokens = 2048, timeoutMs = 120000 }) {
  const entry = EXTERNAL_MODELS[model];
  if (!entry) throw providerError('Unknown model.', 400);

  const key = providerKey(entry.provider);
  if (!key && !entry.provider.keyless) throw providerError('This model is not set up on the server yet.', 503);

  const chat = (Array.isArray(messages) ? messages : [])
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-16)
    .map(m => ({ role: m.role, content: m.content }));
  if (!chat.length) throw providerError('No message.', 400);

  const body = JSON.stringify({
    model,
    messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...chat],
    max_tokens: maxTokens,
  });
  const deadline = Date.now() + timeoutMs;
  const maxAttempts = 4;
  let data = null;
  let ok = false;
  let lastStatus = 0;
  let timedOut = false;
  let busy = false;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining < 3000) break;
    await waitForSlot(entry.provider);
    let response;
    try {
      response = await fetch(entry.provider.url, {
        method: 'POST',
        headers: {
          ...(key ? { Authorization: 'Bearer ' + key } : {}),
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body,
        signal: AbortSignal.timeout(deadline - Date.now()),
      });
    } catch (error) {
      const name = String((error && error.name) || '');
      const message = String((error && error.message) || '');
      timedOut = name === 'TimeoutError' || name === 'AbortError' || /timeout|abort/i.test(message);
      console.error('External AI request failed', model, attempt, name || message);
      await sleep(800 * attempt);
      continue;
    }

    lastStatus = response.status;
    if (response.ok) {
      try { data = await response.json(); } catch (_) { data = null; }
      if (replyFrom(data)) { ok = true; break; }
      console.error('External AI returned no text', model, attempt);
      data = null;
      await sleep(800 * attempt);
      continue;
    }

    let errBody = '';
    try { errBody = await response.text(); } catch (_) {}
    let errCode = 0;
    try { const j = JSON.parse(errBody); errCode = Number(j && j.code) || 0; } catch (_) {}

    if (response.status === 401 || response.status === 403) {
      console.error('External AI key rejected', model, response.status);
      throw providerError('This model is not set up on the server yet.', 503);
    }
    if (response.status === 400 || response.status === 413) {
      console.error('External AI rejected request', model, response.status);
      throw providerError('The AI model rejected the request. Try again or send shorter files.', 400);
    }

    const rateLimited = response.status === 429 || errCode === 429 || /rate limit|suffered an error|busy|overload/i.test(errBody);
    if (rateLimited) {
      busy = true;
      const retryAfter = Number(response.headers.get('retry-after')) || 0;
      const waitMs = Math.max(2500, retryAfter * 1000) + (attempt * 400);
      console.error('External AI busy', model, response.status, 'attempt', attempt, 'wait', waitMs);
      if (remaining - waitMs > 3000) await sleep(waitMs);
      continue;
    }

    // 404/5xx: the provider worker may be busy. Try again.
    console.error('External AI error', model, response.status, 'attempt', attempt);
    await sleep(800 * attempt);
  }

  if (!ok) {
    if (busy) throw providerError('The model is busy right now. Please try again in a minute.', 503);
    if (timedOut) throw providerError('The AI service did not answer. Try again in a moment.', 504);
    throw providerError('The AI service did not answer. Try again in a moment.', lastStatus === 404 || lastStatus >= 500 ? 502 : (lastStatus || 502));
  }

  return { reply: replyFrom(data), upstreamModel: (data && data.model) || model };
}
