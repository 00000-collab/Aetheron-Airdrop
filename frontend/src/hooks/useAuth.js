import { APP_CONFIG } from '../config/appConfig';
import api from '../services/api';
import { ethers } from 'ethers';

const TOKEN_KEY = APP_CONFIG.storageKeys.jwtToken;

function decodeJwt(token) {
  try {
    const payload = token.split('.')[1];
    return JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
  } catch {
    return null;
  }
}

function isExpired(token) {
  const payload = decodeJwt(token);
  if (!payload || !payload.exp) return true;
  return Date.now() / 1000 >= payload.exp - 30;
}

function getToken() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token || isExpired(token)) {
    localStorage.removeItem(TOKEN_KEY);
    return null;
  }
  return token;
}

function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

async function getOrSignIn(account) {
  const existing = getToken();
  if (existing) {
    const payload = decodeJwt(existing);
    if (payload?.address?.toLowerCase() === account.toLowerCase()) {
      return existing;
    }
    clearToken();
  }

  const { nonce } = await api.getAuthNonce(account);
  const provider = new ethers.BrowserProvider(window.ethereum);
  const signer = await provider.getSigner();
  const message = `Sign in to ${APP_CONFIG.defaultTokenSymbol} Tap-to-Earn\n\nNonce: ${nonce}\n\nThis request will not trigger any blockchain transaction or cost gas fees.`;

  let signature;
  try {
    signature = await signer.signMessage(message);
  } catch (err) {
    if (err?.code === 4001 || err?.code === 'ACTION_REJECTED') {
      const e = new Error('Signature cancelled. Please approve in MetaMask to continue.');
      e.code = 4001;
      throw e;
    }
    throw err;
  }

  const { token } = await api.verifyAuth({ address: account, signature, message });
  localStorage.setItem(TOKEN_KEY, token);
  return token;
}

export default { getToken, clearToken, getOrSignIn, decodeJwt };
