/**
 * Optional reference price from CoinGecko so learners can compare
 * Uniswap V2 pool quotes vs a public market index.
 */
async function fetchReferenceEthUsd(fetchImpl = fetch) {
  const url = 'https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd'
  const response = await fetchImpl(url, {
    headers: { accept: 'application/json' },
  })

  if (!response.ok) {
    throw new Error(`Reference price HTTP ${response.status}`)
  }

  const data = await response.json()
  const usd = data?.ethereum?.usd
  if (typeof usd !== 'number') {
    throw new Error('Reference price missing ethereum.usd')
  }

  return {
    usd,
    source: 'coingecko',
    at: new Date().toISOString(),
  }
}

function formatGap(uniswapPrice, referenceUsd) {
  const uni = Number(uniswapPrice)
  const ref = Number(referenceUsd)
  if (!(uni > 0) || !(ref > 0)) return null

  const diff = uni - ref
  const pct = (diff / ref) * 100
  return {
    diff: Number(diff.toFixed(2)),
    pct: Number(pct.toFixed(2)),
  }
}

module.exports = {
  fetchReferenceEthUsd,
  formatGap,
}
