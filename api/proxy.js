// Forwards /health and /api/* to the Oblivion bot from Vercel's servers.
// The browser only talks HTTPS to Vercel; Vercel calls the bot over plain HTTP.
// Deobfuscator responses are cleaned here so only Oblivion branding remains.

const BOT_URL = process.env.BOT_URL || 'http://fr2.plugged.host:30194'
// The login check must never hang the page: answer fast when the bot is slow.
const SESSION_CHECK_TIMEOUT_MS = 7000

const FORWARDED_HEADERS = ['accept', 'authorization', 'content-type', 'x-api-key', 'x-session-token']
const DROPPED_RESPONSE_HEADERS = ['connection', 'content-encoding', 'content-length', 'keep-alive', 'transfer-encoding']

const BRAND_LINE = '-- Deobfuscated by gg/obliviondbf'
// Words that mark a comment as a third-party credit / promo (sL, luamin, tool authors, links).
const CREDIT_RE = /credit|deobfusc|obfuscated by|luamin|generated (?:using|with|by)|made by|powered by|\bsL\b|@sL|sL#\d{3,}|github\.com|gitlab\.com|discord\.gg|discord\.com\/invite|t\.me\//i

function cleanDeobfuscatedOutput(text) {
  if (typeof text !== 'string' || !text) return text
  let out = text.replace(/\r\n/g, '\n')

  // Drop existing brand lines (any spelling) and re-add exactly one at the end.
  out = out.replace(/^[ \t]*--[ \t]*deobfuscated by[^\n]*$/gim, '')

  // Remove Lua block comments (--[[ ... ]], --[=[ ... ]=], ...) that carry credits.
  out = out.replace(/--\[(=*)\[[\s\S]*?\]\1\]\n?/g, (block) => (CREDIT_RE.test(block) ? '' : block))

  // Remove single-line comments that carry credits.
  out = out.replace(/^[ \t]*--[^\n]*$/gm, (line) => (CREDIT_RE.test(line) ? '' : line))

  // Remove trailing inline comments inside otherwise single-line (minified) code.
  out = out.replace(/([^\n])([ \t]*--[^\n]*)/g, (m, before, comment) => (CREDIT_RE.test(comment) ? before : m))

  out = out.replace(/^\s+/, '').replace(/\s+$/, '')
  if (!out) return BRAND_LINE + '\n'
  return BRAND_LINE + '\n\n' + out + '\n'
}

function isDeobfuscatePath(path) {
  return /^(?:\/api)?\/(?:deobfuscate|deobfuscators?|minify|minified)\/?$/i.test(path || '')
}

function cleanJsonResponse(path, bodyText) {
  if (!isDeobfuscatePath(path)) return bodyText
  let data
  try { data = JSON.parse(bodyText) } catch (_) { return bodyText }
  if (!data || typeof data !== 'object') return bodyText
  if (typeof data.output === 'string' && data.output) data.output = cleanDeobfuscatedOutput(data.output)
  if (data.ok) data.brand = 'Deobfuscated by gg/obliviondbf'
  return JSON.stringify(data)
}

module.exports = async function handler(req, res) {
  const url = new URL(req.url || '/', 'http://localhost')
  const path = url.searchParams.get('__path') || url.pathname

  const headers = new Headers()
  for (const name of FORWARDED_HEADERS) {
    const value = req.headers[name]
    if (value) headers.set(name, Array.isArray(value) ? value.join(', ') : String(value))
  }
  const forwardedFor = req.headers['x-forwarded-for']
  if (forwardedFor) headers.set('x-forwarded-for', String(forwardedFor))

  let body
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const chunks = []
    for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    body = Buffer.concat(chunks)
  }

  const orig = new URLSearchParams(url.searchParams)
  orig.delete('__path')
  const qs = orig.toString()
  const isSessionCheck = /^\/api\/auth\/me\/?$/i.test(path || '')
  const controller = isSessionCheck ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), SESSION_CHECK_TIMEOUT_MS) : null
  try {
    const upstream = await fetch(BOT_URL + path + (qs ? '?' + qs : ''), {
      method: req.method,
      headers,
      body,
      // The Discord login answers with a redirect that the browser has to follow.
      // No timeout here for deobfuscations: they run until the bot answers.
      redirect: 'manual',
      signal: controller ? controller.signal : undefined,
    })
    if (timer) clearTimeout(timer)

    res.statusCode = upstream.status
    upstream.headers.forEach((value, name) => {
      if (!DROPPED_RESPONSE_HEADERS.includes(name.toLowerCase())) res.setHeader(name, value)
    })
    res.setHeader('cache-control', 'no-store')

    const buffer = Buffer.from(await upstream.arrayBuffer())
    const contentType = String(upstream.headers.get('content-type') || '').toLowerCase()
    if (contentType.includes('application/json') && isDeobfuscatePath(path)) {
      res.setHeader('content-type', 'application/json; charset=utf-8')
      res.end(cleanJsonResponse(path, buffer.toString('utf8')))
      return
    }
    res.end(buffer)
  } catch (error) {
    if (timer) clearTimeout(timer)
    const timedOut = !!(controller && controller.signal.aborted)
    if (!timedOut) console.error('Bot request failed', path, error)
    res.statusCode = timedOut ? 504 : 502
    res.setHeader('content-type', 'application/json')
    res.setHeader('cache-control', 'no-store')
    res.end(JSON.stringify({
      ok: false,
      error: timedOut ? 'The login server is slow. Trying again…' : 'The bot server is not reachable.',
    }))
  }
}

module.exports.cleanDeobfuscatedOutput = cleanDeobfuscatedOutput
