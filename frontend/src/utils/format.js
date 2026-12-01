import { ethers } from 'ethers';
import { APP_CONFIG } from '../config/appConfig';

export function shortAddress(addr, start = 6, end = 4) {
  if (!addr) return '';
  if (addr.length <= start + end + 2) return addr;
  return `${addr.slice(0, start)}...${addr.slice(-end)}`;
}

export function etherscanAddressUrl(addr) {
  if (!addr) return '#';
  return `${APP_CONFIG.etherscanBaseUrl}/address/${addr}`;
}

export function etherscanTxUrl(hash) {
  if (!hash) return '#';
  return `${APP_CONFIG.etherscanBaseUrl}/tx/${hash}`;
}

export function addressesEqual(a, b) {
  if (!a || !b) return false;
  try {
    return ethers.getAddress(a) === ethers.getAddress(b);
  } catch {
    return String(a).toLowerCase() === String(b).toLowerCase();
  }
}

export function formatTokenAmount(raw, decimals = 18, maxFraction = 4) {
  if (raw === null || raw === undefined || raw === '') return '0';
  try {
    const formatted = ethers.formatUnits(BigInt(raw), Number(decimals));
    const [intPart, decPart] = formatted.split('.');
    if (!decPart) return Number(intPart).toLocaleString();
    const trimmed = decPart.slice(0, maxFraction).replace(/0+$/, '');
    const intFormatted = Number(intPart).toLocaleString();
    return trimmed ? `${intFormatted}.${trimmed}` : intFormatted;
  } catch {
    return String(raw);
  }
}

export function parseTxError(err) {
  if (!err) return 'Transaction failed. Please try again.';
  const code = err?.code ?? err?.info?.error?.code ?? err?.error?.code;
  const msg = String(err?.reason || err?.shortMessage || err?.message || '').toLowerCase();

  if (code === -32002) {
    return 'MetaMask is already open — check the extension.';
  }
  if (code === 4001 || code === 'ACTION_REJECTED' || msg.includes('user rejected') || msg.includes('user denied')) {
    return 'Transaction cancelled in MetaMask.';
  }
  if (msg.includes('insufficient funds')) {
    return `Insufficient Sepolia ETH for gas fees. Get free test ETH from a Sepolia faucet (${APP_CONFIG.faucetUrl}).`;
  }
  if (msg.includes('enforcedpause') || msg.includes('paused')) {
    return 'Contract is currently paused by the owner.';
  }
  if (msg.includes('exceeds balance') || msg.includes('insufficient balance') || msg.includes('erc20insufficientbalance')) {
    return 'Amount exceeds your SHT token balance.';
  }
  if (msg.includes('exceeds allowance') || msg.includes('insufficient allowance') || msg.includes('erc20insufficientallowance')) {
    return 'Amount exceeds your approved allowance.';
  }
  if (msg.includes('erc20exceededcap') || msg.includes('cap')) {
    return 'Minting this amount would exceed the 1,000,000 SHT hard cap.';
  }
  if (msg.includes('perwalletcapexceeded')) {
    return 'Claim exceeds the per-wallet airdrop cap.';
  }
  if (msg.includes('globalcapexceeded')) {
    return 'Global airdrop cap has been reached.';
  }
  if (msg.includes('outsideclaimwindow')) {
    return 'Airdrop claim window is not currently open.';
  }
  if (msg.includes('signatureexpired')) {
    return 'Claim signature expired. Please click Claim again to generate a fresh signature.';
  }
  if (msg.includes('wrong network') || msg.includes('network changed')) {
    return 'Wrong network detected. Please switch MetaMask to Sepolia Testnet.';
  }
  if (err?.reason) return `Contract reverted: ${err.reason}`;
  if (err?.shortMessage) return err.shortMessage;
  return err?.message || 'Transaction failed.';
}

export async function estimateGasDisplay(estimateFn) {
  try {
    const gas = await estimateFn();
    return `~${Number(gas).toLocaleString()} gas units`;
  } catch {
    return 'Calculated in MetaMask';
  }
}
