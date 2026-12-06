const { Contract, formatEther, parseEther } = require('ethers')
const { ERC20_ABI, UNISWAP_V2_ROUTER_ABI } = require('./abis')

function shouldSell(priceInDai, sellThreshold) {
  return Number(priceInDai) >= Number(sellThreshold)
}

function createContracts(provider, config, signer = null) {
  const runner = signer || provider
  const router = new Contract(config.routerAddress, UNISWAP_V2_ROUTER_ABI, runner)
  const dai = new Contract(config.daiAddress, ERC20_ABI, runner)
  return { router, dai }
}

async function getEthPriceInDai(router, wethAddress, daiAddress, ethAmountWei) {
  const amounts = await router.getAmountsOut(ethAmountWei, [wethAddress, daiAddress])
  const daiOut = amounts[1]
  // Normalize to DAI per 1 ETH regardless of trade size.
  const pricePerEth = (daiOut * 10n ** 18n) / ethAmountWei
  return {
    daiOut,
    pricePerEth,
    price: formatEther(pricePerEth),
  }
}

async function checkBalances(provider, dai, account) {
  const ethBalance = await provider.getBalance(account)
  const daiBalance = await dai.balanceOf(account)
  return {
    eth: formatEther(ethBalance),
    dai: formatEther(daiBalance),
  }
}

async function sellEth({ router, config, ethAmountWei, minDaiOut, account }) {
  const deadline = Math.floor(Date.now() / 1000) + 60
  const path = [config.wethAddress, config.daiAddress]

  const tx = await router.swapExactETHForTokens(
    minDaiOut,
    path,
    account,
    deadline,
    { value: ethAmountWei }
  )

  const receipt = await tx.wait()
  return receipt
}

function buildStatus({ config, lastPrice, lastCheckAt, monitoring, traded }) {
  return {
    dryRun: config.dryRun,
    ethAmount: config.ethAmount,
    ethSellPrice: config.ethSellPrice,
    lastPrice,
    lastCheckAt,
    monitoring,
    traded,
    rpcUrl: config.rpcUrl.replace(/\/\/.*@/, '//***@'),
  }
}

module.exports = {
  shouldSell,
  createContracts,
  getEthPriceInDai,
  checkBalances,
  sellEth,
  buildStatus,
  parseEther,
  formatEther,
}
