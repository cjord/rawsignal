# Raw Signal production investigation

Reviewed November 30 through December 29, 2026, inclusive UTC. Read-only production
inspection. No ingestion, account writes, deployments or changes to security rules.

## Evidence and limits

Cloudflare Worker and D1 adaptive analytics were read in six five-day windows.
Worker counts were split by event type, execution status and HTTP response status.
The December 19–20 drill-down used hourly buckets. D1 query groups were ranked by
rows read, with 141–152 groups per window under a 1,000-group limit. Aggregates
are estimates. Query groups total 13.94B vs 14.94B in database-level analytics,
so avoid treating query counts as exact or summing them into a billing estimate.
No URLs with parameters, user identifiers, private records or credentials are
needed for this analysis. Worker analytics cannot identify unique visitors.

## History failure loop

Production recorded 30 failed daily history runs, zero rows written in each.
The final errors split between 22 quarterly history failures and eight errors
about a promise created by a request that ended. Last publication was September 18.
The other three daily streams (market, graded and metrics) each succeeded 30 times.
The history code inspected matches the October 22 release candidate in Git.

1. worker/scheduled-decision.ts keeps history due until publication. The scheduler
   checks every minute. db/repository.ts resets the same run ID on restart at
   cursor zero, overwriting previous errors. The shared failure update appeared
   approximately 34,549 times, versus 34,522 history frontier reads. The failure
   statement is shared, so exact attribution to history is unavailable.
2. db/history-targets.ts ranks the full priced pool. db/history-backfill.ts
   reads the next batch's price bounds before fetching. The cursor advances only
   after successful processing. Repeated failures keep paying these costs.
3. core/clients/tcgplayer-history.ts discards the upstream HTTP status and
   performs its decompression retry for any exception, including HTTP failures.
   The records cannot distinguish access denial, throttling or provider errors.
4. The client stores a pending request promise for 15 minutes. core/market-utils.ts
   rejects the concurrent batch on the first failure while sibling loops can
   continue. In a controlled local run with six workers and 60 synthetic items,
   the first item failed, six had started at rejection and all 60 eventually
   started. This supports a request-lifetime hypothesis. It does not establish
   the exact source of the production promise errors.

### Proposed first change

Record sanitized failure class, status, retry-after, attempt count and next
eligible time. Keep attempt state durable across Worker instances. Check cooldown
before loading targets. On broad upstream failures use a small representative
probe after 5, 15, 60 and then 360 minutes, honoring longer provider delays.
Separate missing individual products from provider-wide failures. Restrict
manual decoding to matching decoding failures. Keep pending work request-local,
cache completed data only, stop scheduling after failure and await active tasks.
Use a history-specific implementation first to avoid changing unrelated jobs.
Keep the existing publication and cursor intact. Monitor time since success
independently from cron status. Verify authorized upstream access before resuming
large batches. Test denial, 429, 5xx, malformed data, partial batches, restarts,
successful recovery, exact printing and no duplicate writes.

## Traffic

357,603 web requests and 42,917 scheduled invocations. December 20 had 76,461
web requests. 59,947 arrived during 04:00–10:59 UTC. The 05:00 hour had 1,711
disconnects, preceding the first 429 hour at 06:00. At 08:00 the site received
10,231 requests, including 1,791 HTTP 429s. December 20 contributed all 7,822
monthly 429s, 6,304 of 24,145 HTTP 404s and 4,355 of 4,715 disconnects. There
were 14 execution exceptions on December 20 and nine on December 19. December
16 had 35,646 web requests, 11 disconnects and no 429s. Volume alone is an
incomplete explanation. No HTTP 503s were recorded December 20.

Cloudflare zone analytics permission was missing during the initial review.
The follow-up below identifies the affected routes. Add bounded aggregate
counts by route template, status, limiter source, cache outcome and duration.
Avoid raw paths, query strings, cookies and identifiers. Separate expected 404s
and managed challenges. Alert on both absolute counts and deviations from
normal traffic. Verify guest, logged-in and shared-network flows before tuning
limits. Keep existing protections during diagnosis.

### December 20 zone analytics follow-up

The dedicated analytics token successfully read the zone and daily and adaptive
HTTP analytics. December 20 UTC saw 343,667 edge requests, including 268,079
cached requests. The 30-day daily median was 7,907. Worker fetch counts cover
a different layer. Do not add them to edge counts. Route estimates below filter
to external requests (requestSource eyeball) to exclude internal subrequests.
Independent Cloudflare aggregates differ slightly because of sampling.

