import deployments from '../../../shared/deployments.json';

const TARGET_CHAIN_ID = Number(import.meta.env.VITE_CHAIN_ID || deployments.chainId || 11155111);

export const APP_CONFIG = {
  apiBaseUrl: import.meta.env.VITE_API_URL || 'http://localhost:4000',
  tokenAddress: import.meta.env.VITE_TOKEN_ADDRESS || deployments.tokenAddress || '',
  distributorAddress:
    import.meta.env.VITE_DISTRIBUTOR_ADDRESS || deployments.distributorAddress || '',
  tokenAbi: deployments.tokenAbi || [],
  distributorAbi: deployments.distributorAbi || [],
  targetChainId: TARGET_CHAIN_ID,
  targetNetwork: {
    chainId: TARGET_CHAIN_ID,
    chainIdHex: `0x${TARGET_CHAIN_ID.toString(16)}`,
    chainName: 'Sepolia Testnet',
    rpcUrls: [import.meta.env.VITE_RPC_URL || 'https://rpc.sepolia.org'],
    nativeCurrency: { name: 'SepoliaETH', symbol: 'ETH', decimals: 18 },
    blockExplorerUrls: ['https://sepolia.etherscan.io'],
  },
  etherscanBaseUrl: 'https://sepolia.etherscan.io',
  faucetUrl: 'https://sepoliafaucet.com',
  defaultTokenName: 'AETHERON TOKEN',
  defaultTokenSymbol: 'ATH',
  defaultDecimals: 18,
  defaultMaxSupply: '1000000',
  storageKeys: {
    walletConnected: 'sht_wallet_connected',
    jwtToken: 'sht_jwt',
    recentTxs: 'sht_recent_txs',
  },
};

export default APP_CONFIG;
