# 🔭 Pool Scout — New-Pool Scout Agent

An autonomous agent that screens brand-new **Solana** pools with **CoinGecko**
onchain data, scores each pool's risk with a transparent, auditable rule set,
and writes a grounded daily brief: a watchlist with reasons, a caution list,
the riskiest skips with flags, and a run log of every screening pass.

Built for the **Long Tail hackathon — AI Agents track** (CoinGecko × Superteam).
Distinct project from Half-Life (Analytics track): Half-Life measures pool
survival over time; Pool Scout acts on today's new launches.

![Desktop home](screenshots/desktop-home.png)
![Watchlist](screenshots/desktop-watchlist.png)
![Mobile](screenshots/mobile-home.png)

## What the agent does

1. **Screens** pools created in the last 6h / 24h / 72h / 168h via the
   CoinGecko Analyst **megafilter** (`networks=solana`, age window, newest first).
2. **Scores** every pool 0–100: reserve depth (≤30), 24h volume (≤25),
   healthy turnover (10), transaction count (≤15), survival age (≤10),
   GT score (10). Flags: reserve <$1k, near-zero volume, volume/reserve
   >20x (wash-trading pattern), <20 txns, <1h old, GT score <30,
   price −80% in 24h.
3. **Decides**: Watch (≥55, ≤1 flag), Caution (30–54), Skip (<30) — each
   verdict lists the exact reasons and flags behind it.
4. **Reports**: a daily brief generated only from the computed numbers
   (no invented commentary), downloadable as Markdown, plus venue breakdown
   and an agent run log. Schedule `/api/scout` on a cron for a hands-off
   daily brief to Telegram/Discord/email.
5. **Checks any mint** on demand with the same rules (`/api/mint`).

## Run it

```bash
npm install
cp .env.example .env.local   # add your CoinGecko Analyst key (optional)
npm run dev                  # http://localhost:3000
```

No key? The agent runs in **sample mode** with deterministic demo data and
labels itself as such — every screen, score, and brief still works.
With `COINGECKO_API_KEY` set server-side it switches to live megafilter data.
The key never reaches the browser and is never committed.

Deploy (Cloudflare Workers, same setup as the live demo):

```bash
npx opennextjs-cloudflare build
npx wrangler deploy
# then set COINGECKO_API_KEY as a runtime secret in the Worker settings
```

## How CoinGecko API is used

CoinGecko data is the product's core, not decoration:

- `GET /onchain/pools/megafilter` (Analyst) — the screening universe:
  Solana pools by creation-age window, with reserve, volume, transactions,
  price change, and GT score per pool.
- `GET /onchain/networks/solana/tokens/{mint}/pools` — mint checker.
- Server-side only (`x-cg-pro-api-key` header), cached responses, key from
  env/Worker secret. Attribution: "Data by CoinGecko" in the UI and briefs.

## How Solana is used

Everything screened is Solana onchain data: pools, mints, DEX venues
(PumpSwap, Raydium, Meteora, Orca…), reserves and trades on Solana, with
Solscan links per mint. The agent's job — triaging the Solana launch
firehose — only exists because of Solana's launch volume.

## Honesty notes

- Scores are a screening aid, **not a buy signal**; thresholds are stated
  in the UI and in `lib/agent.ts`.
- Sample mode is always labeled; live mode shows pool counts and window.
- The brief is template-generated from computed stats — the agent never
  invents a number it didn't fetch.
