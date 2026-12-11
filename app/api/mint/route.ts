import { NextResponse } from "next/server";
import { apiKey, mintPools, samplePools, scorePool } from "../../../lib/agent";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const mint = new URL(req.url).searchParams.get("mint")?.trim() || "";
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
    return NextResponse.json({ error: "Enter a valid Solana mint address (base58, 32–44 chars)." }, { status: 400 });
  }
  if (!apiKey()) {
    const demo = samplePools().slice(0, 2).map(p => scorePool({ ...p, baseMint: mint }));
    return NextResponse.json({ mode: "sample", mint, pools: demo, note: "Sample mode — set COINGECKO_API_KEY for live mint lookup." });
  }
  try {
    const pools = (await mintPools(mint)).map(p => scorePool(p)).sort((a, b) => b.score - a.score);
    return NextResponse.json({ mode: "live", mint, pools });
  } catch (e: any) {
    return NextResponse.json({ error: `CoinGecko lookup failed (${e?.message || "upstream"}).` }, { status: 502 });
  }
}
