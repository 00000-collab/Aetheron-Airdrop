import { useState } from 'react';
import { useWallet } from '../context/WalletContext';
import useAuth from './useAuth';
import api from '../services/api';
import { parseTxError } from '../utils/format';

export default function useAirdrop() {
  const {
    account,
    distributorAddress,
    distributorContract,
    isWrongNetwork,
    switchNetwork,
    refreshData,
    recordTx,
  } = useWallet();

  const isDeployed = Boolean(distributorAddress && distributorContract);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [txState, setTxState] = useState(null);
  const [txStatus, setTxStatus] = useState('');
  const [txHash, setTxHash] = useState('');

  const claim = async (onSuccess) => {
    if (!distributorAddress || !distributorContract) {
      setTxState('failed');
      setTxStatus('AirdropDistributor contract is not deployed yet.');
      return;
    }
    if (!account) {
      setTxState('failed');
      setTxStatus('Please connect MetaMask first.');
      return;
    }
    if (isSubmitting) return;

    setIsSubmitting(true);
    setTxHash('');
    try {
      if (isWrongNetwork) {
        setTxState('waiting');
        setTxStatus('Switching MetaMask to Sepolia Testnet...');
        await switchNetwork();
      }

      setTxState('waiting');
      setTxStatus('Requesting EIP-712 claim signature from backend...');
      const jwt = await useAuth.getOrSignIn(account);
      const sigData = await api.requestClaimSignature(jwt);

      setTxState('waiting');
      setTxStatus(`Confirm claiming ${sigData.amountSht} SHT in MetaMask...`);
      const tx = await distributorContract.claim(
        BigInt(sigData.amountWei),
        BigInt(sigData.nonce),
        BigInt(sigData.deadline),
        sigData.signature
      );

      setTxState('pending');
      setTxHash(tx.hash);
      setTxStatus(`Claim submitted (${tx.hash.slice(0, 10)}...). Waiting for Sepolia confirmation...`);
      const receipt = await tx.wait();

      if (receipt?.status === 1) {
        await api.confirmClaim(jwt, receipt.hash).catch(() => {});
        setTxState('confirmed');
        setTxStatus(`Successfully claimed ${sigData.amountSht} SHT on-chain!`);
        recordTx({
          action: 'Airdrop Claim',
          amount: sigData.amountSht,
          hash: receipt.hash,
          status: 'confirmed',
        });
        await refreshData();
        if (onSuccess) await onSuccess();
      } else {
        setTxState('failed');
        setTxStatus('Claim transaction reverted.');
      }
    } catch (e) {
      setTxState('failed');
      setTxStatus(parseTxError(e));
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    isDeployed,
    distributorAddress,
    isSubmitting,
    txState,
    txStatus,
    txHash,
    claim,
  };
}
