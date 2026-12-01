import { useState, useRef, useEffect } from 'react';
import { useWallet } from '../context/WalletContext';
import { useToast } from '../context/ToastContext';
import { shortAddress, etherscanAddressUrl, parseTxError } from '../utils/format';
import Badge from './ui/Badge';
import Button from './ui/Button';

export default function WalletDropdown() {
  const {
    account,
    balance,
    ethBalance,
    chainId,
    tokenInfo,
    isWrongNetwork,
    switchWallet,
    disconnectWallet,
  } = useWallet();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEscape = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const handleCopy = async () => {
    if (!account) return;
    try {
      await navigator.clipboard.writeText(account);
      toast.info('Wallet address copied');
    } catch {
      toast.error('Failed to copy address');
    }
  };

  const handleSwitchWallet = async () => {
    setBusy(true);
    try {
      await switchWallet();
      setOpen(false);
      toast.success('Wallet switched');
    } catch (err) {
      toast.error(parseTxError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    try {
      await disconnectWallet();
      setOpen(false);
      toast.info('Wallet disconnected');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="wallet-dropdown-root" ref={rootRef}>
      <button
        type="button"
        className="wallet-chip wallet-chip-trigger"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Wallet menu"
      >
        <Badge variant={isWrongNetwork ? 'danger' : 'success'} dot>
          {isWrongNetwork ? `Chain ${chainId}` : 'Sepolia'}
        </Badge>
        <span className="wallet-balance">
          {ethBalance} ETH · {balance} {tokenInfo.symbol}
        </span>
        <span className="wallet-addr-label">{shortAddress(account)}</span>
        <span className="wallet-caret" aria-hidden="true">
          {open ? '▴' : '▾'}
        </span>
      </button>

      {open && (
        <div className="wallet-popover" role="menu" aria-label="Wallet details">
          <div className="wallet-popover-header">
            <span className="wallet-popover-addr">{shortAddress(account, 8, 6)}</span>
            <Badge variant={isWrongNetwork ? 'danger' : 'success'} dot>
              {isWrongNetwork ? `Chain ${chainId}` : 'Sepolia'}
            </Badge>
          </div>

          <div className="wallet-popover-balances">
            <div className="wallet-popover-bal-row">
              <span>ETH Balance</span>
              <strong>{ethBalance} ETH</strong>
            </div>
            <div className="wallet-popover-bal-row">
              <span>{tokenInfo.symbol} Balance</span>
              <strong>
                {balance} {tokenInfo.symbol}
              </strong>
            </div>
          </div>

          <div className="wallet-popover-actions">
            <Button variant="secondary" size="sm" onClick={handleCopy}>
              Copy Address
            </Button>
            <a
              href={etherscanAddressUrl(account)}
              target="_blank"
              rel="noreferrer"
              className="ui-btn ui-btn-secondary ui-btn-sm"
              style={{ textAlign: 'center' }}
            >
              View on Etherscan ↗
            </a>
            <Button
              variant="secondary"
              size="sm"
              loading={busy}
              onClick={handleSwitchWallet}
            >
              Switch Wallet
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={busy}
              onClick={handleDisconnect}
            >
              Disconnect
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
