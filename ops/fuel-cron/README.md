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

Without a terminal, in the dashboard: Workers & Pages → Create → Worker → paste
`worker.js` → Deploy → Settings → Variables and Secrets → secret `FUEL_SYNC_TOKEN` →
Settings → Trigger Events → Cron Triggers → `*/15 * * * *`. Open the Worker's URL once
to run a sweep by hand: `"ok": true` means the token matches.

With a terminal:

1. `npm create cloudflare@latest -- ratenova-fuel-cron` (or add `worker.js` and
   `wrangler.toml` to an existing Worker in the dashboard).
2. `npx wrangler secret put FUEL_SYNC_TOKEN` and paste the same token that is set in
   Vercel as `FUEL_SYNC_TOKEN`. Vercel keeps that variable write-only, so if it is no
   longer to hand, make a new one with `openssl rand -hex 32` and update Vercel first.
3. Optional: `npx wrangler secret put CRON_TOKEN` to guard the manual trigger.
4. `npx wrangler deploy`.
5. Check it: `npx wrangler tail`, then wait for the next quarter hour. One JSON line
   per sweep, with each provider's count and any error.

The endpoint answers `503` when the deployment has no `FUEL_SYNC_TOKEN` and `401` when
the two copies of the token disagree, which is the usual symptom of updating only one
of them.

## A second pair of hands

`.github/workflows/fuel-sync.yml` calls the same endpoint every six hours as a
fallback. GitHub's scheduler is best-effort and can be late by several minutes, which
is why it is a backup rather than the clock. It costs nothing on a public repository
and nothing on a private one inside the free minutes.

## What happens if the Worker dies

Nothing breaks. Visitors still get cached prices, and a page view triggers the same
sweep when a provider is due. The Worker is what makes the data fresh without needing
anyone to visit; it is not what makes the page work.
