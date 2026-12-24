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

// Send a chat to the model's own provider. The model name goes to the provider unchanged,
// so each model card on the website really uses that model.
export async function askExternal({ model, messages, maxTokens = 2048, timeoutMs = 24000 }) {
  const entry = EXTERNAL_MODELS[model];
  if (!entry) throw providerError('Unknown model.', 400);

  const key = providerKey(entry.provider);
  if (!key) throw providerError('This model is not set up on the server yet.', 503);

  const chat = (Array.isArray(messages) ? messages : [])
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-16)
    .map(m => ({ role: m.role, content: m.content }));
  if (!chat.length) throw providerError('No message.', 400);

  let response;
  try {
    response = await fetch(entry.provider.url, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + key,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...chat],
        max_tokens: maxTokens,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    console.error('External AI request failed', model, error && error.message);
    throw providerError('The AI service did not answer. Try again in a moment.', 504);
  }

  if (response.status === 429) throw providerError('Too many requests. Try again in a minute.', 429);
  if (response.status === 401 || response.status === 403) {
    console.error('External AI key rejected', model, response.status);
    throw providerError('This model is not set up on the server yet.', 503);
  }
  if (!response.ok) {
    console.error('External AI error', model, response.status);
    throw providerError('The AI service did not answer. Try again in a moment.', response.status === 503 ? 503 : 502);
  }

  let data = null;
  try { data = await response.json(); } catch (_) { data = null; }
  const reply = replyFrom(data);
  if (!reply) {
    console.error('External AI returned no text', model);
    throw providerError('The AI service sent an empty answer. Try again.', 502);
  }
  return { reply, upstreamModel: (data && data.model) || model };
}
