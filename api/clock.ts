// @ts-nocheck — this file is deliberately plain JavaScript: see the note below.
/**
 * The server's own clock.
 *
 * Everything the page dates — which daily file to ask for, whether the newest
 * published rate is today's or yesterday's, the timestamp on a printed slip —
 * is wrong if the device clock is wrong. A laptop with a flat battery or a phone
 * set two days ahead is not rare, and a site that believes it either asks for
 * files that do not exist yet or quietly claims yesterday's rate is today's.
 *
 * So the browser asks here once and keeps the offset. The reply is one line, it
 * is not cached, and it holds nothing about the visitor: no cookie, no header
 * read beyond the method, no store.
 */

/*
 * Plain JavaScript syntax only, and no imports: the deployer parses this file as
 * JavaScript to decide what to upload. Vercel accepts a TypeScript entrypoint, but
 * its tracer does not strip types before parsing, so annotations here would quietly
 * cost the function its imports. See the top of `api/rates.ts`.
 */

export default function handler(req, res) {
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store, max-age=0')

  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ error: 'Use GET.' })
    return
  }

  const now = new Date()
  res.status(200).json({
    now: now.toISOString(),
    /** The UTC calendar day: the day the published daily files are named for. */
    date: now.toISOString().slice(0, 10),
  })
}
