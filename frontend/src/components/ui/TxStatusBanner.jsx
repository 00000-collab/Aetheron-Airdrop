export default function TxStatusBanner({ state, message, txHash }) {
  if (!state || !message) return null;

  const labels = {
    waiting: 'Waiting for wallet confirmation...',
    pending: 'Transaction Pending',
    confirmed: 'Transaction Confirmed',
    failed: 'Transaction Failed',
  };

  return (
    <div className={`tx-banner ${state}`} role="status" aria-live="polite">
      <strong>{labels[state] || 'Status'}</strong>
      <span>{message}</span>
      {txHash && (
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem', opacity: 0.9 }}>
          Tx Hash: {txHash}
        </span>
      )}
    </div>
  );
}
