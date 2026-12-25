// Oblivion AI chat proxy (Vercel Edge runtime).
// Edge is used because TurboRouter's Cloudflare filter blocks plain server requests.
// All keys stay on the server (Vercel environment variables) and are never sent to the browser.

import { EXTERNAL_MODELS, FALLBACK_MODEL, isExternalModel, isExternalModelConfigured, askExternal } from '../ai-providers.js';

export const config = { runtime: 'edge' }

const UPSTREAM = process.env.AI_UPSTREAM_URL || 'https://turborouter.net/v1/chat/completions'
const MODEL = process.env.AI_MODEL || 'claude-haiku-4-5'
// Cloud models. GPT-6.3 Astra runs in the browser (astra-local.js) and does not use this endpoint.
// The free models come from ai-providers.js; each one goes to its own provider.
const MODELS = [
  { id: 'claude-haiku-4.5', label: 'Claude Haiku 4.5', upstream: MODEL, kind: 'turbo' },
  ...Object.entries(EXTERNAL_MODELS).map(([id, m]) => ({ id, label: m.label, upstream: id, kind: 'external' })),
]
const DEFAULT_MODEL = MODELS[0]
function pickModel(raw) {
  const key = String(raw || '').trim().toLowerCase()
  if (!key) return DEFAULT_MODEL
  return MODELS.find(m => m.id.toLowerCase() === key || m.label.toLowerCase() === key) || null
}
const MAX_MESSAGES = 20
const MAX_CHARS = 30000
const MAX_TOTAL_CHARS = 36000
const MAX_TOKENS = 900
const EXTERNAL_MAX_TOKENS = 2048
const RATE_LIMIT = 40
const RATE_WINDOW_MS = 10 * 60 * 1000
const UPSTREAM_TIMEOUT_MS = 25000
const EXTERNAL_TIMEOUT_MS = 120000
const FALLBACK_TIMEOUT_MS = 60000
const BOT_URL = process.env.BOT_URL || 'http://fr2.plugged.host:30194'
const OWNER_ID = '1521702458202525736'
const MAX_FILES = 5
const MEMBER_MAX_FILE_BYTES = 512000 // 500 KB
const PREMIUM_MAX_FILE_BYTES = 1048576 // 1 MB
const MODEL_CHAR_BUDGET = 300000
const EXTERNAL_CHAR_BUDGET = 90000

const SYSTEM_PROMPT = [
  'You are Oblivion AI, the assistant on the Oblivion website (a Lua and Luau deobfuscator).',
  'Help with Lua, Luau, obfuscation, deobfuscation, scripting and how to use the Oblivion site and API.',
  'Give clear, practical answers. Use short code examples when they help.',
  'Refuse requests that ask for malware, phishing, account theft or other clearly harmful code.',
].join(' ')

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

function getKey() {
  return (process.env.FABLE_API || process.env.TURBOROUTER_API_KEY || process.env.AI_API_KEY || '').trim()
}

function modelReady(model) {
  return model.kind === 'external' ? isExternalModelConfigured(model.id) : !!getKey()
}

function rateLimited(req) {
  const ip = String(
    req.headers.get('x-real-ip') ||
    (req.headers.get('x-forwarded-for') || '').split(',')[0] ||
    'unknown'
  ).trim()
  const hits = globalThis.__oblivionAiHits || (globalThis.__oblivionAiHits = new Map())
  const now = Date.now()
  const active = (hits.get(ip) || []).filter(t => now - t < RATE_WINDOW_MS)
  if (active.length >= RATE_LIMIT) return true
  active.push(now)
  hits.set(ip, active)
  if (hits.size > 500) {
    for (const [k, v] of hits) {
      if (!v.some(t => now - t < RATE_WINDOW_MS)) hits.delete(k)
    }
  }
  return false
}

function byteLength(text) {
  return new TextEncoder().encode(text).length
}

function formatBytes(bytes) {
  if (bytes >= 1048576) return (bytes / 1048576).toFixed(1).replace(/\.0$/, '') + ' MB'
  if (bytes >= 1024) return Math.round(bytes / 1024) + ' KB'
  return bytes + ' B'
}

// Ask the bot who owns this session token. null = not logged in, undefined = check failed.
async function fetchSessionUser(req) {
  const token = (req.headers.get('x-session-token') || '').trim()
  if (!token) return null
  const urls = []
  try { urls.push(new URL(req.url).origin + '/api/auth/me') } catch (_) {}
  urls.push(BOT_URL.replace(/\/$/, '') + '/api/auth/me')
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: { 'x-session-token': token, accept: 'application/json' },
        signal: AbortSignal.timeout(6000),
      })
      if (res.status === 401 || res.status === 403) return null
      if (!res.ok) continue
      const data = await res.json()
      return data && data.ok && data.user ? data.user : null
    } catch (_) {}
  }
  return undefined
}

