import { deriveHistoryMetrics } from "../domain/history-metrics.ts";
import type { PriceHistory } from "../domain/types.ts";
import { supplementalSingle } from "../domain/supplemental-singles.ts";
import { SALES_SUMMARIES_ENABLED, summarizeSales } from "../domain/sales-summary.ts";

// Shared annual/quarterly TCGplayer history loading for the public /api/history route and
// the ingestion history backfill. Lives in core/ so worker/ and app/ both depend downward
// on it (it was the last backend→app import edge after the 2026-08 layering pass).

export type HistoryBucket = { marketPrice: string; bucketStartDate: string };
export function mergeHistoryBuckets(annual: HistoryBucket[] = [], quarterly: HistoryBucket[] = []) {
  const merged = new Map<string, number>();
  for (const bucket of [...annual, ...quarterly]) {
    const price = Number(bucket.marketPrice);
    if (Number.isFinite(price) && price > 0) merged.set(bucket.bucketStartDate, price);
  }
  return [...merged].map(([date, price]) => ({ date, price })).sort((a, b) => a.date.localeCompare(b.date));
}

type Bucket = HistoryBucket & { quantitySold?: string; transactionCount?: string; lowSalePrice?: string; highSalePrice?: string; lowSalePriceWithShipping?: string; highSalePriceWithShipping?: string };
type Series = { variant: string; language: string; condition: string; totalQuantitySold?: string; totalTransactionCount?: string; buckets: Bucket[] };
type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

const headers = { Accept: "application/json", "User-Agent": "Mozilla/5.0 (compatible; RawSignal/3.0)" };
const cache = new Map<string, { expires: number; rows: Series[] }>();

export class HistoryFailure extends Error {
  status: number;
  retryAt: number;
  productId: number;
  constructor(productId: number, reason: string, status = 0, retryAfter: string | null = null) {
    super(reason);
    this.productId = productId;
    this.status = status;
    const delay = retryAfter?.trim();
    const at = delay && /^\d+$/.test(delay) ? Date.now() + Number(delay) * 1000 : Date.parse(delay ?? "");
    this.retryAt = Number.isFinite(at) && at < 8.64e15 ? at : 0;
  }
}

async function readSeries(url: string, range: string, fetcher: FetchLike, init: RequestInit) {
  const id = Number(url.split("/").at(-2));
  const signal = AbortSignal.timeout(10_000);
  let response: Response;
  try { response = await fetcher(url, {...init, signal}); }
  catch { throw new HistoryFailure(id, signal.aborted ? "timeout" : "network"); }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new HistoryFailure(id, `History ${range} HTTP ${response.status}`, response.status, response.headers.get("Retry-After"));
  }
  return response;
}

async function history(productId: number, range: "quarter" | "annual", fetcher: FetchLike) {
  const key = `${productId}:${range}`, now = Date.now(), hit = cache.get(key);
  if (fetcher === fetch && hit && hit.expires > now) return hit.rows;
  const url = `https://infinite-api.tcgplayer.com/price/history/${productId}/detailed?range=${range}`;
  const response = await readSeries(url, range, fetcher, { headers });
  const payload = await response.json().catch(async error => {
      if (!response.headers.get("Content-Encoding")?.includes("gzip") || error instanceof SyntaxError)
        throw new HistoryFailure(productId, "invalid response");
      // Some runtimes (workerd behind the Vite dev proxy) receive an already-decompressed
      // body behind a lingering Content-Encoding header and fail automatic gunzip. Refetch
      // with manual response encoding and decode whichever form the bytes are actually in.
      const retry = await readSeries(url, range, fetcher, { headers, ...({ encodeResponseBody: "manual" } as RequestInit) });
      const raw = new Uint8Array(await retry.arrayBuffer());
      const text = raw[0] === 0x1f && raw[1] === 0x8b
        ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip"))).text()
        : new TextDecoder().decode(raw);
      return JSON.parse(text);
    });
  const rows = (payload as { result?: Series[] } | null)?.result;
  if (!Array.isArray(rows) || rows.some(row => !row || !Array.isArray(row.buckets) || typeof row.variant !== "string"))
    throw new HistoryFailure(productId, "invalid series");
  if (fetcher === fetch) {
    cache.set(key, { expires: now + 15 * 60_000, rows });
    if (cache.size > 500) cache.delete(cache.keys().next().value!);
  }
  return rows;
}

export async function probeHistory(productId: number) {
  await history(productId, "quarter", (url, init) => fetch(url, init));
}

export async function fetchTcgplayerHistory(productId: number, printing: string, sealed: boolean, fetcher: FetchLike = fetch): Promise<PriceHistory> {
  if (supplementalSingle(productId)) return { points: [], coverage: "none", ...deriveHistoryMetrics([]) };
  const quarterly = await history(productId, "quarter", fetcher);
  const annual = await history(productId, "annual", fetcher).catch(error => {
    if (error instanceof HistoryFailure && [401,403,429].includes(error.status)) throw error;
    return [] as Series[];
  });
  const english = quarterly.filter(row => row.language === "English");
  const candidates = sealed ? english : english.filter(row => row.condition === "Near Mint");
  const exact = candidates.find(row => row.variant.toLowerCase() === printing.toLowerCase());
  const selected = exact ?? (sealed ? candidates.find(row => /sealed|unopened/i.test(row.condition)) : undefined) ?? candidates[0];
  if (!selected) return { points: [], coverage: "none", ...deriveHistoryMetrics([]) };
  const annualMatch = annual.find(row => row.language === "English" && row.variant === selected.variant && row.condition === selected.condition);
  const points = mergeHistoryBuckets(annualMatch?.buckets, selected.buckets);
  const salePrice = (value?: string) => { const price = Number(value); return Number.isFinite(price) && price > 0 ? price : null; };
  const total = (value?: string) => { const count = Number(value); return Number.isFinite(count) ? count : null; };
  const salesBuckets = selected.buckets
    .map(bucket => ({ date: bucket.bucketStartDate, quantity: Math.max(0, Number(bucket.quantitySold) || 0), low: salePrice(bucket.lowSalePrice), high: salePrice(bucket.highSalePrice), lowWithShipping: salePrice(bucket.lowSalePriceWithShipping), highWithShipping: salePrice(bucket.highSalePriceWithShipping) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  // Do not turn an omitted/invalid source quantity into a measured zero.
  const validSales = selected.buckets.length > 0 && selected.buckets.every(bucket =>
    bucket.quantitySold != null && String(bucket.quantitySold).trim() !== "" &&
    Number.isInteger(Number(bucket.quantitySold)) && Number(bucket.quantitySold) >= 0);
  const sales = validSales ? { windowDays: 90, totalQuantity: total(selected.totalQuantitySold), totalTransactions: total(selected.totalTransactionCount), buckets: salesBuckets } : undefined;
  // Sealed products have one series (TCGplayer reports it as "Normal"/"Unopened"); every store
  // keys it Sealed/Unopened (todo R3), and a sealed-looking series is exact coverage for a sealed
  // request — the printing a caller names is meaningless for a box.
  const sealedSeries = sealed && /sealed|unopened/i.test(selected.condition);
  return {
    points,
    variant: sealed ? "Sealed" : selected.variant,
    condition: sealed ? "Unopened" : selected.condition,
    sales,
    salesSummary: SALES_SUMMARIES_ENABLED && sales ? summarizeSales(sales, new Date().toISOString()) ?? undefined : undefined,
    coverage: exact || sealedSeries ? "exact" : "fallback",
    ...deriveHistoryMetrics(points),
  };
}
