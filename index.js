const express = require('express')
const http = require('http')
const { JsonRpcProvider, Wallet, parseEther } = require('ethers')
const { loadConfig, validateConfig } = require('./lib/config')
const {
  shouldSell,
  distanceToThreshold,
  createContracts,
  getEthPriceInDai,
  checkBalances,
  sellEth,
  buildStatus,
  formatEther,
} = require('./lib/trading')
const {
  loadPortfolio,
  savePortfolio,
  resetPortfolio,
  canPaperSell,
  applyPaperSell,
  portfolioSummary,
} = require('./lib/paper')
const { fetchReferenceEthUsd, formatGap } = require('./lib/market')

const config = loadConfig()
const configErrors = validateConfig(config)
if (configErrors.length) {
  console.error('Invalid configuration:')
  for (const error of configErrors) console.error(`  - ${error}`)
  process.exit(1)
}

const provider = new JsonRpcProvider(config.rpcUrl)
const signer = config.mode === 'live'
  ? new Wallet(config.privateKey, provider)
  : null
const { router, dai } = createContracts(provider, config, signer)

let paper = config.mode === 'learn'
  ? (config.resetPaper
    ? resetPortfolio(config.paperFile, config)
    : loadPortfolio(config.paperFile, config))
  : null

const state = {
  lastPrice: null,
  lastCheckAt: null,
  referencePrice: null,
  monitoring: false,
  traded: false,
  // In learn mode, only fire once per threshold cross (re-arm when price falls below).
  sellArmed: true,
  priceMonitor: null,
}

function currentStatus() {
  return buildStatus({
    config,
    lastPrice: state.lastPrice,
    lastCheckAt: state.lastCheckAt,
    monitoring: state.monitoring,
    traded: state.traded,
    referencePrice: state.referencePrice,
    paper: paper ? portfolioSummary(paper, state.lastPrice) : null,
  })
}

function printBanner() {
  console.log('')
  console.log('=== Trading Bot ===')
  console.log(`Mode: ${config.mode === 'learn' ? 'LEARN (paper trading, no real swaps)' : 'LIVE (real mainnet swaps)'}`)
  console.log(`Sell when Uniswap 1 ETH >= ${config.ethSellPrice} DAI`)
  console.log(`Trade size: ${config.ethAmount} ETH`)
  console.log(`Polling every ${config.pollingInterval}ms`)
  if (config.mode === 'learn') {
    console.log(`Paper wallet: ${paper.eth} ETH / ${paper.dai} DAI`)
    console.log(`Paper file: ${config.paperFile}`)
    console.log('Tip: set ETH_SELL_PRICE just below the printed Uniswap price to practice a sell.')
  }
  console.log(`Status: http://localhost:${config.port}/`)
  console.log('')
}

const app = express()
app.get('/', (_req, res) => {
  res.json(currentStatus())
})
app.get('/health', (_req, res) => {
  res.json({ ok: true, mode: config.mode })
})
app.get('/portfolio', (_req, res) => {
  if (config.mode !== 'learn') {
    res.status(404).json({ error: 'Portfolio endpoint is only available in learn mode' })
    return
  }
  res.json(portfolioSummary(paper, state.lastPrice))
})
app.post('/reset-paper', (_req, res) => {
  if (config.mode !== 'learn') {
    res.status(400).json({ error: 'Reset is only available in learn mode' })
    return
  }
  paper = resetPortfolio(config.paperFile, config)
  state.traded = false
  state.sellArmed = true
  res.json({ ok: true, paper: portfolioSummary(paper, state.lastPrice) })
})

const server = http.createServer(app).listen(config.port, () => {
  console.log(`Listening on ${config.port}`)
  printBanner()
})

async function maybeFetchReference(uniswapPrice) {
  if (!config.fetchReference) return null
  try {
    const reference = await fetchReferenceEthUsd()
    state.referencePrice = reference
    const gap = formatGap(uniswapPrice, reference.usd)
    if (gap) {
      console.log(
        `Reference (CoinGecko): $${reference.usd} | Uniswap gap: ${gap.diff} DAI (${gap.pct}%)`
      )
      console.log('Lesson: Uniswap V2 pool price can diverge from exchange indexes.')
    }
    return reference
  } catch (error) {
    console.log(`Reference price unavailable: ${error.message}`)
    return null
  }
}

