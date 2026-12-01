import { useEffect, useState } from 'react';
import { ethers } from 'ethers';
import { useWallet } from '../context/WalletContext';
import { useToast } from '../context/ToastContext';
import { shortAddress, formatTokenAmount, etherscanAddressUrl, etherscanTxUrl } from '../utils/format';
import Card from '../components/ui/Card';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Skeleton from '../components/ui/Skeleton';
import Tooltip from '../components/ui/Tooltip';
import SHTCoin3D from '../components/SHTCoin3D';

export default function Dashboard() {
  const {
    account,
    isConnected,
    isOwner,
    balance,
    ethBalance,
    tokenAddress,
    distributorAddress,
    tokenInfo,
    loadingTokenInfo,
    health,
    recentTxs,
    contractRead,
    refreshData,
  } = useWallet();
  const toast = useToast();
  const [chainEvents, setChainEvents] = useState([]);

  useEffect(() => {
    document.title = `Dashboard | AETHERON AIRDROP`;
  }, []);

  useEffect(() => {
    if (!contractRead || !account) {
      setChainEvents([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const filterFrom = contractRead.filters.Transfer(account, null);
        const filterTo = contractRead.filters.Transfer(null, account);
        const [sent, received] = await Promise.all([
          contractRead.queryFilter(filterFrom, -5000),
          contractRead.queryFilter(filterTo, -5000),
        ]);
        if (cancelled) return;
        const merged = [...sent, ...received]
          .sort((a, b) => b.blockNumber - a.blockNumber)
          .slice(0, 8)
          .map((ev) => ({
            action:
              ev.args?.[0]?.toLowerCase() === account.toLowerCase()
                ? 'Transfer Out'
                : 'Transfer In',
            hash: ev.transactionHash,
            amount: formatTokenAmount(ev.args?.[2] ?? 0n, tokenInfo.decimals),
            status: 'confirmed',
          }));
        setChainEvents(merged);
      } catch {
        // RPC may restrict getLogs range; fall back to local recentTxs
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [contractRead, account, tokenInfo.decimals]);

  const copyText = async (text, label) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast.info(`${label} copied`);
    } catch {
      toast.error('Copy failed');
    }
  };

  const totalNum = Number(ethers.formatUnits(BigInt(tokenInfo.totalSupply || '0'), tokenInfo.decimals));
  const maxNum = Number(ethers.formatUnits(BigInt(tokenInfo.maxSupply || '0'), tokenInfo.decimals)) || 1000000;
  const supplyPct = maxNum > 0 ? Math.min(100, (totalNum / maxNum) * 100) : 0;
  const activityRows = chainEvents.length > 0 ? chainEvents : recentTxs;

  return (
    <div>
      <div
        className="page-header"
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <SHTCoin3D size={92} />
          <div>
            <h1 className="page-title">AETHERON AIRDROP</h1>
            <p className="page-subtitle">
              Sepolia contract overview, supply cap metrics, and backend/RPC status ({tokenInfo.symbol})
            </p>
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={refreshData}>
          Refresh Data
        </Button>
      </div>

      <div className="grid-stats">
        <Card>
          <div className="stat-label">Your {tokenInfo.symbol} Balance</div>
          {loadingTokenInfo ? (
            <Skeleton height="1.8rem" />
          ) : (
            <div className="stat-value gold">
              {isConnected ? `${balance} ${tokenInfo.symbol}` : 'Not Connected'}
            </div>
          )}
          {isConnected && (
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
              Gas: {ethBalance} Sepolia ETH
            </div>
          )}
        </Card>

        <Card>
          <div className="stat-label">Total Supply</div>
          {loadingTokenInfo ? (
            <Skeleton height="1.8rem" />
          ) : (
            <div className="stat-value">
              {formatTokenAmount(tokenInfo.totalSupply, tokenInfo.decimals)} {tokenInfo.symbol}
            </div>
          )}
        </Card>

        <Card>
          <div className="stat-label">Max Supply (Cap)</div>
          {loadingTokenInfo ? (
            <Skeleton height="1.8rem" />
          ) : (
            <div className="stat-value">
              {maxNum.toLocaleString()} {tokenInfo.symbol}
            </div>
          )}
        </Card>

        <Card>
          <div className="stat-label">Distributor Reserve</div>
          {loadingTokenInfo ? (
            <Skeleton height="1.8rem" />
          ) : (
            <div className="stat-value">
              {distributorAddress
                ? `${formatTokenAmount(tokenInfo.distributorBalance, tokenInfo.decimals)} ${tokenInfo.symbol}`
                : 'Not Deployed'}
            </div>
          )}
        </Card>

        <Card>
          <div className="stat-label">Contract Status</div>
          {loadingTokenInfo ? (
            <Skeleton height="1.8rem" />
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.25rem' }}>
              <Badge variant={tokenInfo.paused ? 'danger' : 'success'} dot>
                {tokenInfo.paused ? 'Paused' : 'Active'}
              </Badge>
              {isOwner && <Badge variant="warning">Owner</Badge>}
            </div>
          )}
        </Card>
      </div>

      <Card
        title="Supply Distribution"
        headerRight={<span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{supplyPct.toFixed(2)}% minted</span>}
      >
        <div
          className="progress-track"
          role="progressbar"
          aria-valuenow={Math.round(supplyPct)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="progress-fill" style={{ width: `${supplyPct}%` }} />
        </div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            marginTop: '0.6rem',
            fontSize: '0.82rem',
            color: 'var(--text-secondary)',
          }}
        >
          <span>Circulating: {totalNum.toLocaleString()} {tokenInfo.symbol}</span>
          <span>Hard Cap: {maxNum.toLocaleString()} {tokenInfo.symbol}</span>
        </div>
      </Card>

      <div className="grid-2" style={{ marginTop: '1.25rem' }}>
        <Card title="Contract Details">
          <table className="data-table">
            <tbody>
              <tr>
                <th>Token Name</th>
                <td>{tokenInfo.name} ({tokenInfo.symbol})</td>
              </tr>
              <tr>
                <th>Decimals</th>
                <td>{tokenInfo.decimals}</td>
              </tr>
              <tr>
                <th>Token Contract</th>
                <td style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                  {tokenAddress ? (
                    <>
                      <Tooltip text={tokenAddress}>
                        <a
                          href={etherscanAddressUrl(tokenAddress)}
                          target="_blank"
                          rel="noreferrer"
                          style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-gold)' }}
                        >
                          {shortAddress(tokenAddress, 8, 6)} ↗
                        </a>
                      </Tooltip>
                      <Button variant="secondary" size="sm" onClick={() => copyText(tokenAddress, 'Token address')}>
                        Copy
                      </Button>
                    </>
                  ) : (
                    <Badge variant="warning">Pending Sepolia Deploy</Badge>
                  )}
                </td>
              </tr>
              <tr>
                <th>Distributor</th>
                <td style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                  {distributorAddress ? (
                    <>
                      <Tooltip text={distributorAddress}>
                        <a
                          href={etherscanAddressUrl(distributorAddress)}
                          target="_blank"
                          rel="noreferrer"
                          style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-gold)' }}
                        >
                          {shortAddress(distributorAddress, 8, 6)} ↗
                        </a>
                      </Tooltip>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => copyText(distributorAddress, 'Distributor address')}
                      >
                        Copy
                      </Button>
                    </>
                  ) : (
                    <Badge variant="warning">Pending Sepolia Deploy</Badge>
                  )}
                </td>
              </tr>
              <tr>
                <th>Owner</th>
                <td style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                  {tokenInfo.owner ? (
                    <>
                      <a
                        href={etherscanAddressUrl(tokenInfo.owner)}
                        target="_blank"
                        rel="noreferrer"
                        style={{ fontFamily: 'var(--font-mono)' }}
                      >
                        {shortAddress(tokenInfo.owner, 8, 6)} ↗
                      </a>
                      <Button variant="secondary" size="sm" onClick={() => copyText(tokenInfo.owner, 'Owner address')}>
                        Copy
                      </Button>
                    </>
                  ) : (
                    'Awaiting deployment'
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </Card>

        <Card
          title="Backend &amp; RPC Health"
          headerRight={
            <Badge variant={health?.status === 'ok' ? 'success' : 'danger'} dot>
              {health?.status === 'ok' ? 'Online' : 'Offline'}
            </Badge>
          }
        >
          {health ? (
            <table className="data-table">
              <tbody>
                <tr>
                  <th>Network</th>
                  <td><Badge variant="info">{health.network || 'sepolia'} (Chain {health.chainId})</Badge></td>
                </tr>
                <tr>
                  <th>Sepolia RPC</th>
                  <td>
                    <Badge variant={health.rpcConnected ? 'success' : 'danger'} dot>
                      {health.rpcConnected ? `Connected (#${health.blockNumber})` : 'Unavailable'}
                    </Badge>
                  </td>
                </tr>
                <tr>
                  <th>Database</th>
                  <td>
                    <Badge variant={health.dbConnected ? 'success' : 'danger'} dot>
                      {health.dbConnected ? `Connected (${health.dbType || 'sqlite'})` : 'Disconnected'}
                    </Badge>
                  </td>
                </tr>
                <tr>
                  <th>Claim Signer</th>
                  <td>
                    <Badge variant={health.signerConfigured ? 'success' : 'warning'} dot>
                      {health.signerConfigured ? shortAddress(health.signerAddress, 6, 4) : 'Not Configured'}
                    </Badge>
                  </td>
                </tr>
              </tbody>
            </table>
          ) : (
            <p style={{ color: 'var(--text-secondary)' }}>Unable to reach backend health endpoint.</p>
          )}
        </Card>
      </div>

      <div style={{ marginTop: '1.25rem' }}>
        <Card title="Recent Wallet Activity">
          {!isConnected ? (
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
              Connect your wallet in the header to view recent {tokenInfo.symbol} transactions.
            </p>
          ) : activityRows.length === 0 ? (
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
              No recent {tokenInfo.symbol} transactions found for this session yet.
            </p>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Amount</th>
                  <th>Tx Hash</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {activityRows.map((row, idx) => (
                  <tr key={`${row.hash}-${idx}`}>
                    <td>{row.action}</td>
                    <td style={{ color: 'var(--accent-gold)', fontWeight: 600 }}>
                      {row.amount} {tokenInfo.symbol}
                    </td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>
                      <a href={etherscanTxUrl(row.hash)} target="_blank" rel="noreferrer">
                        {shortAddress(row.hash, 8, 6)} ↗
                      </a>
                    </td>
                    <td>
                      <Badge variant={row.status === 'confirmed' ? 'success' : 'danger'}>
                        {row.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </div>
  );
}
