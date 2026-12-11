import { getCloudflareContext } from "@opennextjs/cloudflare";

export type Pool = {
  address: string; name: string; dex: string; createdAt: string | null;
  reserveUsd: number; volume24hUsd: number; txns24h: number;
  priceChange24h: number | null; gtScore: number | null; baseMint: string | null;
};
export type Verdict = "watch" | "caution" | "skip";
export type Scored = Pool & { ageHours: number; score: number; verdict: Verdict; reasons: string[]; flags: string[] };
export type RunLog = { at: string; trigger: string; screened: number; watch: number; caution: number; skip: number; mode: string };
export type ScoutPayload = {
  mode: "live" | "sample"; generatedAt: string; windowHours: number;
  screened: number; brief: string[]; watchlist: Scored[]; caution: Scored[]; skipped: Scored[];
  venues: { dex: string; pools: number; watch: number }[];
  runs: RunLog[]; note: string;
};

const PRO = "https://pro-api.coingecko.com/api/v3";
const GT = "https://api.geckoterminal.com/api/v2";

export function apiKey(): string | null {
  try { const v = (getCloudflareContext().env as any)?.COINGECKO_API_KEY; if (v) return String(v); } catch {}
  return process.env.COINGECKO_API_KEY || null;
}

function mapPool(d: any): Pool {
  const a = d.attributes || {}; const rel = d.relationships || {};
  const strip = (id: string | null) => (id ? id.replace(/^solana_/, "") : null);
  const tx = a.transactions?.h24 || {};
  return {
    address: a.address || strip(d.id) || "", name: a.name || "—",
    dex: rel.dex?.data?.id || "unknown", createdAt: a.pool_created_at || null,
    reserveUsd: parseFloat(a.reserve_in_usd || "0") || 0,
    volume24hUsd: parseFloat(a.volume_usd?.h24 || "0") || 0,
    txns24h: (Number(tx.buys) || 0) + (Number(tx.sells) || 0),
    priceChange24h: a.price_change_percentage?.h24 != null ? Number(a.price_change_percentage.h24) : null,
    gtScore: a.gt_score != null ? Number(a.gt_score) : null,
    baseMint: strip(rel.base_token?.data?.id || null),
  };
}

async function getJson(url: string, headers: Record<string, string> = {}, ttl = 300) {
  const r = await fetch(url, { headers: { accept: "application/json", ...headers }, next: { revalidate: ttl } });
  if (!r.ok) throw new Error(`upstream ${r.status}`);
  return r.json();
}

/** New Solana pools from the CoinGecko Analyst megafilter (age window in hours). */
export async function newPools(windowHours: number, pages = 3): Promise<Pool[]> {
  const key = apiKey();
  if (key) {
    const pools: Pool[] = [];
    for (let page = 1; page <= pages; page++) {
      const q = new URLSearchParams({
        networks: "solana", pool_created_hour_min: "0",
        pool_created_hour_max: String(windowHours), sort: "pool_created_at_desc",
        include: "base_token,dex", page: String(page),
      });
      const j = await getJson(`${PRO}/onchain/pools/megafilter?${q}`, { "x-cg-pro-api-key": key });
      const data = j.data || []; pools.push(...data.map(mapPool));
      if (data.length < 20) break;
    }
    return pools;
  }
  const j = await getJson(`${GT}/networks/solana/new_pools?page=1`);
  return (j.data || []).map(mapPool);
}

export async function mintPools(mint: string): Promise<Pool[]> {
  const key = apiKey();
  const url = key
    ? `${PRO}/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/pools`
    : `${GT}/networks/solana/tokens/${encodeURIComponent(mint)}/pools?page=1`;
  const j = await getJson(url, key ? { "x-cg-pro-api-key": key } : {}, 60);
  return (j.data || []).map(mapPool);
}

