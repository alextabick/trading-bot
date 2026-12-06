const { describe, it, before, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { loadConfig, validateConfig, parseBool, resolveMode } = require('./lib/config')
const { shouldSell, distanceToThreshold, buildStatus } = require('./lib/trading')
const {
  loadPortfolio,
  savePortfolio,
  resetPortfolio,
  canPaperSell,
  applyPaperSell,
  portfolioSummary,
} = require('./lib/paper')
const { formatGap } = require('./lib/market')

describe('parseBool / resolveMode', () => {
  it('defaults when empty', () => {
    assert.equal(parseBool(undefined, true), true)
    assert.equal(parseBool('', false), false)
  })

  it('defaults to learn mode', () => {
    assert.equal(resolveMode({}), 'learn')
  })

  it('maps DRY_RUN aliases', () => {
    assert.equal(resolveMode({ DRY_RUN: 'true' }), 'learn')
    assert.equal(resolveMode({ DRY_RUN: 'false' }), 'live')
  })

  it('prefers explicit MODE', () => {
    assert.equal(resolveMode({ MODE: 'live', DRY_RUN: 'true' }), 'live')
  })
})

describe('loadConfig / validateConfig', () => {
  it('defaults to learn mode with a public RPC', () => {
    const config = loadConfig({})
    assert.equal(config.mode, 'learn')
    assert.equal(config.dryRun, true)
    assert.ok(config.rpcUrl.includes('http'))
    assert.equal(validateConfig(config).length, 0)
  })

  it('requires keys for live trading', () => {
    const config = loadConfig({ MODE: 'live', RPC_URL: 'https://example.invalid' })
    const errors = validateConfig(config)
    assert.ok(errors.some((e) => e.includes('PRIVATE_KEY')))
    assert.ok(errors.some((e) => e.includes('ACCOUNT')))
  })

  it('accepts live trading when keys are present', () => {
    const config = loadConfig({
      MODE: 'live',
      RPC_URL: 'https://example.invalid',
      PRIVATE_KEY: '0x' + '11'.repeat(32),
      ACCOUNT: '0x' + '22'.repeat(20),
    })
    assert.equal(validateConfig(config).length, 0)
  })
})

describe('shouldSell / distanceToThreshold', () => {
  it('sells when price reaches the threshold', () => {
    assert.equal(shouldSell(5000, 5000), true)
    assert.equal(shouldSell(5100.25, 5000), true)
  })

  it('does not sell below the threshold', () => {
    assert.equal(shouldSell(4999.99, 5000), false)
  })

  it('reports distance to threshold', () => {
    const gap = distanceToThreshold(1000, 1100)
    assert.equal(gap.absolute, 100)
    assert.equal(gap.pct, 10)
  })
})

describe('paper portfolio', () => {
  let dir
  let file

  before(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paper-'))
    file = path.join(dir, 'portfolio.json')
  })

  after(() => {
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('applies a paper sell and tracks equity', () => {
    const config = { paperEth: '1', paperDai: '0' }
    let portfolio = resetPortfolio(file, config)
    assert.equal(canPaperSell(portfolio, 0.01), true)

    portfolio = applyPaperSell(portfolio, {
      ethAmount: 0.01,
      daiReceived: 13.5,
      price: 1350,
    })
    portfolio = savePortfolio(file, portfolio)

    const reloaded = loadPortfolio(file, config)
    assert.equal(reloaded.eth, 0.99)
    assert.equal(reloaded.dai, 13.5)
    assert.equal(reloaded.trades.length, 1)

    const summary = portfolioSummary(reloaded, 1350)
    assert.equal(summary.tradeCount, 1)
    assert.ok(Math.abs(summary.equityDai - 1350) < 0.01)
    assert.ok(Math.abs(summary.pnlDai) < 0.01)
  })

  it('blocks sells larger than paper ETH', () => {
    const portfolio = { eth: 0.005, dai: 0, startingEth: 1, startingDai: 0, trades: [] }
    assert.equal(canPaperSell(portfolio, 0.01), false)
    assert.throws(() => applyPaperSell(portfolio, {
      ethAmount: 0.01,
      daiReceived: 10,
      price: 1000,
    }))
  })
})

describe('formatGap / buildStatus', () => {
  it('formats uniswap vs reference gap', () => {
    const gap = formatGap(1400, 1500)
    assert.equal(gap.diff, -100)
    assert.equal(gap.pct, -6.67)
  })

  it('exposes learn-mode status fields', () => {
    const status = buildStatus({
      config: {
        mode: 'learn',
        dryRun: true,
        ethAmount: '0.01',
        ethSellPrice: 5000,
        rpcUrl: 'https://user:secret@example.com',
      },
      lastPrice: '3210.5',
      lastCheckAt: '2026-01-01T00:00:00.000Z',
      monitoring: false,
      traded: false,
      referencePrice: { usd: 3300, source: 'coingecko' },
      paper: { eth: 1, dai: 0, equityDai: 3210.5 },
    })

    assert.equal(status.mode, 'learn')
    assert.equal(status.paper.eth, 1)
    assert.equal(status.rpcUrl.includes('secret'), false)
  })
})
