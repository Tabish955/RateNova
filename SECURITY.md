# Security policy

RateNova is a read-only reference site: it has no accounts, no payments and no
stored user data. That removes a great deal of risk, but not all of it — the API
talks to third parties on a visitor's behalf, the fuel database is ours, and the
page loads one analytics tag. If any of that is wrong, we want to hear it.

## Reporting a vulnerability

Use GitHub's private advisory form:

**https://github.com/Tabish955/CurrencyConverter/security/advisories/new**

It is private, it reaches the maintainer directly, and it keeps the report and the
fix in one place. Please do not open a public issue for a live weakness, and please
do not test against the production database or attempt anything destructive,
high-volume or privacy-invasive.

If GitHub is not an option, open a normal issue that says only *"security — please
contact me"*, with no details, and a private channel will be arranged.

## What to include

- The URL or file, and the smallest request or click that shows the problem.
- What an attacker gains, in one sentence.
- Anything you already tried, so it is not repeated.

## What happens next

| Step | When |
| --- | --- |
| Acknowledgement | within 3 days |
| First assessment and severity | within 7 days |
| Fix, or a dated plan for one | Critical/High: as soon as it is understood. Lower: batched into the next release |
| Public note | after the fix ships, naming you if you want to be named |

There is no bug bounty. This is a small open-source project; the payment is credit.

## In scope

- `https://ratenova.vercel.app` — the site, its API (`/api/*`), and the headers it sends.
- The code in this repository, including the fuel-price database schema in `sql/`.
- Anything that exposes a server-side secret (Supabase service key, Groq key, the
  fuel sync token) to a browser, a log, an error message or a third party.

## Out of scope

- The accuracy of a published rate. That is a correctness issue: open a normal issue
  with the pair, the date and the source, and it will be fixed the same way.
- Reports that need an out-of-date browser, a rooted device or physical access.
- Missing headers that the site deliberately does not send, or a policy that is
  report-only by design (the Content-Security-Policy is deployed report-only on
  purpose, so a strict rule can be measured before it is enforced).
- Volumetric denial of service, spam and social engineering.
- Automated scanner output with no demonstrated impact.

## What is already true

These are checked by the test suite, not just asserted:

- No secret is present in client code, the built bundle or git history. The only
  keys in the browser are public by definition (none, today).
- The Supabase tables have row-level security on and no policies, and the `anon`
  role has no table privileges. The browser never speaks to the database.
- Every write path requires a token (`POST /api/v1/fuel-prices/sync`), and every
  read path is rate limited per address.
- The single inline script is pinned by SHA-256 in the Content-Security-Policy, so a
  second inline script cannot run even if one were injected.
- Analytics is aggregate page counting only, and is not requested at all when the
  browser sends Do Not Track or Global Privacy Control.

## Safe harbour

Good-faith research that follows this policy will not be pursued or reported. If in
doubt, ask first: open the advisory form and describe what you intend to test.