All sampled 429s were on /api/ebay/listings. Of about 12,835 requests there,
7,813 were rate limited and 3,682 ended in client disconnects. The production
quota ledger recorded 4,000 on-demand reservations, zero background calls and
the final reservation at 06:36:46 UTC (01:36:46 Eastern). No sampled 429s
preceded that second. The route can also forward an upstream 429. Reservations
measure budget consumed, not successful responses or completed eBay searches.
The previous five days used 11–19 reservations each.

December 16 had about 23,976 card-path requests and 11 eBay endpoint requests.
December 20 had about 18,934 card-path requests and 12,835 eBay requests.
The change is consistent with clients loading scripts and triggering the
automatic lookup within 320px of the panel. Only nine eBay requests carried
a verified bot category. Browser labels do not establish human identity. Neither
an attack nor a specific crawler is proven. About 3,748 missing requests were
for /favicon.ico. Network ownership and firewall events were unavailable.

Prioritize click-to-refresh for uncached eBay data, with cached values and their
timestamp visible automatically. Preserve the shared quota and product lease.
Distinguish provider throttling from local exhaustion, show the actual reset
time for local exhaustion and suppress ineffective retries. Monitor abandoned
requests, distinct product lookups and budget consumption. Address the favicon
separately. Investigate isolated product and set page 500s with exception logs.

### Listing refresh contract

Opening a card or sealed detail page can read a saved snapshot and its history
via GET. A missing or expired result requires a click to POST a refresh. The
server checks the origin and refresh header, then rechecks freshness, the
product lease and the shared 4,000-call daily limit. Those browser checks
prevent accidental requests but cannot establish human intent. Keep monitoring
quota consumption separately from GET traffic.

On a confirmed D1 budget rejection, the same Worker isolate can skip later
lease writes and advertise the reset on saved reads. This hint is scoped to
the database, UTC day and limits. A cold isolate still checks the ledger.
Provider throttles never mark the daily budget exhausted. Listing requests
bypass shared cache lookup because the responses are always private.

Compare requests by method, 429s and daily reservations over matching traffic
windows. Track icon 404s separately after adding an explicit SVG link and
cacheable legacy redirect. No new client blocking or identity tracking.

Keep expired asks visible with their fetch time if a refresh fails. A local
quota rejection blocks another attempt until midnight UTC. A provider 429
uses a one-minute pause. Staging without eBay credentials supports saved reads
only. Verify the click path with simulated listings and throttling before
release, then compare staging usage counters across passive reads.

## Database work

| Query family | Estimated rows read | Share of 14.94B |
|---|---:|---:|
| History target selection | 3.460B | 23.2% |
| Catalog product query family | 3.440B | 23.0% |
| Peer averages | 2.591B | 17.3% |
| Set heatmap | 2.475B | 16.6% |
| History batch price bounds | 0.389B | 2.6% |

About 3.183B catalog reads came from queries ending with game and kind filters.
Peer averages alone reached approximately 435M rows on December 20, compared
with 27.8M on December 28. The set heatmap consumed roughly 34M rows per
estimated execution. Analyze snapshot misses and duplicate builds by publication
before optimizing its four historical lookups. Preserve source dates, exact
printing, nearest previous observation and unknown values.

Start with history cooldown. The two history families represent a 3.85B-row
opportunity, not guaranteed savings. Then benchmark scoped detail candidates
and publication-keyed peer summaries against existing related-card ordering,
coverage and model output. Compare equivalent traffic and publication periods,
including successful history days. Capture rows per call and per publication,
cold and warm latency, write overhead and stale-result risk. Avoid adding indexes
or broad caches without measured query plans and parity tests.

### Staging read comparison

Read-only D1 tests used the same staging data for both queries. Six groups of
60 product IDs starting above 0, 200000, 400000, 550000, 620000 and 670000
returned identical earliest and latest dates by product, variant and condition.
Two ordered lookups per series through the existing composite key reduced
reported rows from 47,145 to 1,080. Fetching first also skips the bounds
lookup on failed batches and empty series. The revision window stays unchanged.

For products 497606, 610516, 476451 and 138132, moving the opposite-kind
filter into the set query returned the same ordered candidates. D1 read
388 → 79, 352 → 130, 304 → 217 and 331 → 307 rows respectively. Restricting
metrics on the first two single pages to the target and sealed peers reduced
reads from 509 → 154 and 463 → 258. Sealed pages still need both kinds.
Game-wide ranking and similarity inputs stay intact.

Forcing catalog-first peer joins yielded identical averages and identical
read counts (6,044 and 5,305). Keep the current planner choice. These are
per-query samples. Production savings depend on traffic and cache misses.
