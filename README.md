# Trading Bot

Learn on-chain ETH→DAI trading safely with a **paper wallet**, then optionally graduate to **live** Uniswap V2 swaps.

## 1) Learning mode (start here)

```bash
cp .env.example .env
npm install
npm test
npm run learn
```

Open:

- `http://localhost:5000/` — bot status
- `http://localhost:5000/portfolio` — paper balances / PnL
- `POST http://localhost:5000/reset-paper` — reset paper wallet

What learn mode does:

1. Reads live Uniswap V2 WETH→DAI prices
2. Optionally compares them to CoinGecko
3. When your sell threshold is hit, **updates a local paper portfolio** (no blockchain txs)
4. Keeps watching; a sell fires once per threshold cross (re-arms after price dips back below)

Practice tip: wait for the first Uniswap price print, then set `ETH_SELL_PRICE` a little below it and restart (`npm run learn:reset` if you want a fresh 1 ETH paper wallet).

## 2) Live mode (later)

Only after learn mode feels clear. Use a wallet you control and funds you can afford to lose.

```env
MODE=live
RPC_URL=https://mainnet.infura.io/v3/YOUR_API_KEY
PRIVATE_KEY=0x...
ACCOUNT=0x...
ETH_AMOUNT=0.01
ETH_SELL_PRICE=5000
```

Then:

```bash
npm start
```

Live mode sends a real Uniswap V2 swap with 1% slippage protection, then stops after one fill.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `MODE` | `learn` | `learn` (paper) or `live` (real swaps) |
| `RPC_URL` | public Ethereum RPC | JSON-RPC endpoint |
| `ETH_AMOUNT` | `0.01` | ETH to sell when triggered |
| `ETH_SELL_PRICE` | `5000` | Sell when 1 ETH ≥ this many DAI |
| `PAPER_ETH` / `PAPER_DAI` | `1` / `0` | Starting paper balances |
| `RESET_PAPER` | `false` | Wipe paper portfolio on boot |
| `FETCH_REFERENCE` | `true` | Compare vs CoinGecko |
| `PRIVATE_KEY` / `ACCOUNT` | empty | Required only for `MODE=live` |

`DRY_RUN=true/false` still works as a legacy alias for learn/live.
