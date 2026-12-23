// Forwards /health and /api/* to the Oblivion bot from Vercel's servers.
// The browser only talks HTTPS to Vercel; Vercel calls the bot over plain HTTP.

const BOT_URL = process.env.BOT_URL || 'http://fr2.plugged.host:30194'

const FORWARDED_HEADERS = ['accept', 'authorization', 'content-type', 'x-api-key', 'x-session-token']
const DROPPED_RESPONSE_HEADERS = ['connection', 'content-encoding', 'content-length', 'keep-alive', 'transfer-encoding']

export default async function handler(req: any, res: any) {
  const url = new URL(req.url || '/', 'http://localhost')
  // /health is rewritten to /api/health by vercel.json, so map it back.
  const path = url.pathname === '/api/health' ? '/health' : url.pathname

  const headers = new Headers()
  for (const name of FORWARDED_HEADERS) {
    const value = req.headers[name]
    if (value) headers.set(name, Array.isArray(value) ? value.join(', ') : String(value))
  }
  const forwardedFor = req.headers['x-forwarded-for']
  if (forwardedFor) headers.set('x-forwarded-for', String(forwardedFor))

  let body: Buffer | undefined
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    body = Buffer.concat(chunks)
  }

  try {
    const upstream = await fetch(BOT_URL + path + url.search, {
      method: req.method,
      headers,
      body: body as any,
      // The Discord login answers with a redirect that the browser has to follow.
      redirect: 'manual',
      signal: AbortSignal.timeout(55_000),
    })

    res.statusCode = upstream.status
    upstream.headers.forEach((value, name) => {
      if (!DROPPED_RESPONSE_HEADERS.includes(name.toLowerCase())) res.setHeader(name, value)
    })
    res.setHeader('cache-control', 'no-store')
    res.end(Buffer.from(await upstream.arrayBuffer()))
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'TimeoutError'
    console.error('Bot request failed', path, error)
    res.statusCode = timedOut ? 504 : 502
    res.setHeader('content-type', 'application/json')
    res.setHeader('cache-control', 'no-store')
    res.end(JSON.stringify({
      ok: false,
      error: timedOut ? 'The API took too long to answer (over 55 seconds).' : 'The bot server is not reachable.',
    }))
  }
}
