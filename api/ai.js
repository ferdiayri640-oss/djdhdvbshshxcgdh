// Oblivion AI chat proxy (Vercel Edge runtime).
// Edge is used because TurboRouter's Cloudflare filter blocks plain server requests.
// The TurboRouter key stays on the server (FABLE_API env var) and is never sent to the browser.

export const config = { runtime: 'edge' }

const UPSTREAM = process.env.AI_UPSTREAM_URL || 'https://turborouter.net/v1/chat/completions'
const MODEL = process.env.AI_MODEL || 'claude-haiku-4-5'
const MAX_MESSAGES = 20
const MAX_CHARS = 30000
const MAX_TOTAL_CHARS = 36000
const MAX_TOKENS = 900
const RATE_LIMIT = 40
const RATE_WINDOW_MS = 10 * 60 * 1000
const UPSTREAM_TIMEOUT_MS = 25000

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
    return json({ ok: true, configured: !!getKey(), model: MODEL })
  }

  if (req.method !== 'POST') return json({ ok: false, error: 'Method not allowed.' }, 405)

  const key = getKey()
  if (!key) return json({ ok: false, error: 'AI is not set up on the server yet.' }, 500)

  if (rateLimited(req)) {
    return json({ ok: false, error: 'Too many messages. Wait a few minutes and try again.' }, 429)
  }

  let body = null
  try { body = await req.json() } catch (_) { body = null }
  const messages = cleanMessages(body && body.messages)
  if (!messages) return json({ ok: false, error: 'Send a message with up to 30000 characters.' }, 400)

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
        model: MODEL,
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
    return json({
      ok: false,
      error: busy
        ? 'The AI service is busy. Try again in a moment.'
        : 'The AI service did not answer. Try again in a moment.',
    }, 502)
  }

  const reply = replyText(data).trim()
  if (!reply) {
    console.error('AI upstream returned no text', JSON.stringify(data).slice(0, 200))
    return json({ ok: false, error: 'The AI service sent an empty answer. Try again.' }, 502)
  }

  return json({ ok: true, reply, model: data.model || MODEL })
}
