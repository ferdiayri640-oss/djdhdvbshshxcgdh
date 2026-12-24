// Free models from OpenTyphoon and Merkium. Keys come from environment variables only.
const TYPHOON = { url: 'https://api.opentyphoon.ai/v1/chat/completions', env: 'TYPHOON_API_KEY' };
const MERKIUM = { url: 'https://chat.merkium.nl/api/v1/chat/completions', env: 'MERKIUM_API_KEY' };

const MODELS = {
  'typhoon-v2.5-30b-a3b-instruct': TYPHOON,
  'neptune-1.1': MERKIUM,
  'charon-1.2': MERKIUM,
  'charon-1.2-rp': MERKIUM,
};

const isExternalModel = id => Object.prototype.hasOwnProperty.call(MODELS, id);

async function askExternal({ model, messages, files }) {
  const p = MODELS[model];
  const key = process.env[p.env];
  if (!key) throw new Error(p.env + ' is missing in .env');

  // Only accept user/assistant text from the browser
  const chat = (Array.isArray(messages) ? messages : [])
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-16)
    .map(m => ({ role: m.role, content: m.content.slice(0, 40000) }));
  if (!chat.length) throw new Error('No message.');

  const attached = (Array.isArray(files) ? files : []).slice(0, 3)
    .map(f => '[File: ' + String(f.name) + ']\n' + String(f.content).slice(0, 30000))
    .join('\n\n');
  if (attached) chat[chat.length - 1].content = attached + '\n\n' + chat[chat.length - 1].content;

  const r = await fetch(p.url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [{ role: 'system', content: 'You are Oblivion AI. Answer in the language of the user.' }, ...chat],
      max_tokens: 2048,
    }),
    signal: AbortSignal.timeout(90000),
  });
  if (r.status === 429) throw new Error('Too many requests. Try again in a minute.');
  if (!r.ok) throw new Error('The model did not answer (HTTP ' + r.status + ').');
  const j = await r.json();
  const reply = String(j?.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  if (!reply) throw new Error('Empty answer.');
  return reply;
}

module.exports = { isExternalModel, askExternal };
