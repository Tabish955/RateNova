# The schedule

One Worker, one cron, one fetch every fifteen minutes.

## Why not the Vercel cron

Vercel's Hobby plan runs a cron **once a day**, and the brief asks for a full
international sweep at least every six hours. A daily job would also mean a page that
is up to 24 hours behind a notification that was published at midnight.

## What it costs

| Resource | Free allowance | What this uses |
| --- | --- | --- |
| Workers requests | 100,000 a day | 96 a day |
| Cron Triggers per account | 5 | 1 |
| CPU per cron invocation | 10 ms | Well under: the script awaits one fetch, and waiting is not CPU |
| Card required | No | No |

Limits checked on Cloudflare's Workers limits page on 23 November 2026. They can
change; the number that matters is that this use is three orders of magnitude below
the request allowance.

## Setting it up

Without a terminal, in the dashboard: Workers & Pages → **Create** → **Start with
Hello World!** → name it → **Deploy** → **Edit code** → select the sample and replace it
with `worker.js` → **Deploy**. Then Settings → Variables and Secrets → set both
`FUEL_SYNC_TOKEN` and `CRON_TOKEN`, and Settings → Trigger Events → Cron Triggers →
`*/15 * * * *`. To run a manual sweep, send a POST to the Worker's URL with the
`x-cron-token` header; an unconfigured token or a GET request is refused.

Do **not** use Create → *Upload your static files*. That box publishes pre-built static
assets and rejects any JavaScript file with "This uploader does not yet support projects
that require a build process"; it is the wrong door for a Worker, and nothing needs
uploading at all — this is one file, pasted.

With a terminal:

1. `npm create cloudflare@latest -- ratenova-fuel-cron` (or add `worker.js` and
   `wrangler.toml` to an existing Worker in the dashboard).
2. `npx wrangler secret put FUEL_SYNC_TOKEN` and paste the same token that is set in
   Vercel as `FUEL_SYNC_TOKEN`. Vercel keeps that variable write-only, so if it is no
   longer to hand, make a new one with `openssl rand -hex 32` and update Vercel first.
3. Set `CRON_TOKEN` with `npx wrangler secret put CRON_TOKEN`; it is required to authorize the public manual-trigger route. Scheduled runs do not need this header.
4. `npx wrangler deploy`.
5. Check it: `npx wrangler tail`, then wait for the next quarter hour. One JSON line
   per sweep, with each provider's count and any error.

The endpoint answers `503` when the deployment has no `FUEL_SYNC_TOKEN` and `401` when
the two copies of the token disagree, which is the usual symptom of updating only one
of them.

## Or skip the Worker entirely

`.github/workflows/fuel-sync.yml` calls the same endpoint every two hours, on its own,
with no Cloudflare account at all. That already meets the brief — a sweep at least every
six hours — and it costs about a minute of Actions time per run.

What the Worker adds is the interval and the punctuality: fifteen minutes instead of two
hours, and a schedule that starts on time instead of "best effort, occasionally late,
rarely skipped". Fuel prices are published weekly in most markets, so the difference is
small, and on the country pages a visitor-triggered sweep does the same job anyway. Run
either, or both: a sweep with nothing due changes nothing.

## What happens if the Worker dies

Nothing breaks. Visitors still get cached prices, and a page view triggers the same
sweep when a provider is due. The Worker is what makes the data fresh without needing
anyone to visit; it is not what makes the page work.
