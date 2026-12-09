# RateNova Security Audit Report

**Run date:** 2026-12-09 UTC
**Reviewed source ref:** `590f8462b579ccc4fcd949fba9901afc795f3bf3`
**Working branch:** `arena/649e98e3-ratenova` (Arena-managed active branch)
**Outcome:** 3 source-level security/control findings remediated; no production deployment or production probing performed.

## Executive summary

The review covered the frontend, serverless API handlers, external data providers, Supabase integration and schema, scheduled sync paths, deployment configuration, dependencies, and available Git history. Three concrete issues were corrected:

1. The public Cloudflare Worker manual trigger treated its separate `CRON_TOKEN` as optional, allowing an unauthenticated HTTP caller to invoke a sweep when the Worker held `FUEL_SYNC_TOKEN`.
2. The fuel sync API accepted its credential in a URL and allowed a state-changing GET request.
3. The fuel API rate limiter keyed requests to the caller-controlled first `X-Forwarded-For` value rather than the established proxy-aware client identity.

Additional resource-safety bounds now cap upstream response sizes and spreadsheet archive expansion. These are preventive hardening changes; no malicious upstream payload was observed or used to claim an exploit.

No server-side credentials were read, printed, or added to the report. Source and tests were run locally with fixture/stub data. The production website, Vercel project, Cloudflare Worker, and live Supabase project were not contacted.

## Findings and remediation

### RN-SEC-01 — Unauthenticated manual sync trigger when `CRON_TOKEN` is unset

- **Severity:** Medium (conditional deployment exposure)
- **Verdict:** Confirmed source-level fail-open; deployed exposure depends on Worker configuration.
- **Source:** `ops/fuel-cron/worker.js:87-97` (previously the guard only rejected a request when `env.CRON_TOKEN` was truthy and the supplied header differed).
- **Boundary / impact:** An unauthenticated internet caller could use a deployed Worker as a confused deputy: the Worker holds `FUEL_SYNC_TOKEN` and forwards it to the protected Vercel sync route. A manual request defaults to a forced sweep, which can trigger provider fetches and database writes earlier or more often than intended. This finding requires the Worker to be deployed with `FUEL_SYNC_TOKEN` set and `CRON_TOKEN` absent.
- **Safe verification:** Regression tests call the Worker handler with fixture URLs and a stubbed `fetch`. With no `CRON_TOKEN`, it now returns 401 and never calls the sync URL; valid-token forwarding is separately tested. No external endpoint is used.
- **Fix:** The manual HTTP path now fails closed unless `CRON_TOKEN` is configured and matches, and only accepts POST. `ops/fuel-cron/README.md` and `wrangler.toml` now mark the manual token as required. Scheduled `scheduled()` runs remain unchanged.
- **Deployment follow-up:** If the Worker is deployed and the manual route is needed, an operator must configure the `CRON_TOKEN` Cloudflare secret before deploying this change. This audit did not inspect or alter Cloudflare secrets.

### RN-SEC-02 — Sync credential accepted in URL; GET allowed to trigger the sync

- **Severity:** Low
- **Verdict:** Confirmed unsafe credential-handling path in source; no evidence that a real token was sent this way.
- **Source:** `api/v1/fuel-prices/sync.ts` (previously fell back to `readQuery(req).token` and permitted both GET and POST).
- **Boundary / impact:** A caller choosing the query-token path places a bearer credential in the URL, where request logs, browser history, and referrer handling can expose it. Supporting GET for a state-changing sync also violates safe HTTP semantics and creates avoidable cross-site trigger risk if a credential-bearing URL is ever used.
- **Safe verification:** Regression tests assert that a correct token in the query string is rejected with 401, and GET with a valid Authorization header is rejected with 405. Existing tests continue to cover a valid POST Bearer header and wrong/missing credentials.
- **Fix:** The route now accepts only POST and requires the exact `Authorization: Bearer …` form. The query parameter is never considered. Token digests are compared using `timingSafeEqual`.

### RN-SEC-03 — Caller-controlled forwarded address could evade the fuel API limiter

- **Severity:** Low (abuse-control gap; not an authorization bypass)
- **Verdict:** Confirmed code-path weakness. The exact proxy-header behavior in production was not live-verified.
- **Source:** `api/v1/fuel-prices/_shared.ts:186-205` (previously selected the first comma-separated `X-Forwarded-For` value).
- **Boundary / impact:** Where the ingress proxy appends its address to the forwarded chain, a caller can vary the left-most value between requests and obtain separate in-memory buckets, bypassing the intended per-address ceiling on public fuel endpoints. This limiter is per serverless instance and is not a DDoS control; no claim is made that this alone enables a volumetric outage.
- **Safe verification:** A local regression test holds the trusted client identity constant while varying the caller-controlled forwarded value; requests now reach the same bucket and the request after the configured limit receives 429.
- **Fix:** The fuel API uses the existing `clientKey` helper, which prefers the deployment proxy's `x-real-ip` and otherwise uses the last forwarded hop, matching the identity handling in the other API routes.
- **Deployment follow-up:** Confirm in Vercel's ingress configuration that the selected `x-real-ip`/last forwarded hop is overwritten or appended by the trusted proxy, rather than accepted from the client. This requires an owner-side deployment check and was not tested against production.

