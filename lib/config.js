const path = require('path')
require('dotenv').config()

function parseBool(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase())
}

function resolveMode(env) {
  const explicit = String(env.MODE || '').toLowerCase()
  if (explicit === 'learn' || explicit === 'live') return explicit

  // Backward compatible: DRY_RUN=false means live.
  if (env.DRY_RUN !== undefined && env.DRY_RUN !== null && env.DRY_RUN !== '') {
    return parseBool(env.DRY_RUN, true) ? 'learn' : 'live'
  }

  return 'learn'
}

function loadConfig(env = process.env) {
  const mode = resolveMode(env)
  const dryRun = mode !== 'live'
  const privateKey = env.PRIVATE_KEY && env.PRIVATE_KEY !== '0x...' ? env.PRIVATE_KEY : ''
  const account = env.ACCOUNT && env.ACCOUNT !== '0x...' ? env.ACCOUNT : ''

  return {
    mode,
    dryRun,
    port: Number(env.PORT || 5000),
    rpcUrl: env.RPC_URL || 'https://ethereum.publicnode.com',
    privateKey,
    account,
    ethAmount: env.ETH_AMOUNT || '0.01',
    // Human-readable DAI per 1 ETH. Sell when market price >= this threshold.
    ethSellPrice: Number(env.ETH_SELL_PRICE || 5000),
    pollingInterval: Number(env.POLLING_INTERVAL || 5000),
    paperEth: env.PAPER_ETH || '1',
    paperDai: env.PAPER_DAI || '0',
    paperFile: env.PAPER_FILE || path.join(process.cwd(), 'data', 'paper-portfolio.json'),
    resetPaper: parseBool(env.RESET_PAPER, false),
    fetchReference: parseBool(env.FETCH_REFERENCE, true),
    // Uniswap V2 mainnet
    routerAddress: '0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D',
    wethAddress: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
    daiAddress: '0x6B175474E89094C44Da98b954EedeAC495271d0F',
  }
}

function validateConfig(config) {
  const errors = []

  if (!['learn', 'live'].includes(config.mode)) {
    errors.push('MODE must be "learn" or "live"')
  }
  if (!config.rpcUrl) errors.push('RPC_URL is required')
  if (!(config.ethSellPrice > 0)) errors.push('ETH_SELL_PRICE must be a positive number')
  if (!(Number(config.ethAmount) > 0)) errors.push('ETH_AMOUNT must be a positive number')
  if (!(config.pollingInterval >= 1000)) errors.push('POLLING_INTERVAL must be at least 1000ms')
  if (!(Number(config.paperEth) >= 0)) errors.push('PAPER_ETH must be >= 0')
  if (!(Number(config.paperDai) >= 0)) errors.push('PAPER_DAI must be >= 0')

  if (config.mode === 'live') {
    if (!config.privateKey) errors.push('PRIVATE_KEY is required when MODE=live')
    if (!config.account) errors.push('ACCOUNT is required when MODE=live')
  }

  return errors
}

module.exports = {
  loadConfig,
  validateConfig,
  parseBool,
  resolveMode,
}
