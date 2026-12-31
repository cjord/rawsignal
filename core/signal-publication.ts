// Older or partially upgraded catalog runs cannot attest to the new rules.
export function publishedPriceOnly(statsJson:string|null):boolean {
  try { return JSON.parse(statsJson ?? "null")?.priceOnlySignals === true; }
  catch { return false; }
}
export const previousSignalNotice = "Earlier results may reflect outdated sales counts until the next full market refresh.";
