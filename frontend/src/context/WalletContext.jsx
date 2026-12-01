import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { ethers } from 'ethers';
import { APP_CONFIG } from '../config/appConfig';
import api from '../services/api';
import { addressesEqual, formatTokenAmount } from '../utils/format';

const WalletContext = createContext(null);

export function WalletProvider({ children }) {
  const hasMetaMask = typeof window !== 'undefined' && Boolean(window.ethereum);

  const [account, setAccount] = useState(null);
  const [chainId, setChainId] = useState(null);
  const [provider, setProvider] = useState(null);
  const [signer, setSigner] = useState(null);
  const [balanceRaw, setBalanceRaw] = useState('0');
  const [ethBalanceRaw, setEthBalanceRaw] = useState('0');
  const [isConnecting, setIsConnecting] = useState(false);

  const [tokenInfo, setTokenInfo] = useState({
    name: APP_CONFIG.defaultTokenName,
    symbol: APP_CONFIG.defaultTokenSymbol,
    decimals: APP_CONFIG.defaultDecimals,
    totalSupply: '0',
    maxSupply: ethers.parseEther(APP_CONFIG.defaultMaxSupply).toString(),
    distributorBalance: '0',
    paused: false,
    owner: null,
  });
  const [loadingTokenInfo, setLoadingTokenInfo] = useState(true);
  const [health, setHealth] = useState(null);
  const [recentTxs, setRecentTxs] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(APP_CONFIG.storageKeys.recentTxs) || '[]');
    } catch {
      return [];
    }
  });

  const recordTx = useCallback((entry) => {
    setRecentTxs((prev) => {
      const next = [{ ...entry, timestamp: Date.now() }, ...prev].slice(0, 15);
      try {
        localStorage.setItem(APP_CONFIG.storageKeys.recentTxs, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const fetchTokenInfoAndHealth = useCallback(async () => {
    setLoadingTokenInfo(true);
    try {
      const [hRes, tRes] = await Promise.allSettled([api.getHealth(), api.getTokenInfo()]);
      if (hRes.status === 'fulfilled') setHealth(hRes.value);
      if (tRes.status === 'fulfilled' && tRes.value) {
        const t = tRes.value;
        setTokenInfo({
          name: t.name || APP_CONFIG.defaultTokenName,
          symbol: t.symbol || APP_CONFIG.defaultTokenSymbol,
          decimals: Number(t.decimals ?? APP_CONFIG.defaultDecimals),
          totalSupply: t.totalSupply ?? '0',
          maxSupply: t.maxSupply ?? ethers.parseEther(APP_CONFIG.defaultMaxSupply).toString(),
          distributorBalance: t.distributorBalance ?? '0',
          paused: t.paused === true || t.paused === 'true',
          owner: t.owner || null,
        });
      }
    } catch (e) {
      console.error('Failed to fetch token info/health:', e);
    } finally {
      setLoadingTokenInfo(false);
    }
  }, []);

  const fetchBalances = useCallback(async (addr, prov = null) => {
    if (!addr) {
      setBalanceRaw('0');
      setEthBalanceRaw('0');
      return;
    }
    try {
      const res = await api.getBalance(addr);
      setBalanceRaw(res.balance ?? '0');
      setEthBalanceRaw(res.ethBalance ?? '0');
    } catch {
      if (prov) {
        try {
          const eth = await prov.getBalance(addr);
          setEthBalanceRaw(eth.toString());
        } catch {
          // ignore
        }
      }
    }
  }, []);

  const syncProviderState = useCallback(
    async (explicitAccount = undefined) => {
      if (!window.ethereum) return;
      try {
        const prov = new ethers.BrowserProvider(window.ethereum);
        const network = await prov.getNetwork();
        setProvider(prov);
        setChainId(Number(network.chainId));

        let activeAddr = explicitAccount;
        if (activeAddr === undefined) {
          const accounts = await window.ethereum.request({ method: 'eth_accounts' });
          activeAddr = accounts?.[0] || null;
        }

        if (activeAddr) {
          setAccount(activeAddr);
          const s = await prov.getSigner();
          setSigner(s);
          await fetchBalances(activeAddr, prov);
        } else {
          setAccount(null);
          setSigner(null);
          setBalanceRaw('0');
          setEthBalanceRaw('0');
        }
      } catch (e) {
        console.error('Wallet sync error:', e);
      }
    },
    [fetchBalances]
  );

  useEffect(() => {
    fetchTokenInfoAndHealth();
    if (!window.ethereum) return;
    if (localStorage.getItem(APP_CONFIG.storageKeys.walletConnected) === 'true') {
      syncProviderState();
    } else {
      const prov = new ethers.BrowserProvider(window.ethereum);
      prov
        .getNetwork()
        .then((n) => {
          setProvider(prov);
          setChainId(Number(n.chainId));
        })
        .catch(() => {});
    }
  }, [fetchTokenInfoAndHealth, syncProviderState]);

  useEffect(() => {
    if (!window.ethereum) return;
    const handleAccountsChanged = (accounts) => {
      const next = accounts?.[0] || null;
      if (!next) localStorage.removeItem(APP_CONFIG.storageKeys.walletConnected);
      else localStorage.setItem(APP_CONFIG.storageKeys.walletConnected, 'true');
      syncProviderState(next);
    };
    const handleChainChanged = () => {
      syncProviderState();
    };
    window.ethereum.on('accountsChanged', handleAccountsChanged);
    window.ethereum.on('chainChanged', handleChainChanged);
    return () => {
      if (window.ethereum?.removeListener) {
        window.ethereum.removeListener('accountsChanged', handleAccountsChanged);
        window.ethereum.removeListener('chainChanged', handleChainChanged);
      }
    };
  }, [syncProviderState]);

  const connectWallet = useCallback(async () => {
    if (!window.ethereum) throw new Error('MetaMask is not installed.');
    // Guard against duplicate pending requests (MetaMask error code -32002)
    if (isConnecting) {
      throw new Error('MetaMask is already open — check the extension.');
    }
    setIsConnecting(true);
    try {
      const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
      const addr = accounts?.[0] || null;
      if (addr) {
        localStorage.setItem(APP_CONFIG.storageKeys.walletConnected, 'true');
        await syncProviderState(addr);
      }
      return addr;
    } catch (err) {
      // Translate common error codes to friendly messages
      if (err?.code === -32002) {
        throw new Error('MetaMask is already open — check the extension.');
      }
      if (err?.code === 4001) {
        throw new Error('Connection cancelled — you rejected the request.');
      }
      throw err;
    } finally {
      setIsConnecting(false);
    }
  }, [syncProviderState, isConnecting]);

  const disconnectWallet = useCallback(async () => {
    // Try revoking permissions (not all wallets/versions support this)
    try {
      if (window.ethereum?.request) {
        await window.ethereum.request({
          method: 'wallet_revokePermissions',
          params: [{ eth_accounts: {} }],
        });
      }
    } catch {
      // Silently ignore — wallet may not support wallet_revokePermissions
    }
    localStorage.removeItem(APP_CONFIG.storageKeys.walletConnected);
    localStorage.removeItem(APP_CONFIG.storageKeys.jwtToken);
    setAccount(null);
    setSigner(null);
    setBalanceRaw('0');
    setEthBalanceRaw('0');
  }, []);

  const switchWallet = useCallback(async () => {
    if (!window.ethereum) throw new Error('MetaMask is not installed.');
    // Opens MetaMask account picker
    await window.ethereum.request({
      method: 'wallet_requestPermissions',
      params: [{ eth_accounts: {} }],
    });
    await syncProviderState();
  }, [syncProviderState]);

  const switchNetwork = useCallback(async () => {
    if (!window.ethereum) throw new Error('MetaMask is not installed.');
    const target = APP_CONFIG.targetNetwork;
    try {
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: target.chainIdHex }],
      });
    } catch (err) {
      if (err?.code === 4902) {
        await window.ethereum.request({
          method: 'wallet_addEthereumChain',
          params: [
            {
              chainId: target.chainIdHex,
              chainName: target.chainName,
              rpcUrls: target.rpcUrls,
              nativeCurrency: target.nativeCurrency,
              blockExplorerUrls: target.blockExplorerUrls,
            },
          ],
        });
      } else {
        throw err;
      }
    }
    await syncProviderState();
  }, [syncProviderState]);

  const refreshData = useCallback(async () => {
    await Promise.all([
      fetchTokenInfoAndHealth(),
      account ? fetchBalances(account, provider) : Promise.resolve(),
    ]);
  }, [fetchTokenInfoAndHealth, fetchBalances, account, provider]);

  const tokenAddress = health?.tokenAddress || APP_CONFIG.tokenAddress;
  const distributorAddress = health?.distributorAddress || APP_CONFIG.distributorAddress;

  const contract = useMemo(() => {
    if (!signer || !tokenAddress || !ethers.isAddress(tokenAddress) || !APP_CONFIG.tokenAbi.length) {
      return null;
    }
    return new ethers.Contract(tokenAddress, APP_CONFIG.tokenAbi, signer);
  }, [signer, tokenAddress]);

  const contractRead = useMemo(() => {
    if (!provider || !tokenAddress || !ethers.isAddress(tokenAddress) || !APP_CONFIG.tokenAbi.length) {
      return null;
    }
    return new ethers.Contract(tokenAddress, APP_CONFIG.tokenAbi, provider);
  }, [provider, tokenAddress]);

  const distributorContract = useMemo(() => {
    if (
      !signer ||
      !distributorAddress ||
      !ethers.isAddress(distributorAddress) ||
      !APP_CONFIG.distributorAbi.length
    ) {
      return null;
    }
    return new ethers.Contract(distributorAddress, APP_CONFIG.distributorAbi, signer);
  }, [signer, distributorAddress]);

  const hasFunction = useCallback((funcName) => {
    return APP_CONFIG.tokenAbi.some((item) => item.type === 'function' && item.name === funcName);
  }, []);

  const isConnected = Boolean(account);
  const isWrongNetwork = hasMetaMask && chainId !== null && chainId !== APP_CONFIG.targetChainId;
  const isDeployed = Boolean(tokenAddress && ethers.isAddress(tokenAddress));
  const ownerCandidate = tokenInfo.owner || health?.adminAddress || null;
  const isOwner = Boolean(account && ownerCandidate && addressesEqual(account, ownerCandidate));

  const value = {
    account,
    address: account,
    chainId,
    provider,
    signer,
    tokenAddress,
    distributorAddress,
    contract,
    contractRead,
    distributorContract,
    hasFunction,
    hasMetaMask,
    isConnected,
    isConnecting,
    isWrongNetwork,
    isDeployed,
    isOwner,
    balanceRaw,
    balance: formatTokenAmount(balanceRaw, tokenInfo.decimals),
    ethBalance: formatTokenAmount(ethBalanceRaw, 18, 4),
    decimals: tokenInfo.decimals,
    tokenInfo,
    loadingTokenInfo,
    health,
    recentTxs,
    recordTx,
    connectWallet,
    disconnectWallet,
    switchWallet,
    switchNetwork,
    refreshData,
  };

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet() {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error('useWallet must be used within WalletProvider');
  return ctx;
}
