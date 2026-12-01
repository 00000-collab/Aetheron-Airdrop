import Modal from './Modal';
import Button from './Button';
import { shortAddress } from '../../utils/format';

/**
 * Confirmation modal shown before every write transaction so the user can review
 * action, amount, recipient, and estimated gas before MetaMask opens.
 */
export default function TxConfirmModal({
  open,
  title = 'Confirm Transaction',
  details = {},
  onConfirm,
  onCancel,
  isSubmitting = false,
}) {
  const { action, amount, recipient, estimatedGas, note } = details;

  return (
    <Modal open={open} title={title} onClose={isSubmitting ? undefined : onCancel}>
      <div className="tx-confirm-body">
        {action && (
          <div className="tx-confirm-row">
            <span className="tx-confirm-label">Action</span>
            <strong className="tx-confirm-value">{action}</strong>
          </div>
        )}
        {amount !== undefined && amount !== null && amount !== '' && (
          <div className="tx-confirm-row">
            <span className="tx-confirm-label">Amount</span>
            <strong className="tx-confirm-value">{amount}</strong>
          </div>
        )}
        {recipient && (
          <div className="tx-confirm-row">
            <span className="tx-confirm-label">Recipient</span>
            <code className="tx-confirm-value" title={recipient}>
              {recipient.startsWith('0x') && recipient.length === 42
                ? shortAddress(recipient, 8, 6)
                : recipient}
            </code>
          </div>
        )}
        <div className="tx-confirm-row">
          <span className="tx-confirm-label">Estimated Gas</span>
          <span className="tx-confirm-value">{estimatedGas || 'Estimating...'}</span>
        </div>
        {note && <p className="tx-confirm-note">{note}</p>}
      </div>

      <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '1.25rem' }}>
        <Button variant="secondary" disabled={isSubmitting} onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" loading={isSubmitting} onClick={onConfirm}>
          Confirm in Wallet
        </Button>
      </div>
    </Modal>
  );
}
