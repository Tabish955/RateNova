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
