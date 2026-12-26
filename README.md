# Hourly Solana Trading Bot Sprint (Dec 26)

Deterministic TypeScript bot for hourly Solana bars (FARTCOIN, JITOSOL,
POPCAT, RAY, SOL, WETH, WIF): cross-sectional 6h/18h/42h momentum above the
18h mean, breadth-gated gross exposure (cash in a collapsing tape),
confirmed washout dip-buy lane, inverse-volatility sizing, per-asset and
gross caps (no leverage), hysteresis against fee churn. No network, no
randomness; identical bars give byte-identical decisions.

## Run it
```sh
MAKEFUN_OUTPUT_DIR=out npx ts-node main.ts   # or compile with tsc
```