async function executeLearnTrade(ethAmountWei, daiOut, price) {
  const ethAmount = formatEther(ethAmountWei)
  const daiReceived = formatEther(daiOut)

  if (!canPaperSell(paper, ethAmount)) {
    console.log(`[learn] Not enough paper ETH to sell ${ethAmount}. Reset with RESET_PAPER=true or POST /reset-paper`)
    state.traded = true
    if (state.priceMonitor) clearInterval(state.priceMonitor)
    return null
  }

  paper = applyPaperSell(paper, {
    ethAmount,
    daiReceived,
    price,
    note: 'uniswap-v2-quote',
  })
  paper = savePortfolio(config.paperFile, paper)

  const summary = portfolioSummary(paper, price)
  console.log('[learn] Paper sell filled')
  console.log(`[learn] Sold ${ethAmount} ETH for ≈${daiReceived} DAI @ ${price}`)
  console.log(`[learn] Portfolio now: ${summary.eth} ETH / ${summary.dai} DAI`)
  console.log(`[learn] Mark-to-market equity ≈ ${summary.equityDai} DAI (PnL ${summary.pnlDai})`)
  console.log('[learn] Still watching prices — practice more or raise ETH_SELL_PRICE to wait.')
  return summary
}

async function executeLiveTrade(ethAmountWei, daiOut) {
  const account = config.account || await signer.getAddress()

  console.log('Checking balances before sale...')
  console.log(await checkBalances(provider, dai, account))

  const minDaiOut = (daiOut * 99n) / 100n
  console.log('Performing live swap...')
  const receipt = await sellEth({
    router,
    config,
    ethAmountWei,
    minDaiOut,
    account,
  })
  console.log(`Successful swap: https://etherscan.io/tx/${receipt.hash}`)
  console.log('Balances after sale:')
  console.log(await checkBalances(provider, dai, account))
  return receipt
}

async function monitorPrice() {
  if (state.monitoring) return
  if (config.mode === 'live' && state.traded) return

  console.log('---')
  console.log('Checking Uniswap V2 WETH→DAI price...')
  state.monitoring = true

  try {
    const ethAmountWei = parseEther(config.ethAmount)
    const quote = await getEthPriceInDai(
      router,
      config.wethAddress,
      config.daiAddress,
      ethAmountWei
    )

    state.lastPrice = quote.price
    state.lastCheckAt = new Date().toISOString()

    const distance = distanceToThreshold(quote.price, config.ethSellPrice)
    console.log(`Uniswap price: ${Number(quote.price).toFixed(4)} DAI per ETH`)
    console.log(
      `Threshold: ${config.ethSellPrice} DAI | gap: ${distance.absolute} DAI (${distance.pct}%)`
    )

    await maybeFetchReference(quote.price)

    if (config.mode === 'learn') {
      console.log(`Paper wallet: ${paper.eth} ETH / ${paper.dai} DAI`)
    }

    const hit = shouldSell(quote.price, config.ethSellPrice)

    if (config.mode === 'learn' && !hit) {
      if (!state.sellArmed) {
        state.sellArmed = true
        console.log('[learn] Price back below threshold — sell re-armed.')
      }
      console.log('No trade — waiting for price to reach your sell threshold.')
    } else if (hit) {
      if (config.mode === 'learn' && !state.sellArmed) {
        console.log('[learn] Threshold still met, but sell already fired. Waiting for a dip to re-arm.')
      } else {
        console.log(`Threshold met (>= ${config.ethSellPrice} DAI). Selling Eth...`)

        if (config.mode === 'learn') {
          await executeLearnTrade(ethAmountWei, quote.daiOut, quote.price)
          state.sellArmed = false
        } else {
          await executeLiveTrade(ethAmountWei, quote.daiOut)
          state.traded = true
          if (state.priceMonitor) clearInterval(state.priceMonitor)
          console.log('Live trade complete. Price monitoring stopped.')
        }
      }
    } else {
      console.log('No trade — waiting for price to reach your sell threshold.')
    }
  } catch (error) {
    console.error('Price monitor error:', error.message || error)
  } finally {
    state.monitoring = false
  }
}

state.priceMonitor = setInterval(() => {
  monitorPrice().catch((error) => {
    console.error('Unhandled monitor error:', error.message || error)
  })
}, config.pollingInterval)

monitorPrice().catch((error) => {
  console.error('Initial price check failed:', error.message || error)
})

function shutdown() {
  if (state.priceMonitor) clearInterval(state.priceMonitor)
  server.close(() => process.exit(0))
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

module.exports = {
  app,
  server,
  config,
  state,
  monitorPrice,
}