const fmt = (n: number) => n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}k` : `$${n.toFixed(0)}`;

/** Transparent rule-based scoring. Every point is explained in `reasons`. */
export function scorePool(p: Pool, now = Date.now()): Scored {
  const ageHours = p.createdAt ? Math.max(0, (now - Date.parse(p.createdAt)) / 3.6e6) : 999;
  const reasons: string[] = []; const flags: string[] = [];
  let score = 0;
  if (p.reserveUsd >= 50000) { score += 30; reasons.push(`deep reserve ${fmt(p.reserveUsd)} (+30)`); }
  else if (p.reserveUsd >= 10000) { score += 20; reasons.push(`reserve ${fmt(p.reserveUsd)} (+20)`); }
  else if (p.reserveUsd >= 1000) { score += 8; reasons.push(`thin reserve ${fmt(p.reserveUsd)} (+8)`); }
  else flags.push(`reserve under $1k (${fmt(p.reserveUsd)})`);
  const ratio = p.reserveUsd > 0 ? p.volume24hUsd / p.reserveUsd : 0;
  if (p.volume24hUsd >= 25000) { score += 25; reasons.push(`24h volume ${fmt(p.volume24hUsd)} (+25)`); }
  else if (p.volume24hUsd >= 5000) { score += 15; reasons.push(`24h volume ${fmt(p.volume24hUsd)} (+15)`); }
  else if (p.volume24hUsd >= 500) { score += 6; reasons.push(`24h volume ${fmt(p.volume24hUsd)} (+6)`); }
  else flags.push(`near-zero 24h volume (${fmt(p.volume24hUsd)})`);
  if (ratio > 20) flags.push(`volume/reserve ${ratio.toFixed(0)}x — wash-trading pattern`);
  else if (ratio >= 0.5 && ratio <= 10) { score += 10; reasons.push(`healthy turnover ${ratio.toFixed(1)}x reserve (+10)`); }
  if (p.txns24h >= 500) { score += 15; reasons.push(`${p.txns24h} txns/24h (+15)`); }
  else if (p.txns24h >= 100) { score += 10; reasons.push(`${p.txns24h} txns/24h (+10)`); }
  else if (p.txns24h >= 20) { score += 4; reasons.push(`${p.txns24h} txns/24h (+4)`); }
  else flags.push(`only ${p.txns24h} txns/24h`);
  if (ageHours >= 6) { score += 10; reasons.push(`survived ${ageHours.toFixed(0)}h (+10)`); }
  else if (ageHours >= 1) { score += 5; reasons.push(`age ${ageHours.toFixed(1)}h (+5)`); }
  else flags.push(`under 1h old (${ageHours.toFixed(2)}h)`);
  if (p.gtScore != null) {
    if (p.gtScore >= 70) { score += 10; reasons.push(`GT score ${p.gtScore.toFixed(0)} (+10)`); }
    else if (p.gtScore < 30) flags.push(`GT score ${p.gtScore.toFixed(0)}`);
  }
  if (p.priceChange24h != null && p.priceChange24h < -80) flags.push(`price ${p.priceChange24h.toFixed(0)}% in 24h`);
  score = Math.max(0, Math.min(100, score));
  const verdict: Verdict = score >= 55 && flags.length <= 1 ? "watch" : score >= 30 ? "caution" : "skip";
  return { ...p, ageHours, score, verdict, reasons, flags };
}

export function brief(scored: Scored[], windowHours: number): string[] {
  const watch = scored.filter(s => s.verdict === "watch");
  const skip = scored.filter(s => s.verdict === "skip");
  const thin = scored.filter(s => s.reserveUsd < 1000).length;
  const lines = [
    `Screened ${scored.length} Solana pools created in the last ${windowHours}h. ${watch.length} passed to the watchlist, ${skip.length} were skipped.`,
    `${thin} of ${scored.length} (${scored.length ? Math.round(100 * thin / scored.length) : 0}%) hold under $1k reserve — the long tail is mostly empty.`,
  ];
  if (watch[0]) lines.push(`Top watch: ${watch[0].name} on ${watch[0].dex} — score ${watch[0].score}/100, reserve ${fmt(watch[0].reserveUsd)}, 24h volume ${fmt(watch[0].volume24hUsd)}, ${watch[0].txns24h} txns.`);
  const venues = [...new Set(scored.map(s => s.dex))];
  lines.push(`Venues seen: ${venues.slice(0, 6).join(", ")}${venues.length > 6 ? ` +${venues.length - 6} more` : ""}.`);
  lines.push("Scores are a transparent rule set over CoinGecko onchain data — a screening aid, not a buy signal.");
  return lines;
}

// Deterministic sample data so judges can run the agent with no API key.
export function samplePools(now = Date.now()): Pool[] {
  const names = ["MOONCAT/SOL","ROCKET/SOL","PEPE2/SOL","GEM/SOL","DOGE3/SOL","ALPHA/SOL","BETA/SOL","ORBIT/SOL","PULSE/SOL","ECHO/SOL","NOVA/SOL","DRIFT/SOL","QUARK/SOL","VAPOR/SOL","SOLAR/SOL","LUNAR/SOL","COMET/SOL","ASTRO/SOL","NEBULA/SOL","ZENITH/SOL"];
  const dexes = ["pumpswap","raydium","meteora","orca"];
  return names.map((name, i) => {
    const reserve = [82000,45000,12000,300,900,150000,6000,25000,80,18000,95000,450,32000,1200,67000,2100,540,88000,15000,260][i];
    const volume = [64000,90000,4000,20,300,120000,9000,31000,5,22000,45000,60,28000,700,150000,1800,90,52000,600,40][i];
    return {
      address: `SamplePool${i}xxxxxxxxxxxxxxxxxxxxxxxxxxxx`.slice(0, 44), name,
      dex: dexes[i % 4], createdAt: new Date(now - (i * 1.7 + 0.4) * 3.6e6).toISOString(),
      reserveUsd: reserve, volume24hUsd: volume, txns24h: [820,1400,210,3,18,2100,340,610,1,480,390,7,520,44,1750,96,12,730,25,2][i],
      priceChange24h: [42,180,-35,-92,12,25,64,18,-99,33,9,-88,51,-12,210,7,-76,29,-64,-95][i],
      gtScore: [78,66,44,8,21,84,52,61,3,57,71,11,63,29,74,38,15,69,19,5][i],
      baseMint: `SampleMint${i}xxxxxxxxxxxxxxxxxxxxxxxxxxxx`.slice(0, 44),
    };
  });
}
