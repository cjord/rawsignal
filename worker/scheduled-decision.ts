import { ingestionRunId, runIdDate } from "../db/run-id.ts";

export type ScheduledAction = "live" | "details" | "graded" | "metrics" | "heatmap" | "idle";

export type ScheduledInput = {
  probeUpdatedAt: string | null;
  livePublishedUpdatedAt: string | null;
  livePublishedRunId: string | null;
  liveTodayRunId: string;
  deploySnapshotUpdatedAt: string;
  detailsPublishedUpdatedAt: string | null;
  detailsPublishedRunId: string | null;
  gradedKeyConfigured: boolean;
  gradedPublishedRunId: string | null;
  gradedTodayRunId: string;
  metricsPublishedRunId: string | null;
  heatmapStorageReady: boolean;
  heatmapSnapshotRunId: string | null;
};

// What the tick should run, with the values that job needs. The plan carries them so
// the dispatcher never re-derives policy (or asserts non-null) on its own.
export type ScheduledPlan =
  | { action: "idle" }
  | { action: "live"; sourceUpdatedAt: string }
  | { action: "details"; sourceUpdatedAt: string }
  | { action: "graded" }
  | { action: "metrics"; asOfDate: string }
  | { action: "heatmap" };

// The data day the published live run represents: live runs are keyed by the TCGCSV
// publish date (`live-daily:<date>`) and finish after midnight UTC, so everything that
// follows a live run is keyed to THAT date, never to the wall-clock day of the tick.
// (Until 2026-09-03 the rollup and the daily history refresh were gated on
// `live-daily:<today>`, which was never the published id by the time the run finished —
// neither job ran in production after the 2026-08-28 backfill.)
export const liveRunDate = (livePublishedRunId: string | null) => livePublishedRunId ? runIdDate(livePublishedRunId) : null;
export const metricsRunIdFor = (liveDate: string) => ingestionRunId("metrics-rollup", liveDate);
// Details runs are keyed by the deploy snapshot's date (`product-details:<date>`, the runner's
// own rule), so the gate asks whether THAT run is complete — never whether a run dated the
// wall-clock day is. (Until 2026-09-04 it compared against today's date: after a same-day
// redeploy the completed run was re-dispatched every tick, "finishing" its empty tail again
// and again, and graded, metrics, and history never ran — todo R2.)
export const detailsRunIdFor = (deploySnapshotUpdatedAt: string) => ingestionRunId("product-details", deploySnapshotUpdatedAt);

// Guard-cron policy (docs/todo.md G1): every tick advances at most one checkpointed batch,
// and only when work is genuinely due.
// - Live daily (replaces the bundled-feed daily action, 2026-08-28): the TCGCSV
//   last-updated probe timestamp is the snapshot identity — each upstream publish is
//   ingested exactly once (probe ≠ published source timestamp), and at most one live run
//   completes per day (a same-day re-publish waits for the midnight re-key). The tick skips
//   the probe entirely once today's run is complete; probeUpdatedAt is null on probe failure,
//   which simply retries next tick.
// - Details: bundled enrichment chunks are keyed to the deploy snapshot — ingested once per
//   deploy, at most once per day (a later deploy the same day finds its run, keyed by that
//   day, already complete); the FK filter inside the runner handles catalog drift.
// - Graded rotation: once per day when the PokemonPriceTracker key is configured; the runner
//   spends its own credit budget and stops on the API's rate headers.
// - Metrics rollup: once per published live run, keyed to that run's date — no fresh
//   observations means nothing to roll up.
// - Daily prices come from the live feed. Never start or resume a direct history fetch.
// - eBay listings: the catalog-wide rotation is intentionally not scheduled. Listing grids
//   refresh on demand through a shared D1 quota; an operator may still exercise the batch job
//   in staging, but production credentials alone must not start a five-day stale-data sweep.
export function decideScheduledAction(input: ScheduledInput): ScheduledAction {
  const liveTodayCompleted = input.livePublishedRunId === input.liveTodayRunId;
  if (!liveTodayCompleted && input.probeUpdatedAt != null && input.probeUpdatedAt !== input.livePublishedUpdatedAt) return "live";
  const detailsIngested = input.detailsPublishedUpdatedAt === input.deploySnapshotUpdatedAt;
  const detailsSnapshotCompleted = input.detailsPublishedRunId === detailsRunIdFor(input.deploySnapshotUpdatedAt);
  if (!detailsIngested && !detailsSnapshotCompleted) return "details";
  if (input.gradedKeyConfigured && input.gradedPublishedRunId !== input.gradedTodayRunId) return "graded";
  const liveDate = liveRunDate(input.livePublishedRunId);
  const metricsForLiveCompleted = liveDate != null && input.metricsPublishedRunId === metricsRunIdFor(liveDate);
  if (liveDate != null && !metricsForLiveCompleted) return "metrics";
  if (input.heatmapStorageReady && input.livePublishedRunId &&
      input.heatmapSnapshotRunId !== input.livePublishedRunId) return "heatmap";
  return "idle";
}

export function planScheduledAction(input: ScheduledInput): ScheduledPlan {
  const action = decideScheduledAction(input);
  switch (action) {
    case "live":
      // decideScheduledAction only chooses live on a non-null probe; surface a policy
      // regression loudly rather than pass an undefined snapshot identity to the job.
      if (input.probeUpdatedAt == null) throw new Error("Scheduled live action without a probe timestamp");
      return { action, sourceUpdatedAt: input.probeUpdatedAt };
    case "details":
      return { action, sourceUpdatedAt: input.deploySnapshotUpdatedAt };
    case "metrics": {
      const liveDate = liveRunDate(input.livePublishedRunId);
      if (liveDate == null) throw new Error("Scheduled metrics action without a published live run");
      return { action, asOfDate: liveDate };
    }
    default:
      return { action };
  }
}
