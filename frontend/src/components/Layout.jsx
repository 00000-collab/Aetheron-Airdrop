import { useState } from 'react';
import { NavLink, Link } from 'react-router-dom';
import { useWallet } from '../context/WalletContext';
import { useToast } from '../context/ToastContext';
import { APP_CONFIG } from '../config/appConfig';
import { shortAddress, parseTxError, etherscanAddressUrl } from '../utils/format';
import Button from './ui/Button';
import WalletDropdown from './WalletDropdown';

const NAV_LINKS = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/transfer', label: 'Transfer' },
  { to: '/approve', label: 'Approve' },
  { to: '/transfer-from', label: 'Transfer From' },
  { to: '/burn', label: 'Burn' },
  { to: '/owner', label: 'Owner Panel' },
  { to: '/tap', label: 'Tap to Earn' },
];

export default function Layout({ children }) {
  const {
    chainId,
    tokenAddress,
    distributorAddress,
    tokenInfo,
    hasMetaMask,
    isConnected,
    isConnecting,
    isWrongNetwork,
    connectWallet,
    switchNetwork,
  } = useWallet();
  const toast = useToast();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [switching, setSwitching] = useState(false);

  const handleConnect = async () => {
    try {
      await connectWallet();
      toast.success('Wallet connected');
    } catch (e) {
      toast.error(parseTxError(e));
    }
  };

  const handleSwitchNetwork = async () => {
    setSwitching(true);
    try {
      await switchNetwork();
      toast.success('Switched to Sepolia Testnet');
    } catch (e) {
      toast.error(parseTxError(e));
    } finally {
      setSwitching(false);
    }
  };

  const copyAddress = async (addr, label) => {
    if (!addr) return;
    try {
      await navigator.clipboard.writeText(addr);
      toast.info(`${label} copied`);
    } catch {
      toast.error('Failed to copy address');
    }
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-inner">
          <Link to="/" className="brand-link" aria-label="AETHERON AIRDROP Home">
            <img
              src="/aetheron-logo.png"
              alt="AETHERON AIRDROP logo"
              className="brand-logo-img"
              width="36"
              height="36"
              style={{ borderRadius: '8px', objectFit: 'cover' }}
            />
            <span>
              AETHERON AIRDROP
              <span className="brand-sub">{tokenInfo.symbol} — Testnet</span>
            </span>
          </Link>

          <nav className="desktop-nav" aria-label="Main navigation">
            {NAV_LINKS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="header-wallet-area">
            {!hasMetaMask ? (
              <a
                href="https://metamask.io/download/"
                target="_blank"
                rel="noreferrer"
                className="ui-btn ui-btn-gold ui-btn-sm"
              >
                Install MetaMask
              </a>
            ) : isConnected ? (
              <WalletDropdown />
            ) : (
              <Button size="sm" loading={isConnecting} onClick={handleConnect}>
                Connect Wallet
              </Button>
            )}

            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setMobileOpen((v) => !v)}
              aria-expanded={mobileOpen}
              aria-label="Toggle navigation menu"
            >
              {mobileOpen ? '✕' : '☰'}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <nav className="mobile-drawer" aria-label="Mobile navigation">
            {NAV_LINKS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        )}
      </header>

      {isWrongNetwork && (
        <div className="wrong-network-banner" role="alert">
          <div className="wrong-network-banner-inner">
            <span>
              You are connected to chain <strong>{chainId}</strong>, not Sepolia Testnet.
            </span>
            <Button variant="danger" size="sm" loading={switching} onClick={handleSwitchNetwork}>
              Switch to Sepolia
            </Button>
          </div>
        </div>
      )}

      <main className="app-main">{children}</main>

      <footer className="app-footer">
        <div className="app-footer-inner">
          <div>
            <strong>{tokenInfo.name}</strong> ({tokenInfo.symbol}) • Sepolia Testnet
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {tokenAddress ? (
              <div className="footer-contract">
                <a href={etherscanAddressUrl(tokenAddress)} target="_blank" rel="noreferrer">
                  Token: {shortAddress(tokenAddress, 6, 4)} ↗
                </a>
                <Button variant="secondary" size="sm" onClick={() => copyAddress(tokenAddress, 'Token address')}>
                  Copy
                </Button>
              </div>
            ) : (
              <span className="footer-contract">Token: Not deployed yet</span>
            )}
            {distributorAddress && (
              <div className="footer-contract">
                <a href={etherscanAddressUrl(distributorAddress)} target="_blank" rel="noreferrer">
                  Distributor: {shortAddress(distributorAddress, 6, 4)} ↗
                </a>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => copyAddress(distributorAddress, 'Distributor address')}
                >
                  Copy
                </Button>
              </div>
            )}
          </div>
          <div className="footer-links">
            <a href={APP_CONFIG.faucetUrl} target="_blank" rel="noreferrer">
              Sepolia Faucet
            </a>
            <Link to="/owner">Owner Panel</Link>
            <Link to="/tap">Tap to Earn</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
