import { useState, useEffect } from 'react';
import { ethers } from 'ethers';
import { useWallet } from '../context/WalletContext';
import { useToast } from '../context/ToastContext';
import { parseTxError, estimateGasDisplay } from '../utils/format';
import Card from '../components/ui/Card';
import Input from '../components/ui/Input';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import TxStatusBanner from '../components/ui/TxStatusBanner';
import TxConfirmModal from '../components/ui/TxConfirmModal';

export default function Approve() {
  const {
    isConnected,
    isDeployed,
    isWrongNetwork,
    switchNetwork,
    contract,
    balance,
    balanceRaw,
    decimals,
    tokenInfo,
    hasFunction,
    refreshData,
    recordTx,
  } = useWallet();
  const toast = useToast();

  const [spender, setSpender] = useState('');
  const [amount, setAmount] = useState('');
  const [errors, setErrors] = useState({});
  const [txState, setTxState] = useState(null);
  const [txMessage, setTxMessage] = useState('');
  const [txHash, setTxHash] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmState, setConfirmState] = useState({ open: false, details: {} });

  useEffect(() => {
    document.title = `Approve | ${tokenInfo.name} (${tokenInfo.symbol})`;
  }, [tokenInfo.name, tokenInfo.symbol]);

  const validate = () => {
    const next = {};
    if (!ethers.isAddress(spender.trim())) {
      next.spender = 'Enter a valid spender address.';
    }
    if (!amount || Number(amount) <= 0) {
      next.amount = 'Enter an allowance amount greater than 0.';
    } else {
      try {
        ethers.parseUnits(amount, decimals);
      } catch {
        next.amount = 'Invalid token amount format.';
      }
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleMax = () => {
    try {
      setAmount(ethers.formatUnits(BigInt(balanceRaw || '0'), decimals));
      setErrors((e) => ({ ...e, amount: undefined }));
    } catch {
      setAmount('0');
    }
  };

  const handleApprove = async (e) => {
    e.preventDefault();
    if (!isDeployed || !contract) {
      toast.error('ShahzaibToken contract is not deployed to Sepolia yet.');
      return;
    }
    if (isSubmitting || !validate()) return;
    if (!hasFunction('approve')) {
      toast.error('approve() not available in contract ABI.');
      return;
    }

    const parsed = ethers.parseUnits(amount, decimals);
    const estimatedGas = contract
      ? await estimateGasDisplay(() => contract.approve.estimateGas(spender.trim(), parsed))
      : 'Calculated in MetaMask';

    setConfirmState({
      open: true,
      details: {
        action: `Approve ${tokenInfo.symbol} Allowance`,
        amount: `${amount} ${tokenInfo.symbol}`,
        recipient: spender.trim(),
        estimatedGas,
      },
    });
  };

  const executeApprove = async () => {
    setConfirmState({ open: false, details: {} });
    setIsSubmitting(true);
    setTxHash('');
    try {
      if (isWrongNetwork) {
        setTxState('waiting');
        setTxMessage('Switching to target network...');
        await switchNetwork();
      }
      setTxState('waiting');
      setTxMessage('Please confirm the approval in MetaMask...');
      const parsed = ethers.parseUnits(amount, decimals);
      const tx = await contract.approve(spender.trim(), parsed);

      setTxState('pending');
      setTxHash(tx.hash);
      setTxMessage('Approval submitted. Waiting for confirmation...');
      const receipt = await tx.wait();

      if (receipt?.status === 1) {
        setTxState('confirmed');
        setTxMessage(`Approved ${amount} ${tokenInfo.symbol} for spender!`);
        recordTx({ action: 'Approve', amount, hash: receipt.hash, status: 'confirmed' });
        toast.success(`Approved ${amount} ${tokenInfo.symbol}`);
        await refreshData();
      } else {
        setTxState('failed');
        setTxMessage('Transaction reverted on-chain.');
        toast.error('Approve reverted');
      }
    } catch (err) {
      const msg = parseTxError(err);
      setTxState('failed');
      setTxMessage(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="form-container">
      <div className="page-header">
        <h1 className="page-title">Approve {tokenInfo.symbol}</h1>
        <p className="page-subtitle">
          Authorize a spender address or smart contract to transfer tokens on your behalf.
        </p>
      </div>

      {!isConnected ? (
        <EmptyState
          title="Connect Wallet to Approve"
          description={`Connect your MetaMask wallet to grant ${tokenInfo.symbol} spending allowances.`}
        />
      ) : (
        <Card
          title="Set Allowance"
          headerRight={
            <span style={{ fontSize: '0.85rem', color: 'var(--accent-gold)' }}>
              Balance: {balance} {tokenInfo.symbol}
            </span>
          }
        >
          <form onSubmit={handleApprove} noValidate>
            <Input
              label="Spender Address"
              placeholder="0x..."
              value={spender}
              onChange={(e) => {
                setSpender(e.target.value);
                if (errors.spender) setErrors((p) => ({ ...p, spender: undefined }));
              }}
              error={errors.spender}
            />
            <Input
              label={`Allowance Amount (${tokenInfo.symbol})`}
              type="number"
              step="any"
              min="0"
              placeholder="0.0"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                if (errors.amount) setErrors((p) => ({ ...p, amount: undefined }));
              }}
              onMax={handleMax}
              error={errors.amount}
              helper={`Click MAX to approve your full current balance (${balance} ${tokenInfo.symbol}).`}
            />
            <Button type="submit" loading={isSubmitting} style={{ width: '100%' }}>
              {isSubmitting ? 'Submitting Approval...' : `Approve ${tokenInfo.symbol}`}
            </Button>
          </form>

          <TxStatusBanner state={txState} message={txMessage} txHash={txHash} />
        </Card>
      )}

      <TxConfirmModal
        open={confirmState.open}
        title="Confirm Approval"
        details={confirmState.details}
        isSubmitting={isSubmitting}
        onCancel={() => setConfirmState({ open: false, details: {} })}
        onConfirm={executeApprove}
      />
    </div>
  );
}
