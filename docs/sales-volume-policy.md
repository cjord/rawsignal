# Price history and sales volume · 2026-12-31

Daily TCGCSV prices continue to build dated history. The guard cron stops after heatmap work. It never resumes direct TCGplayer history requests, even with an outstanding checkpoint. Keep the existing history readiness marker, archived buckets and manual staging backfill capability. Neither visitor requests nor deployment should trigger a backfill.

## Evidence

The direct detailed quarterly history endpoint returned HTTP 403 from Workers and on a local check of product 42350. The local response was HTML. These results do not establish why access was denied. The last successful backfill was September 18. From September 19 through the December 31 check, 104 failed runs recorded zero writes.

The production check found 18,468 priced printings (16,021 singles and 2,447 sealed) with December 30–31 snapshots. 18,430 had seven-day coverage and 18,295 had thirty-day coverage. Of these priced printings, 15,536 retained a 30-day sales count. 8,194 fell below at least one former threshold (five units in 30 days or one in seven). That measures exposure to stale filtering. Many would also fail other signal tests.

## Transition

Hot Buys and Hot Sells ignore sales counts and demand for live scoring, including shadow scoring. A qualified price move can still be illiquid. The historical evaluator accepts explicit volume inputs for reproducible research. Never infer sales from observations, listings, rank or chart density.

Keep published results until the next normal full TCGCSV walk. Only a run started and completed under the new policy records priceOnlySignals as true throughout. Missing, mixed or unreadable metadata keeps the warning on both boards and in admin. Verify the published marker and both boards after cache expiry. Staging has no cron and retains its warning until a deliberate full refresh. An old failed backfill should never make fresh daily prices look unhealthy.

## Restoring volume

Evaluate licensed completed-sale feeds with permission to retain and display results. Compare coverage, latency, sustainable quota, cost and correction handling across singles and sealed. Require exact product, language, finish and condition, separate units from transactions, and document shipping treatment, source, window, bucket size and last complete bucket. Expire incomplete or stale windows to unavailable. Reserve zero for confirmed complete windows with no sales.

Start with read-only coverage and freshness monitoring. Compare candidate filters in shadow against the price-only baseline, stratified by game, liquidity and product type. Review false exclusions and missing coverage before explicitly approving any live scoring change.
