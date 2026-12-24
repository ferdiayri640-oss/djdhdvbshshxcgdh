// Free models from OpenTyphoon and Merkium, used by /api/ai (api/ai.js).
// Keys come from environment variables only. They are never sent to the browser.
// Vercel environment variables: TYPHON_KEY and MERKIUM_KEY (older names are accepted too).

const TYPHOON = { url: 'https://api.opentyphoon.ai/v1/chat/completions', envs: ['TYPHON_KEY', 'TYPHOON_API_KEY', 'TYPHOON_KEY'] };
const MERKIUM = { url: 'https://chat.merkium.nl/api/v1/chat/completions', envs: ['MERKIUM_KEY', 'MERKIUM_API_KEY'] };

export const EXTERNAL_MODELS = {
  'typhoon-v2.5-30b-a3b-instruct': { label: 'Typhoon 2.5 30B', provider: TYPHOON },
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

// Send a chat to the model's own provider. The model name goes to the provider unchanged,
// so each model card on the website really uses that model.
// Merkium sometimes answers 404/5xx when a worker is busy; a short retry fixes that.
export async function askExternal({ model, messages, maxTokens = 2048, timeoutMs = 90000 }) {
  const entry = EXTERNAL_MODELS[model];
  if (!entry) throw providerError('Unknown model.', 400);

  const key = providerKey(entry.provider);
  if (!key) throw providerError('This model is not set up on the server yet.', 503);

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
  let data = null;
  let ok = false;
  let lastStatus = 0;
  let timedOut = false;

  for (let attempt = 1; attempt <= 3; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining < 3000) break;
    let response;
    try {
      response = await fetch(entry.provider.url, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + key,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body,
        signal: AbortSignal.timeout(remaining),
      });
    } catch (error) {
      const name = String((error && error.name) || '');
      timedOut = name === 'TimeoutError' || name === 'AbortError';
      console.error('External AI request failed', model, attempt, name || (error && error.message));
      await sleep(600 * attempt);
      continue;
    }

    lastStatus = response.status;
    if (response.ok) {
      try { data = await response.json(); } catch (_) { data = null; }
      if (replyFrom(data)) { ok = true; break; }
      console.error('External AI returned no text', model, attempt);
      data = null;
      await sleep(500 * attempt);
      continue;
    }

    if (response.status === 429) throw providerError('Too many requests. Try again in a minute.', 429);
    if (response.status === 401 || response.status === 403) {
      console.error('External AI key rejected', model, response.status);
      throw providerError('This model is not set up on the server yet.', 503);
    }
    if (response.status === 400 || response.status === 413) {
      console.error('External AI rejected request', model, response.status);
      throw providerError('The AI model rejected the request. Try again or send shorter files.', 400);
    }
    // 404/5xx: the provider worker may be busy. Try again.
    console.error('External AI error', model, response.status, 'attempt', attempt);
    await sleep(600 * attempt);
  }

  if (!ok) {
    if (timedOut) throw providerError('The AI service did not answer. Try again in a moment.', 504);
    throw providerError('The AI service did not answer. Try again in a moment.', lastStatus >= 500 || lastStatus === 404 ? 502 : (lastStatus || 502));
  }

  return { reply: replyFrom(data), upstreamModel: (data && data.model) || model };
}