function roleInfo(user) {
  const id = String(user.id || user.userId || '')
  const owner = !!(user.owner || id === OWNER_ID)
  const admin = !!(user.admin || owner)
  const premium = !!(user.premium || admin)
  if (owner || admin) return { role: owner ? 'owner' : 'admin', unlimited: true, maxBytes: Infinity }
  if (premium) return { role: 'premium', unlimited: false, maxBytes: PREMIUM_MAX_FILE_BYTES }
  return { role: 'member', unlimited: false, maxBytes: MEMBER_MAX_FILE_BYTES }
}

function parseFiles(raw, maxBytes) {
  if (raw === undefined || raw === null) return { files: [] }
  if (!Array.isArray(raw)) return { error: 'Invalid files.' }
  const files = []
  for (const item of raw.slice(0, MAX_FILES)) {
    if (!item || typeof item !== 'object') continue
    const name = String(item.name || 'file').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 120) || 'file'
    const content = typeof item.content === 'string' ? item.content : ''
    if (!content.trim()) continue
    if (content.includes('\u0000')) return { error: 'Only text files are supported.' }
    const bytes = byteLength(content)
    if (bytes > maxBytes) {
      return { error: 'File "' + name + '" is too large (' + formatBytes(bytes) + '). Your limit is ' + formatBytes(maxBytes) + ' per file.' }
    }
    files.push({ name, content })
  }
  return { files }
}

// Put the attached files in front of the last user message. Long text is cut so the model fits.
function attachFiles(messages, files, budgetChars = MODEL_CHAR_BUDGET) {
  if (!files.length) return messages
  const out = messages.map(m => ({ role: m.role, content: m.content }))
  let last = -1
  for (let i = out.length - 1; i >= 0; i--) if (out[i].role === 'user') { last = i; break }
  if (last < 0) return messages
  const question = out[last].content
  let budget = Math.max(0, budgetChars - question.length)
  const blocks = []
  for (const f of files) {
    const header = '[Attached file: ' + f.name + ']\n'
    if (budget <= 0) {
      blocks.push('[Attached file: ' + f.name + ' — not sent: the context limit was reached.]')
      continue
    }
    let text = f.content
    let note = ''
    const room = budget - header.length
    if (text.length > room) {
      text = room > 0 ? text.slice(0, room) : ''
      note = '\n[... file shortened to fit the AI context. Total size: ' + formatBytes(byteLength(f.content)) + ' ...]'
    }
    const block = header + text + note
    blocks.push(block)
    budget -= block.length
  }
  out[last].content = blocks.join('\n\n') + '\n\n' + question
  return out
}

function cleanMessages(raw) {
  if (!Array.isArray(raw)) return null
  const out = []
  for (const m of raw.slice(-MAX_MESSAGES)) {
    if (!m || typeof m !== 'object') continue
    const role = m.role === 'assistant' ? 'assistant' : m.role === 'user' ? 'user' : null
    if (!role) continue
    let content = typeof m.content === 'string' ? m.content.trim() : ''
    if (!content) continue
    if (content.length > MAX_CHARS) content = content.slice(0, MAX_CHARS)
    out.push({ role, content })
  }
  if (!out.length || !out.some(m => m.role === 'user')) return null
  const total = out.reduce((n, m) => n + m.content.length, 0)
  if (total > MAX_TOTAL_CHARS) return null
  return out
}

