const express = require('express')
const http = require('http')
const { JsonRpcProvider, Wallet, parseEther } = require('ethers')
const { loadConfig, validateConfig } = require('./lib/config')
const {
  shouldSell,
  createContracts,
  getEthPriceInDai,
  checkBalances,
  sellEth,
  buildStatus,
  formatEther,
} = require('./lib/trading')

const config = loadConfig()
const configErrors = validateConfig(config)
if (configErrors.length) {
  console.error('Invalid configuration:')
  for (const error of configErrors) console.error(`  - ${error}`)
  process.exit(1)
}

const provider = new JsonRpcProvider(config.rpcUrl)
const signer = config.dryRun || !config.privateKey
  ? null
  : new Wallet(config.privateKey, provider)
const { router, dai } = createContracts(provider, config, signer)

const state = {
  lastPrice: null,
  lastCheckAt: null,
  monitoring: false,
  traded: false,
  priceMonitor: null,
}

const app = express()
app.get('/', (_req, res) => {
  res.json(buildStatus({
    config,
    lastPrice: state.lastPrice,
    lastCheckAt: state.lastCheckAt,
    monitoring: state.monitoring,
    traded: state.traded,
  }))
})
app.get('/health', (_req, res) => {
  res.json({ ok: true, dryRun: config.dryRun })
})

const server = http.createServer(app).listen(config.port, () => {
  console.log(`Listening on ${config.port}`)
  console.log(`Mode: ${config.dryRun ? 'DRY RUN (no swaps)' : 'LIVE TRADING'}`)
  console.log(`Sell when 1 ETH >= ${config.ethSellPrice} DAI`)
  console.log(`Trade size: ${config.ethAmount} ETH`)
})

async function executeTrade(ethAmountWei, daiOut) {
  const account = config.account || (signer ? await signer.getAddress() : null)

  if (config.dryRun) {
    console.log('[dry-run] Would sell ETH for DAI')
    console.log(`[dry-run] amountIn=${formatEther(ethAmountWei)} ETH`)
    console.log(`[dry-run] expectedOut≈${formatEther(daiOut)} DAI`)
    return { dryRun: true }
  }

  console.log('Checking balances before sale...')
  console.log(await checkBalances(provider, dai, account))

  // 1% slippage protection
  const minDaiOut = (daiOut * 99n) / 100n
  console.log('Performing swap...')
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
  if (state.monitoring || state.traded) return

  console.log('Checking price...')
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
    console.log(`Eth Price: ${quote.price} DAI`)

    if (shouldSell(quote.price, config.ethSellPrice)) {
      console.log(`Threshold met (>= ${config.ethSellPrice} DAI). Selling Eth...`)
      await executeTrade(ethAmountWei, quote.daiOut)
      state.traded = true
      if (state.priceMonitor) clearInterval(state.priceMonitor)
      console.log('Trade complete. Price monitoring stopped.')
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
