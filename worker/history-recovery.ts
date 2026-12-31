import { HistoryFailure, probeHistory } from "../core/clients/tcgplayer-history.ts";
import type { D1DatabaseLike } from "../db/repository.ts";

const key = "history-recovery";
const minutes = [5, 15, 60, 360];
type Recovery = { failures: number; nextAt: number; productId: number | null };

// The scheduled tick lease serializes this state. It survives a new daily run ID
// without replacing the actual batch cursor or the last published history marker.
export async function scheduledHistory<T>(db: D1DatabaseLike, now: () => Date, run: () => Promise<T>, probe = probeHistory) {
  const row = await db.prepare("select cursor from refresh_state where key=?").bind(key).first<{cursor:string}>();
  const previous: Recovery | null = row?.cursor ? JSON.parse(row.cursor) : null;
  if (previous && previous.nextAt > now().getTime()) return null;
  let result: T;
  try {
    if (previous?.productId) await probe(previous.productId);
    result = await run();
  } catch (error) {
    const failure = error instanceof HistoryFailure ? error : null;
    const failures = (previous?.failures ?? 0) + 1;
    const failedAt = now().getTime();
    const nextAt = Math.max(failedAt + minutes[Math.min(failures - 1, minutes.length - 1)] * 60_000, failure?.retryAt ?? 0);
    const state = { failures, failedAt, nextAt, productId: failure && ![404,410].includes(failure.status) ? failure.productId : null,
      status: failure?.status ?? null, reason: failure?.message ?? "batch", retryAt: failure?.retryAt || null };
    await db.prepare("insert into refresh_state (key,cursor) values (?,?) on conflict(key) do update set cursor=excluded.cursor")
      .bind(key, JSON.stringify(state)).run();
    throw new Error(`History attempt ${failures}: ${state.reason}. Next check ${new Date(nextAt).toISOString()}`);
  }
  if (previous) await db.prepare("delete from refresh_state where key=?").bind(key).run();
  return result;
}
