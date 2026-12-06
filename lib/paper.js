const fs = require('fs')
const path = require('path')

function defaultPortfolio(config) {
  return {
    eth: Number(config.paperEth),
    dai: Number(config.paperDai),
    startingEth: Number(config.paperEth),
    startingDai: Number(config.paperDai),
    trades: [],
    updatedAt: null,
  }
}

function loadPortfolio(filePath, config) {
  try {
    if (!fs.existsSync(filePath)) return defaultPortfolio(config)
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'))
    return {
      eth: Number(raw.eth),
      dai: Number(raw.dai),
      startingEth: Number(raw.startingEth ?? config.paperEth),
      startingDai: Number(raw.startingDai ?? config.paperDai),
      trades: Array.isArray(raw.trades) ? raw.trades : [],
      updatedAt: raw.updatedAt || null,
    }
  } catch {
    return defaultPortfolio(config)
  }
}

function savePortfolio(filePath, portfolio) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const payload = {
    ...portfolio,
    updatedAt: new Date().toISOString(),
  }
  fs.writeFileSync(filePath, JSON.stringify(payload, null, 2) + '\n')
  return payload
}

function resetPortfolio(filePath, config) {
  const portfolio = defaultPortfolio(config)
  return savePortfolio(filePath, portfolio)
}

function canPaperSell(portfolio, ethAmount) {
  return Number(portfolio.eth) + 1e-12 >= Number(ethAmount)
}

function applyPaperSell(portfolio, { ethAmount, daiReceived, price, note }) {
  const ethIn = Number(ethAmount)
  const daiOut = Number(daiReceived)

  if (!canPaperSell(portfolio, ethIn)) {
    throw new Error(`Not enough paper ETH: have ${portfolio.eth}, need ${ethIn}`)
  }

  const next = {
    ...portfolio,
    eth: Number((portfolio.eth - ethIn).toFixed(8)),
    dai: Number((portfolio.dai + daiOut).toFixed(8)),
    trades: [
      ...portfolio.trades,
      {
        side: 'SELL_ETH',
        ethAmount: ethIn,
        daiReceived: daiOut,
        price: Number(price),
        at: new Date().toISOString(),
        note: note || 'paper',
      },
    ],
  }

  return next
}

function portfolioSummary(portfolio, markPrice) {
  const price = Number(markPrice || 0)
  const ethValue = portfolio.eth * price
  const total = ethValue + portfolio.dai
  const starting = portfolio.startingEth * price + portfolio.startingDai
  const pnl = total - starting

  return {
    eth: portfolio.eth,
    dai: portfolio.dai,
    markPrice: price || null,
    equityDai: Number(total.toFixed(4)),
    startingEquityDai: Number(starting.toFixed(4)),
    pnlDai: Number(pnl.toFixed(4)),
    tradeCount: portfolio.trades.length,
    lastTrade: portfolio.trades[portfolio.trades.length - 1] || null,
  }
}

module.exports = {
  defaultPortfolio,
  loadPortfolio,
  savePortfolio,
  resetPortfolio,
  canPaperSell,
  applyPaperSell,
  portfolioSummary,
}
