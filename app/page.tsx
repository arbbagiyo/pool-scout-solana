"use client";
import { useCallback, useEffect, useState } from "react";
import type { ScoutPayload, Scored } from "../lib/agent";

const fmt = (n: number) => n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}k` : `$${n.toFixed(0)}`;
const short = (s: string | null) => s ? `${s.slice(0, 4)}…${s.slice(-4)}` : "—";

function PoolCard({ p }: { p: Scored }) {
  const color = p.verdict === "watch" ? "#12b76a" : p.verdict === "caution" ? "#f79009" : "#98a2b3";
  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h3>{p.name}</h3>
        <span className="badge" style={{ background: color, color: "#fff" }}>{p.verdict.toUpperCase()} · {p.score}/100</span>
      </div>
      <p className="muted">{p.dex} · age {p.ageHours.toFixed(1)}h · reserve {fmt(p.reserveUsd)} · vol24h {fmt(p.volume24hUsd)} · {p.txns24h} txns{p.gtScore != null ? ` · GT ${p.gtScore.toFixed(0)}` : ""}</p>
      <div className="bar"><i style={{ width: `${p.score}%`, background: color }} /></div>
      {p.reasons.length > 0 && <p className="muted" style={{ marginTop: 10 }}>✅ {p.reasons.join(" · ")}</p>}
      {p.flags.length > 0 && <p className="muted">🚩 {p.flags.join(" · ")}</p>}
      <p className="mono">pool {short(p.address)} · mint {short(p.baseMint)}{" "}
        {p.baseMint && <a href={`https://solscan.io/token/${p.baseMint}`} target="_blank" rel="noreferrer">Solscan</a>}</p>
    </div>
  );
}

