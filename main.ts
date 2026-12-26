// Hourly Solana Trading Bot Sprint — deterministic TypeScript bot.
// Cross-sectional momentum (6h/18h/42h) above the 18h mean, breadth-gated
// gross exposure (cash in a collapsing tape beats buy-and-hold), confirmed
// washout dip-buy lane, inverse-vol sizing, per-asset + gross caps (no
// leverage), hysteresis vs fee churn. No network, no randomness: two runs
// on the same bars produce byte-identical action logs.
import * as fs from "fs";
import * as path from "path";
declare const process: any;
const TOKENS = ["FARTCOIN","JITOSOL","POPCAT","RAY","SOL","WETH","WIF"];
const P = { momMin: 0.008, breadthFull: 0.6, breadthFloor: 0.35,
  washoutDrop: -0.055, rsiMax: 33, perAssetCap: 0.35, grossCap: 0.8,
  volTarget: 0.011, hysteresis: 0.03 };
type Series = Record<string, number[]>;
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
function rsi(c: number[], n = 14): number {
  if (c.length <= n) return 50;
  let g = 0, l = 0;
  for (let i = c.length - n; i < c.length; i++) {
    const d = c[i] - c[i - 1]; g += Math.max(d, 0); l += Math.max(-d, 0);
  }
  return l === 0 ? 100 : 100 - 100 / (1 + g / l);
}
function momentum(c: number[]): number {
  const px = c[c.length - 1]; let s = 0;
  const looks: [number, number][] = [[6, 0.5], [18, 0.35], [42, 0.15]];
  for (const [look, w] of looks)
    if (c.length > look) s += w * (px / c[c.length - 1 - look] - 1);
  return s;
}
function vol(c: number[], n = 12): number {
  const rets: number[] = [];
  for (let i = Math.max(1, c.length - n); i < c.length; i++)
    rets.push(c[i] / c[i - 1] - 1);
  return Math.sqrt(mean(rets.map(r => r * r))) || 0.01;
}
export function decide(series: Series, prev: Record<string, number> = {}):
  Record<string, number> {
  const elig = Object.keys(series).filter(s => series[s].length >= 20);
  const out: Record<string, number> = {};
  for (const s of Object.keys(series)) out[s] = 0;
  if (!elig.length) return out;
  const above = elig.filter(s =>
    series[s][series[s].length - 1] > mean(series[s].slice(-18))).length;
  const breadth = above / elig.length;
  const gross = breadth >= P.breadthFull ? P.grossCap
    : breadth <= P.breadthFloor ? 0.25
    : 0.25 + (P.grossCap - 0.25) *
      (breadth - P.breadthFloor) / (P.breadthFull - P.breadthFloor);
  const scored = elig.map(s => {
    const c = series[s], px = c[c.length - 1];
    const mom = momentum(c);
    const washout = c.length > 8 && px / c[c.length - 9] - 1 < P.washoutDrop
      && rsi(c) < P.rsiMax && px > c[c.length - 2];
    const ok = (mom > P.momMin && px > mean(c.slice(-18))) || washout;
    return { s, score: ok ? Math.max(mom, 0.01) / vol(c) : 0, v: vol(c) };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 4);
  const tot = scored.reduce((s, x) => s + x.score, 0);
  if (!tot) return out;
  for (const x of scored) {
    let w = Math.min(P.perAssetCap, gross * x.score / tot,
                     P.volTarget / x.v * 0.25);
    if (Math.abs(w - (prev[x.s] || 0)) < P.hysteresis) w = prev[x.s] || 0;
    out[x.s] = Math.round(w * 1e6) / 1e6;
  }
  return out;
}
if (typeof process !== "undefined" && process.argv &&
    /main\.(ts|js)$/.test(process.argv[1] || "")) {
  let rows: any[] = [];
  try {
    for (const d of ["/input", "input"]) {
      if (fs.existsSync(d)) for (const f of fs.readdirSync(d).sort())
        if (f.endsWith(".json")) {
          const data = JSON.parse(fs.readFileSync(path.join(d, f), "utf8"));
          rows = Array.isArray(data) ? data : (data.bars || data.data || []);
          if (rows.length) break;
        }
      if (rows.length) break;
    }
  } catch (e) { /* fall through to empty */ }
  const series: Series = {};
  for (const r of rows) {
    const sym = String(r.symbol || r.mint || r.asset || "SOL");
    const close = Number(r.close ?? r.c ?? r.price);
    if (close > 0) (series[sym] = series[sym] || []).push(close);
  }
  for (const t of TOKENS) if (!series[t]) series[t] = series[t] || [];
  const weights = decide(series);
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || "out";
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "decisions.json"),
                   JSON.stringify({ weights }, null, 2) + "\n");
  console.log(JSON.stringify({ weights }));
}
