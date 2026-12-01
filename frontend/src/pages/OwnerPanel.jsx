import { useState, useEffect } from 'react';
import { ethers } from 'ethers';
import { useWallet } from '../context/WalletContext';
import { useToast } from '../context/ToastContext';
import { parseTxError, formatTokenAmount, shortAddress, estimateGasDisplay } from '../utils/format';
import Card from '../components/ui/Card';
import Input from '../components/ui/Input';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import EmptyState from '../components/ui/EmptyState';
import TxStatusBanner from '../components/ui/TxStatusBanner';
import TxConfirmModal from '../components/ui/TxConfirmModal';
import ReviewQueue from '../components/ReviewQueue';

export default function OwnerPanel() {
  const {
    account,
    isConnected,
    isDeployed,
    isOwner,
    isWrongNetwork,
    switchNetwork,
    contract,
    distributorContract,
    distributorAddress,
    decimals,
    tokenInfo,
    hasFunction,
    refreshData,
    recordTx,
  } = useWallet();
  const toast = useToast();

  const [mintTo, setMintTo] = useState('');
  const [mintAmount, setMintAmount] = useState('');
  const [fundAmount, setFundAmount] = useState('');
  const [newSigner, setNewSigner] = useState('');
  const [windowHours, setWindowHours] = useState('720');
  const [mintError, setMintError] = useState('');

  const [txState, setTxState] = useState(null);
  const [txMessage, setTxMessage] = useState('');
  const [txHash, setTxHash] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [confirmModal, setConfirmModal] = useState({
    open: false,
    title: '',
    details: {},
    onConfirm: null,
  });

  useEffect(() => {
    document.title = `Owner Panel | ${tokenInfo.name} (${tokenInfo.symbol})`;
  }, [tokenInfo.name, tokenInfo.symbol]);

  useEffect(() => {
    if (account && !mintTo) setMintTo(account);
  }, [account, mintTo]);

  const currentSupplyTokens = Number(ethers.formatUnits(BigInt(tokenInfo.totalSupply || '0'), decimals));
  const maxSupplyTokens = Number(ethers.formatUnits(BigInt(tokenInfo.maxSupply || '0'), decimals)) || 1000000;
  const remainingMintable = Math.max(0, maxSupplyTokens - currentSupplyTokens);

  const runOwnerTx = async (label, txBuilder, onSuccessMsg) => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setTxHash('');
    try {
      if (isWrongNetwork) {
        setTxState('waiting');
        setTxMessage('Switching MetaMask to Sepolia...');
        await switchNetwork();
      }
      setTxState('waiting');
      setTxMessage(`Confirm ${label} in MetaMask...`);
      const tx = await txBuilder();

      setTxState('pending');
      setTxHash(tx.hash);
      setTxMessage(`${label} submitted. Waiting for Sepolia confirmation...`);
      const receipt = await tx.wait();

      if (receipt?.status === 1) {
        setTxState('confirmed');
        setTxMessage(onSuccessMsg);
        recordTx({ action: label, amount: '-', hash: receipt.hash, status: 'confirmed' });
        toast.success(onSuccessMsg);
        await refreshData();
      } else {
        setTxState('failed');
        setTxMessage(`${label} transaction reverted.`);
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

  const handleMint = async (e) => {
    e.preventDefault();
    if (!isDeployed || !contract) {
      setMintError('ShahzaibToken contract is not deployed to Sepolia yet. Deploy the contract first.');
      toast.error('Contract not deployed on Sepolia yet.');
      return;
    }
    const target = (mintTo || account || '').trim();
    if (!ethers.isAddress(target)) {
      setMintError('Enter a valid recipient address.');
      return;
    }
    if (!mintAmount || Number(mintAmount) <= 0) {
      setMintError('Enter a positive amount to mint.');
      return;
    }
    if (Number(mintAmount) > remainingMintable) {
      setMintError(`Exceeds remaining cap (${remainingMintable.toLocaleString()} ${tokenInfo.symbol}).`);
      return;
    }
    setMintError('');

    const parsed = ethers.parseUnits(mintAmount, decimals);
    const estimatedGas = contract
      ? await estimateGasDisplay(() => contract.mint.estimateGas(target, parsed))
      : 'Calculated in MetaMask';

    setConfirmModal({
      open: true,
      title: `Confirm Mint ${tokenInfo.symbol}`,
      details: {
        action: `Mint ${tokenInfo.symbol}`,
        amount: `${mintAmount} ${tokenInfo.symbol}`,
        recipient: target,
        estimatedGas,
      },
      onConfirm: async () => {
        await runOwnerTx(
          'Mint Tokens',
          () => contract.mint(target, parsed),
          `Minted ${mintAmount} ${tokenInfo.symbol} to ${shortAddress(target)}!`
        );
        setMintAmount('');
      },
    });
  };

  const askConfirm = (title, details, onConfirm) => {
    setConfirmModal({ open: true, title, details, onConfirm });
  };

  return (
    <div className="form-container">
      <div className="page-header">
        <h1 className="page-title">Owner Panel</h1>
        <p className="page-subtitle">
          Admin controls for {tokenInfo.name} ({tokenInfo.symbol}) and AirdropDistributor on Sepolia.
        </p>
      </div>

      {!isConnected ? (
        <EmptyState
          icon="🔐"
          title="Connect Your Wallet"
          description="Connect your MetaMask wallet to verify whether you are the contract owner."
        />
      ) : !isOwner ? (
        <Card title="Access Restricted">
          <p style={{ color: 'var(--text-secondary)', marginBottom: '0.75rem' }}>
            You are not the contract owner. Only the owner wallet can mint SHT, pause transfers, or manage the distributor.
          </p>
          <div style={{ fontSize: '0.85rem', fontFamily: 'var(--font-mono)', display: 'grid', gap: '0.35rem' }}>
            <div>Connected: {shortAddress(account, 10, 8)}</div>
            <div>Contract Owner: {tokenInfo.owner ? shortAddress(tokenInfo.owner, 10, 8) : 'Not deployed yet'}</div>
          </div>
        </Card>
      ) : (
        <div style={{ display: 'grid', gap: '1.25rem' }}>
          <ReviewQueue account={account} />
          {!isDeployed && (
            <Card
              title="Contracts Not Deployed Yet"
              headerRight={<Badge variant="warning" dot>Pending Sepolia Deploy</Badge>}
            >
              <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.9rem' }}>
                You are recognized as the configured Admin/Owner (<code>{shortAddress(account, 8, 6)}</code>).
                On-chain actions (Mint, Pause, Distributor) will become active once <code>ShahzaibToken</code> and{' '}
                <code>AirdropDistributor</code> are deployed to Sepolia and configured in <code>.env</code> /{' '}
                <code>shared/deployments.json</code>.
              </p>
            </Card>
          )}
          <Card
            title="Mint Test Tokens (SHT)"
            headerRight={<Badge variant="success" dot>Owner Verified</Badge>}
          >
            <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginTop: 0 }}>
              Supply: <strong>{formatTokenAmount(tokenInfo.totalSupply, decimals)}</strong> /{' '}
              <strong>{maxSupplyTokens.toLocaleString()} {tokenInfo.symbol}</strong>
            </p>
            <form onSubmit={handleMint} noValidate>
              <Input
                label="Recipient Address"
                placeholder="0x..."
                value={mintTo}
                onChange={(e) => setMintTo(e.target.value)}
              />
              <Input
                label={`Amount to Mint (${tokenInfo.symbol})`}
                type="number"
                step="any"
                min="0"
                placeholder="e.g. 1000"
                value={mintAmount}
                onChange={(e) => {
                  setMintAmount(e.target.value);
                  if (mintError) setMintError('');
                }}
                error={mintError}
                helper={`Remaining mintable cap: ${remainingMintable.toLocaleString()} ${tokenInfo.symbol}.`}
              />
              <Button type="submit" variant="gold" loading={isSubmitting} disabled={!isDeployed || !contract} style={{ width: '100%' }}>
                Mint {tokenInfo.symbol}
              </Button>
            </form>
          </Card>

          <Card
            title="Token Pause Controls"
            headerRight={
              <Badge variant={tokenInfo.paused ? 'danger' : 'success'} dot>
                {tokenInfo.paused ? 'Paused' : 'Active'}
              </Badge>
            }
          >
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              {hasFunction('pause') && (
                <Button
                  variant="danger"
                  disabled={!isDeployed || !contract || isSubmitting || tokenInfo.paused}
                  onClick={() =>
                    askConfirm(
                      'Pause Token Contract',
                      {
                        action: 'Pause Token',
                        estimatedGas: 'Calculated in MetaMask',
                        note: 'Pausing will halt all SHT transfers, mints, and burns until unpaused.',
                      },
                      () => runOwnerTx('Pause Token', () => contract.pause(), 'Token contract paused!')
                    )
                  }
                >
                  Pause Token
                </Button>
              )}
              {hasFunction('unpause') && (
                <Button
                  variant="primary"
                  disabled={!isDeployed || !contract || isSubmitting || !tokenInfo.paused}
                  onClick={() =>
                    askConfirm(
                      'Unpause Token Contract',
                      {
                        action: 'Unpause Token',
                        estimatedGas: 'Calculated in MetaMask',
                        note: 'Resume normal SHT transfers, mints, and burns.',
                      },
                      () => runOwnerTx('Unpause Token', () => contract.unpause(), 'Token contract unpaused!')
                    )
                  }
                >
                  Unpause Token
                </Button>
              )}
            </div>
          </Card>

          {distributorAddress && distributorContract && (
            <Card
              title="Distributor Admin"
              headerRight={
                <span style={{ fontSize: '0.84rem', color: 'var(--accent-gold)' }}>
                  Balance: {formatTokenAmount(tokenInfo.distributorBalance, decimals)} {tokenInfo.symbol}
                </span>
              }
            >
              <div style={{ display: 'grid', gap: '1rem' }}>
                <div>
                  <Input
                    label={`Fund Distributor (${tokenInfo.symbol})`}
                    type="number"
                    step="any"
                    placeholder="e.g. 50000"
                    value={fundAmount}
                    onChange={(e) => setFundAmount(e.target.value)}
                    helper={`Mints SHT directly to ${shortAddress(distributorAddress)}`}
                  />
                  <Button
                    variant="primary"
                    disabled={isSubmitting || !fundAmount || Number(fundAmount) <= 0}
                    onClick={() =>
                      askConfirm(
                        'Fund Airdrop Distributor',
                        {
                          action: 'Fund Distributor',
                          amount: `${fundAmount} ${tokenInfo.symbol}`,
                          recipient: distributorAddress,
                          estimatedGas: 'Calculated in MetaMask',
                        },
                        () =>
                          runOwnerTx(
                            'Fund Distributor',
                            () => contract.mint(distributorAddress, ethers.parseUnits(fundAmount, decimals)),
                            `Funded distributor with ${fundAmount} ${tokenInfo.symbol}!`
                          )
                      )
                    }
                  >
                    Fund Distributor
                  </Button>
                </div>

                <div>
                  <Input
                    label="Set Backend Signer Address"
                    placeholder="0x..."
                    value={newSigner}
                    onChange={(e) => setNewSigner(e.target.value)}
                  />
                  <Button
                    variant="secondary"
                    disabled={isSubmitting || !ethers.isAddress(newSigner.trim())}
                    onClick={() =>
                      askConfirm(
                        'Update Backend Signer',
                        {
                          action: 'Set Claim Signer',
                          recipient: newSigner.trim(),
                          estimatedGas: 'Calculated in MetaMask',
                        },
                        () =>
                          runOwnerTx(
                            'Set Signer',
                            () => distributorContract.setSigner(newSigner.trim()),
                            'Distributor signer updated!'
                          )
                      )
                    }
                  >
                    Update Signer
                  </Button>
                </div>

                <div>
                  <Input
                    label="Extend Claim Window (hours from now)"
                    type="number"
                    value={windowHours}
                    onChange={(e) => setWindowHours(e.target.value)}
                  />
                  <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                    <Button
                      variant="secondary"
                      disabled={isSubmitting || !windowHours || Number(windowHours) <= 0}
                      onClick={() => {
                        const start = Math.floor(Date.now() / 1000) - 60;
                        const end = start + Math.floor(Number(windowHours) * 3600);
                        askConfirm(
                          'Update Claim Window',
                          {
                            action: 'Set Claim Window',
                            amount: `${windowHours} hours`,
                            estimatedGas: 'Calculated in MetaMask',
                          },
                          () =>
                            runOwnerTx(
                              'Set Claim Window',
                              () => distributorContract.setWindow(start, end),
                              'Claim window updated!'
                            )
                        );
                      }}
                    >
                      Set Window
                    </Button>
                    <Button
                      variant="danger"
                      disabled={isSubmitting}
                      onClick={() =>
                        askConfirm(
                          'Withdraw Unclaimed SHT',
                          {
                            action: 'Withdraw Unclaimed Tokens',
                            recipient: account,
                            estimatedGas: 'Calculated in MetaMask',
                            note: 'Only succeeds after the claim window ends.',
                          },
                          () =>
                            runOwnerTx(
                              'Withdraw Unclaimed',
                              () => distributorContract.withdrawUnclaimed(account),
                              'Unclaimed SHT withdrawn to owner wallet!'
                            )
                        )
                      }
                    >
                      Withdraw Unclaimed
                    </Button>
                  </div>
                </div>
              </div>
            </Card>
          )}

          <TxStatusBanner state={txState} message={txMessage} txHash={txHash} />
        </div>
      )}

      <TxConfirmModal
        open={confirmModal.open}
        title={confirmModal.title}
        details={confirmModal.details}
        isSubmitting={isSubmitting}
        onCancel={() => setConfirmModal((m) => ({ ...m, open: false }))}
        onConfirm={() => {
          const fn = confirmModal.onConfirm;
          setConfirmModal((m) => ({ ...m, open: false }));
          fn?.();
        }}
      />
    </div>
  );
}
