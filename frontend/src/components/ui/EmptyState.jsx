import { useWallet } from '../../context/WalletContext';
import { useToast } from '../../context/ToastContext';
import { parseTxError } from '../../utils/format';
import Button from './Button';
import Card from './Card';

export default function EmptyState({
  icon = '🔗',
  title = 'Connect Your Wallet',
  description = 'Connect MetaMask to interact with the token contract on this page.',
  actionLabel,
  onAction,
}) {
  const { hasMetaMask, isConnecting, connectWallet } = useWallet();
  const toast = useToast();

  const handleConnect = async () => {
    try {
      await connectWallet();
      toast.success('Wallet connected');
    } catch (e) {
      toast.error(parseTxError(e));
    }
  };

  return (
    <Card>
      <div className="empty-state">
        <div className="empty-state-icon" aria-hidden="true">
          {icon}
        </div>
        <h3 className="empty-state-title">{title}</h3>
        <p className="empty-state-desc">{description}</p>
        {onAction ? (
          <Button onClick={onAction}>{actionLabel || 'Continue'}</Button>
        ) : !hasMetaMask ? (
          <a
            href="https://metamask.io/download/"
            target="_blank"
            rel="noreferrer"
            className="ui-btn ui-btn-gold"
          >
            Install MetaMask
          </a>
        ) : (
          <Button onClick={handleConnect} loading={isConnecting}>
            Connect MetaMask
          </Button>
        )}
      </div>
    </Card>
  );
}