function replyText(data) {
  const msg = data && data.choices && data.choices[0] && data.choices[0].message
  const content = msg && msg.content
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content.map(part => (typeof part === 'string' ? part : (part && part.text) || '')).join('')
  }
  return ''
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204 })

  if (req.method === 'GET') {
    return json({
      ok: true,
      configured: MODELS.some(modelReady),
      model: MODEL,
      models: MODELS.map(m => ({ id: m.id, label: m.label, ready: modelReady(m) })),
    })
  }

  if (req.method !== 'POST') return json({ ok: false, error: 'Method not allowed.' }, 405)

  if (rateLimited(req)) {
    return json({ ok: false, error: 'Too many messages. Wait a few minutes and try again.' }, 429)
  }

  let body = null
  try { body = await req.json() } catch (_) { body = null }

  // Each model card sends its own model id; route it to that model's provider.
  const model = pickModel(body && body.model)
  if (!model) return json({ ok: false, error: 'Unknown model.' }, 400)
  if (!modelReady(model)) {
    return json({ ok: false, error: model.label + ' is not set up on the server yet.' }, 503)
  }

  // Login is optional: guests use the member limit. A valid session can raise the file limit.
  const user = await fetchSessionUser(req)
  if (user === undefined) console.error('AI login check failed; using guest limit')
  const role = user && typeof user === 'object'
    ? roleInfo(user)
    : { role: 'member', unlimited: false, maxBytes: MEMBER_MAX_FILE_BYTES }

  const parsedFiles = parseFiles(body && body.files, role.maxBytes)
  if (parsedFiles.error) return json({ ok: false, error: parsedFiles.error }, 413)
  let messages = cleanMessages(body && body.messages)
  if (!messages) return json({ ok: false, error: 'Send a message with up to 30000 characters.' }, 400)
  messages = attachFiles(messages, parsedFiles.files, model.kind === 'external' ? EXTERNAL_CHAR_BUDGET : MODEL_CHAR_BUDGET)

  if (model.kind === 'external' || isExternalModel(model.id)) {
    // Charon models can think for 30+ seconds. Send the first byte at once so the edge
    // runtime keeps the request open (it allows streaming for up to 300 seconds).
    const encoder = new TextEncoder()
    const stream = new ReadableStream({
      async start(controller) {
        controller.enqueue(encoder.encode(' '))
        let payload
        try {
          let out
          let fallbackFrom = ''
          try {
            out = await askExternal({
              model: model.upstream,
              messages,
              maxTokens: EXTERNAL_MAX_TOKENS,
              timeoutMs: EXTERNAL_TIMEOUT_MS,
            })
          } catch (firstError) {
            // Merkium models can be busy or offline. Answer with Typhoon instead and say so in the reply.
            if (model.id === FALLBACK_MODEL || !isExternalModelConfigured(FALLBACK_MODEL) || (firstError && firstError.status === 400)) throw firstError
            console.error('AI fallback to', FALLBACK_MODEL, 'for', model.id, ':', firstError && firstError.message)
            out = await askExternal({
              model: FALLBACK_MODEL,
              messages,
              maxTokens: EXTERNAL_MAX_TOKENS,
              timeoutMs: FALLBACK_TIMEOUT_MS,
            })
            fallbackFrom = model.label
          }
          let reply = out.reply
          if (fallbackFrom) {
            reply = '*Note: ' + fallbackFrom + ' did not answer (the model is busy or offline). Typhoon 2.5 30B answered instead.*\n\n' + reply
          }
          payload = {
            ok: true,
            reply,
            model: model.label,
            modelId: model.id,
            upstreamModel: out.upstreamModel,
            fallbackModel: fallbackFrom ? FALLBACK_MODEL : undefined,
          }
        } catch (error) {
          console.error('AI external request failed', model.id, error && error.message)
          payload = {
            ok: false,
            error: (error && error.message) || 'The AI service did not answer. Try again in a moment.',
            code: (error && error.status) || 502,
          }
        }
        controller.enqueue(encoder.encode(JSON.stringify(payload)))
        controller.close()
      },
    })
    return new Response(stream, {
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    })
  }

  const key = getKey()
  if (!key) return json({ ok: false, error: 'AI is not set up on the server yet.' }, 500)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS)
  let upstream
  try {
    upstream = await fetch(UPSTREAM, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + key,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        model: model.upstream,
        messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...messages],
        max_tokens: MAX_TOKENS,
      }),
      signal: controller.signal,
    })
  } catch (error) {
    console.error('AI upstream request failed', error && error.message)
    return json({ ok: false, error: 'The AI service did not answer. Try again in a moment.' }, 504)
  } finally {
    clearTimeout(timer)
  }

  const text = await upstream.text()
  let data = null
  try { data = JSON.parse(text) } catch (_) { data = null }

  if (!upstream.ok || !data) {
    console.error('AI upstream error', upstream.status, text.slice(0, 200))
    const busy = upstream.status === 429 || upstream.status === 503
    const tooBig = upstream.status === 400 || upstream.status === 413
    return json({
      ok: false,
      error: busy
        ? 'The AI service is busy. Try again in a moment.'
        : tooBig
          ? 'The AI model rejected the request. The attached files may be too large for it.'
          : 'The AI service did not answer. Try again in a moment.',
    }, 502)
  }

  const reply = replyText(data).trim()
  if (!reply) {
    console.error('AI upstream returned no text', JSON.stringify(data).slice(0, 200))
    return json({ ok: false, error: 'The AI service sent an empty answer. Try again.' }, 502)
  }

  return json({ ok: true, reply, model: model.label, modelId: model.id, upstreamModel: data.model || model.upstream })
}
