import { useState, useEffect } from 'react';
import { ethers } from 'ethers';
import { useWallet } from '../context/WalletContext';
import { useToast } from '../context/ToastContext';
import api from '../services/api';
import { parseTxError, formatTokenAmount, estimateGasDisplay } from '../utils/format';
import Card from '../components/ui/Card';
import Input from '../components/ui/Input';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import TxStatusBanner from '../components/ui/TxStatusBanner';
import TxConfirmModal from '../components/ui/TxConfirmModal';

export default function TransferFrom() {
  const {
    account,
    isConnected,
    isDeployed,
    isWrongNetwork,
    switchNetwork,
    contract,
    decimals,
    tokenInfo,
    hasFunction,
    refreshData,
    recordTx,
  } = useWallet();
  const toast = useToast();

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [allowanceRaw, setAllowanceRaw] = useState(null);
  const [errors, setErrors] = useState({});
  const [txState, setTxState] = useState(null);
  const [txMessage, setTxMessage] = useState('');
  const [txHash, setTxHash] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmState, setConfirmState] = useState({ open: false, details: {} });

  useEffect(() => {
    document.title = `Transfer From | ${tokenInfo.name} (${tokenInfo.symbol})`;
  }, [tokenInfo.name, tokenInfo.symbol]);

  // Fetch allowance whenever `from` is a valid address and user is connected
  useEffect(() => {
    if (!account || !ethers.isAddress(from.trim())) {
      setAllowanceRaw(null);
      return;
    }
    let cancelled = false;
    api
      .getAllowance(from.trim(), account)
      .then((res) => {
        if (!cancelled) setAllowanceRaw(res.allowance ?? '0');
      })
      .catch(() => {
        if (!cancelled) setAllowanceRaw(null);
      });
    return () => {
      cancelled = true;
    };
  }, [from, account]);

  const validate = () => {
    const next = {};
    if (!ethers.isAddress(from.trim())) next.from = 'Enter a valid source (From) address.';
    if (!ethers.isAddress(to.trim())) next.to = 'Enter a valid destination (To) address.';
    if (!amount || Number(amount) <= 0) {
      next.amount = 'Enter an amount greater than 0.';
    } else {
      try {
        const parsed = ethers.parseUnits(amount, decimals);
        if (allowanceRaw !== null && parsed > BigInt(allowanceRaw)) {
          next.amount = `Exceeds allowance (${formatTokenAmount(allowanceRaw, decimals)} ${tokenInfo.symbol}).`;
        }
      } catch {
        next.amount = 'Invalid token amount format.';
      }
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleMax = () => {
    if (allowanceRaw === null) return;
    try {
      setAmount(ethers.formatUnits(BigInt(allowanceRaw), decimals));
      setErrors((e) => ({ ...e, amount: undefined }));
    } catch {
      setAmount('0');
    }
  };

  const handleTransferFrom = async (e) => {
    e.preventDefault();
    if (!isDeployed || !contract) {
      toast.error('ShahzaibToken contract is not deployed to Sepolia yet.');
      return;
    }
    if (isSubmitting || !validate()) return;
    if (!hasFunction('transferFrom')) {
      toast.error('transferFrom() not available in contract ABI.');
      return;
    }

    const parsed = ethers.parseUnits(amount, decimals);
    const estimatedGas = contract
      ? await estimateGasDisplay(() => contract.transferFrom.estimateGas(from.trim(), to.trim(), parsed))
      : 'Calculated in MetaMask';

    setConfirmState({
      open: true,
      details: {
        action: `TransferFrom ${tokenInfo.symbol}`,
        amount: `${amount} ${tokenInfo.symbol}`,
        recipient: to.trim(),
        estimatedGas,
        note: `Spending from ${from.trim().slice(0, 8)}...${from.trim().slice(-4)}`,
      },
    });
  };

  const executeTransferFrom = async () => {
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
      setTxMessage('Please confirm transferFrom in MetaMask...');
      const parsed = ethers.parseUnits(amount, decimals);
      const tx = await contract.transferFrom(from.trim(), to.trim(), parsed);

      setTxState('pending');
      setTxHash(tx.hash);
      setTxMessage('Transaction submitted. Waiting for confirmation...');
      const receipt = await tx.wait();

      if (receipt?.status === 1) {
        setTxState('confirmed');
        setTxMessage(`Transferred ${amount} ${tokenInfo.symbol} from ${from.slice(0, 8)}...!`);
        recordTx({ action: 'TransferFrom', amount, hash: receipt.hash, status: 'confirmed' });
        toast.success(`TransferFrom confirmed (${amount} ${tokenInfo.symbol})`);
        setAmount('');
        await refreshData();
      } else {
        setTxState('failed');
        setTxMessage('Transaction reverted on-chain.');
        toast.error('Transaction reverted');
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
        <h1 className="page-title">Transfer From</h1>
        <p className="page-subtitle">
          Spend tokens from another wallet using an approved {tokenInfo.symbol} allowance.
        </p>
      </div>

      {!isConnected ? (
        <EmptyState
          title="Connect Wallet for TransferFrom"
          description="Connect your MetaMask wallet to execute delegated token transfers."
        />
      ) : (
        <Card title="Delegated Transfer">
          <form onSubmit={handleTransferFrom} noValidate>
            <Input
              label="From Address (Token Owner)"
              placeholder="0x..."
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                if (errors.from) setErrors((p) => ({ ...p, from: undefined }));
              }}
              error={errors.from}
              helper={
                allowanceRaw !== null
                  ? `Approved allowance for your wallet: ${formatTokenAmount(allowanceRaw, decimals)} ${tokenInfo.symbol}`
                  : undefined
              }
            />
            <Input
              label="To Address (Recipient)"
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
              onMax={allowanceRaw !== null ? handleMax : undefined}
              error={errors.amount}
            />
            <Button type="submit" loading={isSubmitting} style={{ width: '100%' }}>
              {isSubmitting ? 'Submitting...' : `Execute TransferFrom`}
            </Button>
          </form>

          <TxStatusBanner state={txState} message={txMessage} txHash={txHash} />
        </Card>
      )}

      <TxConfirmModal
        open={confirmState.open}
        title="Confirm Delegated Transfer"
        details={confirmState.details}
        isSubmitting={isSubmitting}
        onCancel={() => setConfirmState({ open: false, details: {} })}
        onConfirm={executeTransferFrom}
      />
    </div>
  );
}
