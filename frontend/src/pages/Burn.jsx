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

export default function Burn() {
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

  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [txState, setTxState] = useState(null);
  const [txMessage, setTxMessage] = useState('');
  const [txHash, setTxHash] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmState, setConfirmState] = useState({ open: false, details: {} });

  useEffect(() => {
    document.title = `Burn | ${tokenInfo.name} (${tokenInfo.symbol})`;
  }, [tokenInfo.name, tokenInfo.symbol]);

  const validate = () => {
    if (!amount || Number(amount) <= 0) {
      setError('Enter an amount greater than 0.');
      return false;
    }
    try {
      const parsed = ethers.parseUnits(amount, decimals);
      if (parsed > BigInt(balanceRaw || '0')) {
        setError(`Insufficient balance (available: ${balance} ${tokenInfo.symbol}).`);
        return false;
      }
    } catch {
      setError('Invalid token amount format.');
      return false;
    }
    setError('');
    return true;
  };

  const handleMax = () => {
    try {
      setAmount(ethers.formatUnits(BigInt(balanceRaw || '0'), decimals));
      setError('');
    } catch {
      setAmount('0');
    }
  };

  const handleBurn = async (e) => {
    e.preventDefault();
    if (!isDeployed || !contract) {
      toast.error('ShahzaibToken contract is not deployed to Sepolia yet.');
      return;
    }
    if (isSubmitting || !validate()) return;
    if (!hasFunction('burn')) {
      toast.error('burn() not available in contract ABI.');
      return;
    }

    const parsed = ethers.parseUnits(amount, decimals);
    const estimatedGas = contract
      ? await estimateGasDisplay(() => contract.burn.estimateGas(parsed))
      : 'Calculated in MetaMask';

    setConfirmState({
      open: true,
      details: {
        action: `Burn ${tokenInfo.symbol}`,
        amount: `${amount} ${tokenInfo.symbol}`,
        recipient: '0x0000...0000 (Burn Address)',
        estimatedGas,
        note: 'Burned tokens are permanently destroyed and cannot be recovered.',
      },
    });
  };

  const executeBurn = async () => {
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
      setTxMessage('Please confirm the burn transaction in MetaMask...');
      const parsed = ethers.parseUnits(amount, decimals);
      const tx = await contract.burn(parsed);

      setTxState('pending');
      setTxHash(tx.hash);
      setTxMessage('Burn transaction submitted. Waiting for confirmation...');
      const receipt = await tx.wait();

      if (receipt?.status === 1) {
        setTxState('confirmed');
        setTxMessage(`Permanently burned ${amount} ${tokenInfo.symbol}!`);
        recordTx({ action: 'Burn', amount, hash: receipt.hash, status: 'confirmed' });
        toast.success(`Burned ${amount} ${tokenInfo.symbol}`);
        setAmount('');
        await refreshData();
      } else {
        setTxState('failed');
        setTxMessage('Burn transaction reverted.');
        toast.error('Burn reverted');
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
        <h1 className="page-title">Burn {tokenInfo.symbol}</h1>
        <p className="page-subtitle">
          Permanently remove {tokenInfo.name} tokens from circulation, reducing total supply.
        </p>
      </div>

      {!isConnected ? (
        <EmptyState
          title="Connect Wallet to Burn"
          description={`Connect your MetaMask wallet to burn your ${tokenInfo.symbol} tokens.`}
        />
      ) : (
        <Card
          title="Burn Tokens"
          headerRight={
            <span style={{ fontSize: '0.85rem', color: 'var(--accent-gold)' }}>
              Balance: {balance} {tokenInfo.symbol}
            </span>
          }
        >
          <form onSubmit={handleBurn} noValidate>
            <Input
              label={`Amount to Burn (${tokenInfo.symbol})`}
              type="number"
              step="any"
              min="0"
              placeholder="0.0"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                if (error) setError('');
              }}
              onMax={handleMax}
              error={error}
              helper="Warning: Burned tokens cannot be recovered."
            />
            <Button type="submit" variant="danger" loading={isSubmitting} style={{ width: '100%' }}>
              {isSubmitting ? 'Burning...' : `Burn ${tokenInfo.symbol}`}
            </Button>
          </form>

          <TxStatusBanner state={txState} message={txMessage} txHash={txHash} />
        </Card>
      )}

      <TxConfirmModal
        open={confirmState.open}
        title="Confirm Token Burn"
        details={confirmState.details}
        isSubmitting={isSubmitting}
        onCancel={() => setConfirmState({ open: false, details: {} })}
        onConfirm={executeBurn}
      />
    </div>
  );
}