## Additional hardening applied

- `src/lib/rate-http.ts` now bounds streamed response reads: JSON at 1 MiB, text at 8 MiB, and binary at 8 MiB, including when `Content-Length` is absent or inaccurate.
- `src/lib/fuel/xlsx.ts` now limits compressed archive size to 8 MiB, archive entries to 2,048, each expanded entry to 16 MiB, and total expanded content to 64 MiB. The stream is cancelled once a limit is exceeded.
- Local Semgrep initially highlighted the unbounded response buffers; after these changes, the configured local rules reported zero findings. The initial heuristic result was treated as a resource-hardening lead, not as proof of a remotely exploitable vulnerability.

## Scope and coverage

The review mapped and examined:

- Browser entry, React routes/components, local-storage use, link/image sources, analytics bootstrapping, and DOM/code-execution sinks.
- API methods, authentication, query parsing, rate-limit identity, cache/CORS behavior, upstream requests, response handling, and error paths.
- Fuel provider URLs/parsers, the custom XLSX reader, sync lock/state, Supabase REST access, environment-variable boundaries, SQL RLS/revokes, and scheduler/Worker paths.
- `vercel.json`, GitHub Actions, `ops/fuel-cron`, package manifest/lockfile, the existing security test suite, and Git history.

The local repository was initially shallow. Git history was fetched for `main`; 65 commits and 914 unique historical blobs were reviewed by high-confidence secret-pattern checks. The patterns found no likely API keys, service JWTs, credential-bearing database URLs, AWS access keys, or private-key PEM blocks. This is a pattern-based check, not a guarantee that every possible secret format was detected.

No confirmed client-side XSS sink, user-controlled server-side URL/SSRF path, exposed server secret, unauthenticated Supabase table access path, or dependency advisory was established in the reviewed source. The existing report-only CSP is documented as intentional in `SECURITY.md`; it was not reclassified as a vulnerability.

## Verification results

| Check | Result |
| --- | --- |
| `npm test` | **Pass:** 35 test files, 331 tests |
| `npm run build` | **Pass:** TypeScript check and Vite production build |
| `npm audit` | **Pass:** 0 advisories reported |
| Local Semgrep rules | **Pass after fixes:** 0 findings across 61 API/library/Worker targets; 4 local rules |
| Secret-pattern scan | **Pass:** no configured high-confidence pattern matches in current tracked text or 914 historical blobs |
| `git diff --check` | **Pass** |

The project test suite uses fixture data and stubbed upstream responses for the relevant handler tests. No production requests, live provider requests, or live database writes were made by this audit.

## Capabilities and limitations

- **Repository access / package files / source edits / terminal / Git diff / tests / history:** available and used. The checkout had 489 tracked files at audit start; full source inventory and security-sensitive paths were reviewed.
- **Official Cloudflare security-audit skill:** the complete public repository was cloned locally under ignored `node_modules/.cache/cloudflare-security-audit-skill` and not added to the patch. Its six-phase guidance was applied manually. The Agent Mode did not expose a Skills CLI/loader, so this should not be read as a platform-managed installation.
- **Multiple independent agents:** unavailable in this session. No independent-agent verification is claimed. Findings were cross-checked against source, regression tests, and local static scanning, but this is not equivalent to a fresh independent reviewer.
- **Security tools:** Semgrep was installed locally for this audit only. `npm audit` was run. CodeQL, Gitleaks, Trivy, Docker, and OWASP ZAP were not installed/available; no unsupported availability is claimed. Semgrep used local review rules rather than the remote curated registry.
- **Execution isolation:** the workspace provides a sandbox, but the strict no-network, read-only target, empty-environment, and OS-enforced resource controls described by the skill were not independently verifiable here. Tests were limited to the repository's existing suite and mocked/fixture checks; no live target or deployment was exercised. This remains a validation limitation.
- **Deployment state:** the actual Vercel, Cloudflare, and Supabase configuration, secret presence, deployed version, and effective database policies cannot be established from repository source alone. Owner-side checks listed above remain outstanding.
- **Branch restriction:** Arena fixes this session to `arena/649e98e3-ratenova`; creating or switching to a separate `security-audit` branch was not permitted. All modifications are on the current branch.
- **Delivery / deployment:** no merge or deployment was performed. A pull request can be opened from the current Arena branch for review; production changes still require the owner's approval.

## Recommended owner-side follow-up

1. Confirm whether the Cloudflare Worker is deployed; if so, set a distinct strong `CRON_TOKEN` before enabling the manual route.
2. Verify Vercel supplies a trusted client address header and overwrites or appends the forwarded chain as assumed by the limiter.
3. Verify the live Supabase project has RLS enabled on every fuel table, no unintended policies, and no `anon`/`authenticated` table privileges.
4. Review Vercel/Cloudflare environment variable names and access controls in their dashboards without sharing secret values.
5. Have a fresh reviewer validate this report and the source changes before merge; independently inspect any deployment-only behaviors.