export default function Home() {
  const [data, setData] = useState<ScoutPayload | null>(null);
  const [hours, setHours] = useState(24);
  const [mint, setMint] = useState("");
  const [mintResult, setMintResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const run = useCallback(async (h: number) => {
    setBusy(true);
    const r = await fetch(`/api/scout?hours=${h}`);
    setData(await r.json());
    setBusy(false);
  }, []);
  useEffect(() => { run(24); }, [run]);

  async function checkMint() {
    const r = await fetch(`/api/mint?mint=${encodeURIComponent(mint.trim())}`);
    setMintResult(await r.json());
  }
  function downloadBrief() {
    if (!data) return;
    const lines = [`# Pool Scout daily brief — ${data.generatedAt}`, "", ...data.brief, "",
      "## Watchlist", ...data.watchlist.map(p => `- ${p.name} (${p.dex}) score ${p.score}/100 reserve ${fmt(p.reserveUsd)} vol ${fmt(p.volume24hUsd)} — ${p.reasons.join("; ")}`),
      "", "Data by CoinGecko. Screening aid, not financial advice."];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/markdown" }));
    a.download = "pool-scout-brief.md"; a.click();
  }

  return (
    <main className="wrap">
      <section className="hero">
        <div className="eyebrow">Long Tail · AI Agents track</div>
        <h1>🔭 Pool Scout</h1>
        <p>An autonomous agent that screens brand-new Solana pools with CoinGecko onchain data, scores the risk with a transparent rule set, and writes a grounded daily brief — every number traceable, no invented commentary.</p>
        {data && <p style={{ marginTop: 14 }}><span className={`badge ${data.mode}`}>{data.mode === "live" ? "● LIVE CoinGecko data" : "● SAMPLE mode"}</span>{" "}
          <span className="muted" style={{ color: "#e6e2ff" }}>{data.note}</span></p>}
      </section>

      <div className="row" style={{ margin: "20px 0" }}>
        {[6, 24, 72, 168].map(h => (
          <button key={h} className={hours === h ? "" : "secondary"} onClick={() => { setHours(h); run(h); }}>
            Last {h}h
          </button>
        ))}
        <button className="secondary" onClick={() => run(hours)} disabled={busy}>{busy ? "Scouting…" : "↻ Run scout now"}</button>
        <button className="secondary" onClick={downloadBrief}>⬇ Download brief (.md)</button>
      </div>

      {!data && <p className="muted">Agent is screening new pools…</p>}
      {data && <>
        <div className="grid">
          <div className="card"><div className="big">{data.screened}</div><p className="muted">pools screened (last {data.windowHours}h)</p></div>
          <div className="card"><div className="big" style={{ color: "#12b76a" }}>{data.watchlist.length}</div><p className="muted">watchlist (score ≥55)</p></div>
          <div className="card"><div className="big" style={{ color: "#f79009" }}>{data.caution.length}</div><p className="muted">caution (30–54)</p></div>
          <div className="card"><div className="big" style={{ color: "#98a2b3" }}>{data.skipped.length}</div><p className="muted">skipped (&lt;30, top 10 shown)</p></div>
        </div>

        <div className="card">
          <h2>📋 Daily brief</h2>
          {data.brief.map((l, i) => <p key={i} className="muted" style={{ fontSize: 15 }}>{l}</p>)}
          <p className="muted">Venues: {data.venues.map(v => `${v.dex} ${v.pools} pools/${v.watch} watch`).join(" · ")}</p>
        </div>

        <h2 style={{ marginTop: 28 }}>👀 Watchlist</h2>
        <div className="grid">{data.watchlist.map(p => <PoolCard key={p.address} p={p} />)}</div>
        {data.watchlist.length === 0 && <p className="muted">Nothing passed the bar this run — that itself is the signal.</p>}

        <h2 style={{ marginTop: 28 }}>⚠️ Caution</h2>
        <div className="grid">{data.caution.slice(0, 6).map(p => <PoolCard key={p.address} p={p} />)}</div>

        <h2 style={{ marginTop: 28 }}>🗑️ Skipped (riskiest)</h2>
        <div className="card"><table>
          <thead><tr><th>Pool</th><th>Venue</th><th>Age</th><th>Reserve</th><th>Vol 24h</th><th>Score</th><th>Flags</th></tr></thead>
          <tbody>{data.skipped.map(p => (
            <tr key={p.address}><td>{p.name}</td><td>{p.dex}</td><td>{p.ageHours.toFixed(1)}h</td>
              <td>{fmt(p.reserveUsd)}</td><td>{fmt(p.volume24hUsd)}</td><td>{p.score}</td>
              <td className="muted">{p.flags.join("; ")}</td></tr>
          ))}</tbody>
        </table></div>

        <div className="card" style={{ marginTop: 20 }}>
          <h2>🔎 Check a mint</h2>
          <p className="muted">Paste any Solana mint — the agent scores its pools with the same rules.</p>
          <div className="row">
            <input value={mint} onChange={e => setMint(e.target.value)} placeholder="Solana mint address…" />
            <button onClick={checkMint}>Score it</button>
          </div>
          {mintResult?.error && <p className="muted" style={{ color: "#d92d20" }}>{mintResult.error}</p>}
          {mintResult?.pools && <div className="grid" style={{ marginTop: 14 }}>
            {mintResult.pools.map((p: Scored) => <PoolCard key={p.address} p={p} />)}
          </div>}
          {mintResult?.note && <p className="muted">{mintResult.note}</p>}
        </div>

        <div className="card" style={{ marginTop: 20 }}>
          <h2>🤖 Agent run log</h2>
          <table>
            <thead><tr><th>Run at (UTC)</th><th>Trigger</th><th>Mode</th><th>Screened</th><th>Watch</th><th>Caution</th><th>Skip</th></tr></thead>
            <tbody>{data.runs.map((r, i) => (
              <tr key={i}><td className="mono">{r.at}</td><td>{r.trigger}</td><td>{r.mode}</td>
                <td>{r.screened}</td><td>{r.watch}</td><td>{r.caution}</td><td>{r.skip}</td></tr>
            ))}</tbody>
          </table>
          <p className="muted">Each run is one autonomous screening pass over the CoinGecko megafilter. Schedule it (cron/Worker) for a hands-off daily brief.</p>
        </div>

        <div className="card" style={{ marginTop: 20 }}>
          <h2>🧮 How scoring works</h2>
          <p className="muted">Reserve depth (≤30) + 24h volume (≤25) + healthy turnover (10) + txn count (≤15) + survival age (≤10) + GT score (10).
          Flags: reserve &lt;$1k, near-zero volume, volume/reserve &gt;20x (wash pattern), &lt;20 txns, &lt;1h old, GT &lt;30, price −80%/24h.
          Watch ≥55 with ≤1 flag · Caution 30–54 · Skip &lt;30. Rules are in <span className="mono">lib/agent.ts</span> — auditable, no black box.</p>
        </div>
      </>}
      <footer>Data by <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">CoinGecko</a> · Solana onchain pools via the Analyst megafilter.
        Pool Scout is a screening aid, not financial advice. Built for the Long Tail hackathon (AI Agents track).</footer>
    </main>
  );
}
