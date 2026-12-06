const { describe, it } = require('node:test')
const assert = require('node:assert/strict')
const { loadConfig, validateConfig, parseBool } = require('./lib/config')
const { shouldSell, buildStatus } = require('./lib/trading')

describe('parseBool', () => {
  it('defaults when empty', () => {
    assert.equal(parseBool(undefined, true), true)
    assert.equal(parseBool('', false), false)
  })

  it('parses common truthy values', () => {
    assert.equal(parseBool('true', false), true)
    assert.equal(parseBool('1', false), true)
    assert.equal(parseBool('YES', false), true)
  })
})

describe('loadConfig / validateConfig', () => {
  it('defaults to dry-run with a public RPC', () => {
    const config = loadConfig({})
    assert.equal(config.dryRun, true)
    assert.ok(config.rpcUrl.includes('http'))
    assert.equal(validateConfig(config).length, 0)
  })

  it('requires keys for live trading', () => {
    const config = loadConfig({ DRY_RUN: 'false', RPC_URL: 'https://example.invalid' })
    const errors = validateConfig(config)
    assert.ok(errors.some((e) => e.includes('PRIVATE_KEY')))
    assert.ok(errors.some((e) => e.includes('ACCOUNT')))
  })

  it('accepts live trading when keys are present', () => {
    const config = loadConfig({
      DRY_RUN: 'false',
      RPC_URL: 'https://example.invalid',
      PRIVATE_KEY: '0x' + '11'.repeat(32),
      ACCOUNT: '0x' + '22'.repeat(20),
    })
    assert.equal(validateConfig(config).length, 0)
  })
})

describe('shouldSell', () => {
  it('sells when price reaches the threshold', () => {
    assert.equal(shouldSell(5000, 5000), true)
    assert.equal(shouldSell(5100.25, 5000), true)
  })

  it('does not sell below the threshold', () => {
    assert.equal(shouldSell(4999.99, 5000), false)
    assert.equal(shouldSell('100', 5000), false)
  })

  it('fixes the original wei/human-unit comparison bug', () => {
    // Original code compared human DAI price to a wei-scaled threshold,
    // which made the condition almost always true. This stays numeric.
    const humanPrice = 200.5
    const brokenWeiThreshold = 200n * 10n ** 18n
    assert.equal(shouldSell(humanPrice, Number(brokenWeiThreshold)), false)
    assert.equal(shouldSell(humanPrice, 200), true)
  })
})

describe('buildStatus', () => {
  it('exposes bot status for the HTTP endpoint', () => {
    const status = buildStatus({
      config: {
        dryRun: true,
        ethAmount: '0.01',
        ethSellPrice: 5000,
        rpcUrl: 'https://user:secret@example.com',
      },
      lastPrice: '3210.5',
      lastCheckAt: '2026-01-01T00:00:00.000Z',
      monitoring: false,
      traded: false,
    })

    assert.equal(status.dryRun, true)
    assert.equal(status.lastPrice, '3210.5')
    assert.equal(status.rpcUrl.includes('secret'), false)
  })
})
