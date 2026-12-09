# RateNova is open source

The launch post, in three lengths. Copy whichever fits the room; the long one is the
canonical version.

---

## Long — for a blog, a forum, or a channel with room

**I open-sourced RateNova today.** It is a currency converter and a national
fuel-price reference, and it is built around one unfashionable idea: **a rate
without a date is a rumour.**

Most converters show you a number and hope you do not ask when it was true. This one
puts the date first, names the source, and shows which independent sources agreed
with it — and it says so out loud when the newest published figure is yesterday's.

**The site:** https://ratenova.vercel.app
**The code:** https://github.com/Tabish955/RateNova (MIT)

### What it does

**A converter that argues with itself, in public**

- **340+ codes** — fiat currencies, digital assets, precious metals and units of
  account — converted both ways, either field editable.
- **The date on every result**, plus the raw rate, one click away, with the mirror
  that supplied it and how long ago it was read.
- **`⌘K`** to jump to any code, a **printable slip**, an **exported PDF**, and a
  **copied message that carries its own date** — because a screenshot of a rate is
  worth nothing six hours later.
- **A price-list panel**: 1,000 of something, priced in the currencies you actually
  keep pinned.

**Fuel prices, with the evidence attached**

- **180 countries**, national petrol, diesel, kerosene and LPG.
- **Six providers**, including the European Commission's Weekly Oil Bulletin for all
  27 member states, Malaysia's Ministry of Finance, and New Zealand's Commerce
  Commission.
- Every figure carries its **effective date**, its **price definition** (regulated,
  national average, market reported) and a verdict: *officially verified*,
  *corroborated*, *single source*, *disputed* or *stale*.
- Where two sources disagree, **both numbers are shown** and neither is silently
  preferred.
- Ninety days of recorded history per country and fuel, with the dates the prices
  took effect.

**An API with no key and no ceremony**

```
curl -s 'https://ratenova.vercel.app/api/rate?from=USD&to=PKR'
curl -s 'https://ratenova.vercel.app/api/v1/fuel-prices?country=ES'
curl -s  https://ratenova.vercel.app/api/v1/fuel-prices/country/ES
curl -s  https://ratenova.vercel.app/api/v1/fuel-prices/status
```

Read-only, rate-limited per address, and every reply states the date it is true for.
Quote it with the date and you are quoting something real.

**A method page that admits things**

Where each figure comes from, what is never claimed, and what happens when a source
changes shape or stops answering.

### Why open source matters here

Because the whole product is a claim about evidence, and a claim about evidence should
be checkable. You can read the parser that reads the Commission's spreadsheet, the
tier rules that decide what "corroborated" means, and the tests that fail when a
figure drifts.

It is also deliberately small: **five runtime dependencies** (React, React Router, two
fonts), one 131 kB gzipped bundle, **322 tests**, plain JavaScript in `api/` so Vercel's
deployer can trace it, and a deployment rehearsal that runs every handler from the
traced bundle the way production does.

### Privacy, in one paragraph

No account, no sign-in, no advertising tag. Preferences live in your browser under
`rn.`. The only third party that hears from a visit is Google Analytics, for aggregate
page counts — and if your browser sends Do Not Track or Global Privacy Control, the
tag is never requested at all.

### Security, before anyone asks

It went through a pre-launch audit before this announcement, not after: per-address
rate limits on every public read, a token and a constant-time compare on the only
write endpoint, row-level security with no policies and no `anon` privileges in
Postgres, HSTS/COOP/CORP, both inline scripts pinned by SHA-256 in the CSP, no
credential shape anywhere in the client bundle, and `npm audit` clean. Reports go to
https://github.com/Tabish955/RateNova/security/advisories/new — see `SECURITY.md`.

### What I want from you

1. **Use it and tell me where it is wrong.** A wrong figure with its date is a bug I
   can fix; a wrong figure without one is a bug nobody can find.
2. **Point me at a missing official source.** Coverage is honest about its gaps —
   `docs/fuel-coverage.md` lists them. A ministry URL is worth more than a star.
3. **Star it if it is useful**, so the next person looking for a dated rate finds it
   instead of a number that pretends to be live.

MIT licensed. The code is yours. The dates are the point.

---

## Medium — for a group chat or a subreddit

**RateNova is open source as of today.** https://ratenova.vercel.app ·
https://github.com/Tabish955/RateNova

It is a currency converter (340+ codes, crypto and metals included) and a fuel-price
reference for 180 countries — and every single figure carries the day it is true for,
the source it came from, and how many independent sources agree. When sources
disagree, both numbers are shown.

- Converter: either field editable, `⌘K`, printable slip, PDF export, copyable result
  with its date baked in.
- Fuel: petrol, diesel, kerosene and LPG, with *officially verified* / *corroborated*
  / *single source* / *disputed* / *stale* on every row, and 90 days of history.
- API: no key, read-only, rate limited, dated replies. `GET /api/rate?from=USD&to=PKR`
- No account. No ads. No tracking beyond an anonymous page count, and none at all if
  you send Do Not Track.
- MIT, 322 tests, 131 kB bundle, no frameworks-for-frameworks.

If you spot a wrong price, send me the country and the date — that is exactly the bug
report this thing is built to accept.

---

## Short — one paste, any room

**RateNova is open source now** — a currency converter and a fuel-price reference for
180 countries where every figure says which day it belongs to and which sources agree
with it. No account, no ads, MIT.
https://ratenova.vercel.app · https://github.com/Tabish955/RateNova
