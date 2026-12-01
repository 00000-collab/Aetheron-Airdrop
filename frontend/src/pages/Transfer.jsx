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

export default function Transfer() {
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

  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [errors, setErrors] = useState({});
  const [txState, setTxState] = useState(null);
  const [txMessage, setTxMessage] = useState('');
  const [txHash, setTxHash] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmState, setConfirmState] = useState({ open: false, details: {} });

  useEffect(() => {
    document.title = `Transfer | ${tokenInfo.name} (${tokenInfo.symbol})`;
  }, [tokenInfo.name, tokenInfo.symbol]);

  const validate = () => {
    const next = {};
    if (!ethers.isAddress(to.trim())) {
      next.to = 'Enter a valid Ethereum recipient address.';
    }
    if (!amount || Number(amount) <= 0) {
      next.amount = 'Enter an amount greater than 0.';
    } else {
      try {
        const parsed = ethers.parseUnits(amount, decimals);
        if (parsed > BigInt(balanceRaw || '0')) {
          next.amount = `Insufficient balance (available: ${balance} ${tokenInfo.symbol}).`;
        }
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

  const handleTransfer = async (e) => {
    e.preventDefault();
    if (!isDeployed || !contract) {
      toast.error('ShahzaibToken contract is not deployed to Sepolia yet.');
      return;
    }
    if (isSubmitting || !validate()) return;
    if (!hasFunction('transfer')) {
      toast.error('transfer() not available in contract ABI.');
      return;
    }

    const parsed = ethers.parseUnits(amount, decimals);
    const estimatedGas = contract
      ? await estimateGasDisplay(() => contract.transfer.estimateGas(to.trim(), parsed))
      : 'Calculated in MetaMask';

    setConfirmState({
      open: true,
      details: {
        action: `Transfer ${tokenInfo.symbol}`,
        amount: `${amount} ${tokenInfo.symbol}`,
        recipient: to.trim(),
        estimatedGas,
      },
    });
  };

  const executeTransfer = async () => {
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
      setTxMessage('Please confirm the transfer in MetaMask...');
      const parsed = ethers.parseUnits(amount, decimals);
      const tx = await contract.transfer(to.trim(), parsed);

      setTxState('pending');
      setTxHash(tx.hash);
      setTxMessage('Transfer submitted to the network. Waiting for confirmation...');
      const receipt = await tx.wait();

      if (receipt?.status === 1) {
        setTxState('confirmed');
        setTxMessage(`Successfully transferred ${amount} ${tokenInfo.symbol}!`);
        recordTx({ action: 'Transfer', amount, hash: receipt.hash, status: 'confirmed' });
        toast.success(`Transferred ${amount} ${tokenInfo.symbol}`);
        setAmount('');
        await refreshData();
      } else {
        setTxState('failed');
        setTxMessage('Transaction reverted on-chain.');
        toast.error('Transfer reverted');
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
        <h1 className="page-title">Transfer {tokenInfo.symbol}</h1>
        <p className="page-subtitle">Send {tokenInfo.name} tokens directly to another wallet.</p>
      </div>

      {!isConnected ? (
        <EmptyState
          title="Connect Wallet to Transfer"
          description={`Connect your MetaMask wallet to send ${tokenInfo.symbol} tokens.`}
        />
      ) : (
        <Card
          title="Send Tokens"
          headerRight={
            <span style={{ fontSize: '0.85rem', color: 'var(--accent-gold)' }}>
              Balance: {balance} {tokenInfo.symbol}
            </span>
          }
        >
          <form onSubmit={handleTransfer} noValidate>
            <Input
              label="Recipient Address"
              placeholder="0x..."
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                if (errors.to) setErrors((p) => ({ ...p, to: undefined }));
              }}
              error={errors.to}
            />
            <Input
              label={`Amount (${tokenInfo.symbol})`}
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
              helper={`Available: ${balance} ${tokenInfo.symbol}`}
            />
            <Button type="submit" loading={isSubmitting} style={{ width: '100%' }}>
              {isSubmitting ? 'Processing Transfer...' : `Send ${tokenInfo.symbol}`}
            </Button>
          </form>

          <TxStatusBanner state={txState} message={txMessage} txHash={txHash} />
        </Card>
      )}

      <TxConfirmModal
        open={confirmState.open}
        title="Confirm Transfer"
        details={confirmState.details}
        isSubmitting={isSubmitting}
        onCancel={() => setConfirmState({ open: false, details: {} })}
        onConfirm={executeTransfer}
      />
    </div>
  );
}
