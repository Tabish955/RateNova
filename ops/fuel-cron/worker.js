/**
 * The clock for the fuel sweep.
 *
 * Vercel's Hobby plan runs a cron once a day, which is no use for a price page that
 * promises to be as fresh as the regulator. So the schedule lives here instead: a
 * Cloudflare Worker with a Cron Trigger that calls one protected endpoint every
 * fifteen minutes. The Worker owns no data and holds no logic — it knocks on the
 * door, and the Vercel function does the work and writes the audit rows.
 *
 * Verified against Cloudflare's limits page (checked 23 November 2026) for the free
 * Workers plan:
 *   * 100,000 requests a day — this uses 96 (one per fifteen minutes);
 *   * 5 Cron Triggers per account — this uses one;
 *   * 10 ms CPU per cron invocation — irrelevant here, because waiting on the fetch
 *     is not CPU time, and the script only builds a request and reads a status;
 *   * no card is required to create the account or a Cron Trigger.
 *
 * Deploy:
 *   npm create cloudflare@latest -- fuel-cron   (or paste this file into the dashboard)
 *   npx wrangler secret put FUEL_SYNC_TOKEN
 *   npx wrangler deploy
 *
 * `SYNC_URL` and `FUEL_SYNC_TOKEN` are Worker secrets/vars. The token is the same one
 * set in Vercel; it never appears in the repository, in the Worker's code, or in a
 * browser.
 */

const DEFAULT_URL = 'https://ratenova.vercel.app/api/v1/fuel-prices/sync'

async function sweep(env) {
  const url = env.SYNC_URL || DEFAULT_URL
  const token = env.FUEL_SYNC_TOKEN
  if (!token) {
    return { ok: false, reason: 'FUEL_SYNC_TOKEN is not set on this Worker' }
  }

  const started = Date.now()
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    })
    const text = await response.text()
    let body = null
    try {
      body = JSON.parse(text)
    } catch {
      // A non-JSON answer means a platform error page, which is worth logging as is.
    }

    const summary = {
      ok: response.ok,
      status: response.status,
      ms: Date.now() - started,
      ran: body?.data?.ran ?? null,
      reason: body?.data?.reason ?? null,
      providers: (body?.data?.providers ?? []).map((run) => ({
        source: run.source,
        ok: run.ok,
        records: run.records,
        ms: run.ms,
        error: run.error ?? null,
      })),
    }
    // Structured, one line, so `wrangler tail` reads like a ledger.
    console.log(JSON.stringify({ at: new Date().toISOString(), ...summary }))
    return summary
  } catch (error) {
    const failure = { ok: false, status: 0, ms: Date.now() - started, error: String(error) }
    console.log(JSON.stringify({ at: new Date().toISOString(), ...failure }))
    return failure
  }
}

export default {
  /** The Cron Trigger entrypoint. */
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(sweep(env))
  },

  /**
   * A manual trigger, for when a notification lands and somebody wants it now.
   *   curl -X POST -H "x-cron-token: $CRON_TOKEN" https://fuel-cron.<you>.workers.dev/
   * The Worker's own token is separate from the sync token so that a leaked cron
   * URL cannot be used to hammer the sweep endpoint directly.
   */
  async fetch(request, env) {
    if (request.method !== 'POST') {
      return new Response('Method not allowed', { status: 405 })
    }
    // Fail closed: without a separate manual-trigger token this public Worker URL
    // must not act as a confused deputy using its server-side FUEL_SYNC_TOKEN.
    if (!env.CRON_TOKEN || request.headers.get('x-cron-token') !== env.CRON_TOKEN) {
      return new Response('Unauthorized', { status: 401 })
    }
    const summary = await sweep(env)
    return Response.json(summary, { status: summary.ok ? 200 : 502 })
  },
}
