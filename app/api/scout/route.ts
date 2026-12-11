import { NextResponse } from "next/server";
import { apiKey, brief, newPools, samplePools, scorePool, type RunLog, type ScoutPayload } from "../../../lib/agent";

export const dynamic = "force-dynamic";

// In-memory run log: each scout run appends here (per Worker isolate).
const runs: RunLog[] = [];

export async function GET(req: Request) {
  const url = new URL(req.url);
  const windowHours = Math.min(168, Math.max(1, Number(url.searchParams.get("hours")) || 24));
  const forceSample = url.searchParams.get("sample") === "1";
  let mode: "live" | "sample" = "sample";
  let pools = samplePools();
  if (!forceSample && apiKey()) {
    try { pools = await newPools(windowHours); mode = "live"; } catch { pools = samplePools(); }
  }
  const scored = pools.map(p => scorePool(p)).sort((a, b) => b.score - a.score);
  const watchlist = scored.filter(s => s.verdict === "watch");
  const caution = scored.filter(s => s.verdict === "caution");
  const skipped = scored.filter(s => s.verdict === "skip");
  const venueMap = new Map<string, { dex: string; pools: number; watch: number }>();
  for (const s of scored) {
    const v = venueMap.get(s.dex) || { dex: s.dex, pools: 0, watch: 0 };
    v.pools++; if (s.verdict === "watch") v.watch++;
    venueMap.set(s.dex, v);
  }
  runs.unshift({
    at: new Date().toISOString(), trigger: "api/scout", screened: scored.length,
    watch: watchlist.length, caution: caution.length, skip: skipped.length, mode,
  });
  const payload: ScoutPayload = {
    mode, generatedAt: new Date().toISOString(), windowHours, screened: scored.length,
    brief: brief(scored, windowHours), watchlist, caution, skipped: skipped.slice(0, 10),
    venues: [...venueMap.values()].sort((a, b) => b.pools - a.pools),
    runs: runs.slice(0, 8),
    note: mode === "live"
      ? "Live CoinGecko Analyst megafilter data (Solana, newest pools first, up to 3 pages)."
      : "Sample mode: deterministic demo data. Set COINGECKO_API_KEY server-side for live megafilter data.",
  };
  return NextResponse.json(payload);
}
