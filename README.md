# Trading Bot

Uniswap V2 ETH → DAI trading bot. Monitors the ETH/DAI price and sells a configured amount of ETH when the price reaches your threshold.

This is a modernized fork of the old Dapp University Ropsten tutorial bot. Ropsten and Uniswap V1 are gone, so this version uses **Ethereum mainnet Uniswap V2** quotes and defaults to **dry-run** mode.

## Quick start

```bash
cp .env.example .env
npm install
npm test
npm start
```

Open `http://localhost:5000` for status JSON.

With the default config the bot:

1. Reads the live Uniswap V2 WETH→DAI price over a public RPC
2. Logs whether the sell threshold is met
3. **Does not send transactions** (`DRY_RUN=true`)

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `RPC_URL` | public Ethereum RPC | JSON-RPC endpoint |
| `DRY_RUN` | `true` | Log trades instead of sending them |
| `ETH_AMOUNT` | `0.01` | ETH to sell when triggered |
| `ETH_SELL_PRICE` | `5000` | Sell when 1 ETH ≥ this many DAI |
| `POLLING_INTERVAL` | `5000` | Price check interval (ms) |
| `PRIVATE_KEY` / `ACCOUNT` | empty | Required only when `DRY_RUN=false` |

## Live trading

Only enable this with a wallet you control and funds you can afford to lose.

```env
DRY_RUN=false
RPC_URL=https://mainnet.infura.io/v3/YOUR_API_KEY
PRIVATE_KEY=0x...
ACCOUNT=0x...
ETH_AMOUNT=0.01
ETH_SELL_PRICE=5000
```

The bot swaps via Uniswap V2 Router02 with 1% slippage protection, then stops monitoring after one successful trade.
