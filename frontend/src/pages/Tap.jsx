import { useState, useEffect, useCallback } from 'react';
import { useWallet } from '../context/WalletContext';
import { useToast } from '../context/ToastContext';
import useAirdrop from '../hooks/useAirdrop';
import auth from '../hooks/useAuth';
import api from '../services/api';
import { shortAddress, etherscanTxUrl } from '../utils/format';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import TxStatusBanner from '../components/ui/TxStatusBanner';
import SHTCoin3D from '../components/SHTCoin3D';
import './Tap.css';

function friendlyTapError(e) {
  if (!e) return 'Unknown error';
  const code = e?.code ?? e?.error?.code;
  if (code === 4001 || code === 'ACTION_REJECTED') {
    return 'Signature cancelled. Please approve in MetaMask to continue.';
  }
  return e?.message || String(e);
}

function formatCountdown(windowEnd) {
  if (!windowEnd) return null;
  const diff = windowEnd - Math.floor(Date.now() / 1000);
  if (diff <= 0) return 'Claim window ended';
  const days = Math.floor(diff / 86400);
  const hours = Math.floor((diff % 86400) / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  return `${days}d ${hours}h ${mins}m remaining`;
}

export default function Tap() {
  const { account, isConnected, tokenInfo, connectWallet } = useWallet();
  const toast = useToast();
  const airdrop = useAirdrop();

  const [activeTab, setActiveTab] = useState('tap');
  const [stats, setStats] = useState({
    points: 0,
    energy: 100,
    energyMax: 100,
    energyPerTap: 5,
    pointsPerTap: 10,
    energyRegenPerMinute: 10,
    tapsToday: 0,
    dailyTapLimit: 100,
    referralCode: '',
    referredBy: null,
    dailyRewardDate: null,
    dailyRewardStreak: 0,
    dailyRewardHistory: [],
  });

  const [tasks, setTasks] = useState([]);
  const [taskProofs, setTaskProofs] = useState({});
  const [referralsInfo, setReferralsInfo] = useState({ invited: [], invitedCount: 0 });
  const [leaderboard, setLeaderboard] = useState([]);
  const [airdropStatus, setAirdropStatus] = useState(null);
  const [referralInput, setReferralInput] = useState('');
  const [status, setStatus] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [serverDown, setServerDown] = useState(false);
  const [floatingPops, setFloatingPops] = useState([]);

  useEffect(() => {
    document.title = `Tap to Earn | AETHERON AIRDROP`;
  }, []);

  const switchTab = (key) => {
    setActiveTab(key);
    setStatus('');
  };

  const getToken = useCallback(async () => {
    if (!account) throw new Error('Connect MetaMask first.');
    return auth.getOrSignIn(account);
  }, [account]);

  const loadUserStats = useCallback(async () => {
    if (!account) return;
    try {
      const data = await api.getUser(account);
      setStats(data);
      setServerDown(false);
    } catch {
      setServerDown(true);
    }
  }, [account]);

  const loadTasks = useCallback(async () => {
    try {
      setTasks(await api.getTasks(account));
    } catch (e) {
      console.error('Failed to load tasks:', e);
    }
  }, [account]);

  const loadReferrals = useCallback(async () => {
    if (!account) return;
    try {
      setReferralsInfo(await api.getReferrals(account));
    } catch {
      // ignore
    }
  }, [account]);

  const loadLeaderboard = useCallback(async () => {
    try {
      setLeaderboard(await api.getLeaderboard());
    } catch (e) {
      console.error('Failed to load leaderboard:', e);
    }
  }, []);

  const loadAirdropStatus = useCallback(async () => {
    if (!account) return;
    try {
      setAirdropStatus(await api.getAirdropStatus(account));
    } catch (e) {
      console.error('Failed to load airdrop status:', e);
    }
  }, [account]);

  useEffect(() => {
    loadUserStats();
    loadTasks();
    loadReferrals();
    loadLeaderboard();
    loadAirdropStatus();
  }, [loadUserStats, loadTasks, loadReferrals, loadLeaderboard, loadAirdropStatus]);

  useEffect(() => {
    if (!account) return;
    const timer = setInterval(loadUserStats, 30000);
    return () => clearInterval(timer);
  }, [account, loadUserStats]);

  const spawnFloatingPop = (pts) => {
    const id = `${Date.now()}-${Math.random()}`;
    const offsetX = Math.round((Math.random() - 0.5) * 60);
    setFloatingPops((prev) => [...prev.slice(-6), { id, pts, offsetX }]);
    setTimeout(() => {
      setFloatingPops((prev) => prev.filter((p) => p.id !== id));
    }, 850);
  };

  const handleTap = async () => {
    if (!account) {
      setStatus('Connect your wallet in the header first.');
      return;
    }
    if (isBusy) return;
    setIsBusy(true);
    setStatus('');
    try {
      const token = await getToken();
      spawnFloatingPop(stats.pointsPerTap);
      setStats((prev) => ({
        ...prev,
        points: prev.points + prev.pointsPerTap,
        energy: Math.max(0, prev.energy - prev.energyPerTap),
        tapsToday: prev.tapsToday + 1,
      }));
      const json = await api.tap(token);
      setStats((prev) => ({
        ...prev,
        points: json.points,
        energy: json.energy,
        energyMax: json.energyMax ?? prev.energyMax,
        tapsToday: json.tapsToday,
        dailyTapLimit: json.dailyTapLimit ?? prev.dailyTapLimit,
      }));
      setStatus(`+${stats.pointsPerTap} points earned!`);
      loadLeaderboard();
      loadAirdropStatus();
    } catch (e) {
      await loadUserStats();
      const msg = friendlyTapError(e);
      setStatus(msg);
      toast.error(msg);
    } finally {
      setIsBusy(false);
    }
  };

  const handleDailyReward = async () => {
    if (!account || isBusy) return;
    setIsBusy(true);
    setStatus('');
    try {
      const token = await getToken();
      const json = await api.claimDailyReward(token);
      const msg = json.message || `Day ${json.streak} reward claimed: +${json.rewardPoints} points!`;
      setStatus(msg);
      toast.success(msg);
      await Promise.all([loadUserStats(), loadLeaderboard(), loadAirdropStatus()]);
    } catch (e) {
      const msg = friendlyTapError(e);
      setStatus(msg);
      toast.error(msg);
    } finally {
      setIsBusy(false);
    }
  };

  const handleCompleteTask = async (taskId) => {
    if (!account || isBusy) return;
    setIsBusy(true);
    setStatus('');
    try {
      const token = await getToken();
      const json = await api.completeTask(token, taskId, taskProofs[taskId] || '');
      const msg = json.rewarded
        ? `Task approved! Total points: ${json.points}`
        : 'Task submitted and pending admin approval.';
      setStatus(msg);
      toast.success(msg);
      await Promise.all([loadTasks(), loadUserStats(), loadLeaderboard(), loadAirdropStatus()]);
    } catch (e) {
      const msg = friendlyTapError(e);
      setStatus(msg);
      toast.error(msg);
    } finally {
      setIsBusy(false);
    }
  };

  const handleApplyReferral = async (e) => {
    e.preventDefault();
    if (!account || !referralInput.trim() || isBusy) return;
    setIsBusy(true);
    setStatus('');
    try {
      const token = await getToken();
      await api.applyReferral(token, referralInput.trim());
      setStatus('Referral linked and rewarded!');
      toast.success('Referral linked and rewarded!');
      setReferralInput('');
      await Promise.all([loadUserStats(), loadReferrals(), loadLeaderboard(), loadAirdropStatus()]);
    } catch (e) {
      const msg = friendlyTapError(e);
      setStatus(msg);
      toast.error(msg);
    } finally {
      setIsBusy(false);
    }
  };

  const energyPct = stats.energyMax > 0 ? Math.min(100, (stats.energy / stats.energyMax) * 100) : 0;
  const countdown = formatCountdown(airdropStatus?.windowEnd);

  return (
    <div className="tap-shell">
      <div className="tap-header">
        <div className="tap-brand">
          <h1>Earn {tokenInfo.symbol} by tapping</h1>
          <p>Collect off-chain points and claim {tokenInfo.name} ({tokenInfo.symbol}) on Sepolia</p>
        </div>
        {!isConnected && (
          <Button size="sm" onClick={connectWallet}>
            Connect Wallet to Play
          </Button>
        )}
      </div>

      {serverDown && (
        <div className="tap-status-banner tap-status-warn">
          Server unavailable — retrying in 30s. Make sure the backend is running.
        </div>
      )}

      <nav className="tap-tabs" aria-label="Tap to Earn sections">
        {[
          ['tap', 'Tap'],
          ['daily', 'Daily'],
          ['tasks', 'Tasks'],
          ['referral', 'Referrals'],
          ['leaderboard', 'Leaderboard'],
          ['airdrop', 'Airdrop'],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`tap-tab-btn ${activeTab === key ? 'active' : ''}`}
            onClick={() => switchTab(key)}
          >
            {label}
          </button>
        ))}
      </nav>

      {activeTab === 'tap' && (
        <section>
          <div className="tap-stats-grid">
            <div className="tap-card">
              <div className="tap-card-label">Total Points</div>
              <div className="tap-card-value gold">{stats.points.toLocaleString()}</div>
            </div>
            <div className="tap-card">
              <div className="tap-card-label">Energy</div>
              <div className="tap-card-value">
                {stats.energy} / {stats.energyMax}
              </div>
            </div>
            <div className="tap-card">
              <div className="tap-card-label">Energy Regen</div>
              <div className="tap-card-value">+{stats.energyRegenPerMinute}/min</div>
            </div>
            <div className="tap-card">
              <div className="tap-card-label">Daily Taps</div>
              <div className="tap-card-value">
                {stats.tapsToday} / {stats.dailyTapLimit}
              </div>
            </div>
          </div>

          <div className="tap-coin-stage">
            <div className="tap-coin-wrapper">
              {floatingPops.map((p) => (
                <span
                  key={p.id}
                  className="tap-floating-pts"
                  style={{ left: `calc(50% + ${p.offsetX}px)` }}
                  aria-hidden="true"
                >
                  +{p.pts}
                </span>
              ))}
              <button
                type="button"
                className={`sht-coin-btn${isBusy ? ' busy' : ''}`}
                onClick={handleTap}
                disabled={!account || isBusy || stats.energy < stats.energyPerTap}
                aria-label={`Tap to earn ${stats.pointsPerTap} points`}
              >
                <img
                  src="/aetheron-tap-logo.jpg"
                  alt=""
                  aria-hidden="true"
                  className="sht-coin-bg-img"
                />
                <div className="sht-coin-overlay">
                  <span className="sht-coin-symbol">ATH</span>
                  <span className="sht-coin-sub">
                    {isBusy ? 'Syncing...' : `TAP +${stats.pointsPerTap} PTS`}
                  </span>
                </div>
              </button>
            </div>

            <div className="tap-energy-bar-wrap">
              <div className="tap-energy-bar-bg">
                <div className="tap-energy-bar-fill" style={{ width: `${energyPct}%` }} />
              </div>
            </div>
          </div>
        </section>
      )}

      {activeTab === 'daily' && (
        <Card title="7-Day Daily Reward Cycle">
          <p style={{ color: 'var(--text-secondary)', marginTop: 0 }}>
            Current streak: Day {stats.dailyRewardStreak || 0} / 7
          </p>
          <div className="streak-grid">
            {[1, 2, 3, 4, 5, 6, 7].map((day) => (
              <div
                key={day}
                className={`streak-day ${stats.dailyRewardStreak >= day ? 'claimed' : ''}`}
              >
                <div style={{ fontWeight: 700 }}>Day {day}</div>
                <div style={{ color: 'var(--accent-gold)', fontSize: '0.85rem' }}>+{day * 50} pts</div>
              </div>
            ))}
          </div>
          <Button onClick={handleDailyReward} disabled={!account} loading={isBusy}>
            Claim Daily Reward
          </Button>
        </Card>
      )}

      {activeTab === 'tasks' && (
        <section className="tap-list">
          {tasks.length === 0 ? (
            <Card>No active tasks available yet.</Card>
          ) : (
            tasks.map((t) => (
              <div key={t._id} className="tap-list-item">
                <div>
                  <div style={{ fontWeight: 700 }}>{t.title}</div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{t.description}</div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--accent-gold)', marginTop: '0.25rem' }}>
                    Reward: +{t.rewardPoints} pts {t.requiresApproval ? '(Admin Approval)' : ''}
                  </div>
                </div>
                {t.completion ? (
                  <Badge variant={t.completion.status === 'approved' ? 'success' : 'warning'}>
                    {t.completion.status}
                  </Badge>
                ) : (
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <input
                      className="tap-input"
                      placeholder="Proof / handle (optional)"
                      value={taskProofs[t._id] || ''}
                      onChange={(e) => setTaskProofs((p) => ({ ...p, [t._id]: e.target.value }))}
                    />
                    <Button
                      size="sm"
                      disabled={!account}
                      loading={isBusy}
                      onClick={() => handleCompleteTask(t._id)}
                    >
                      Complete
                    </Button>
                  </div>
                )}
              </div>
            ))
          )}
        </section>
      )}

      {activeTab === 'referral' && (
        <Card title="Invite &amp; Earn">
          <p>
            Your Referral Code:{' '}
            <strong style={{ color: 'var(--accent-gold)' }}>{stats.referralCode || 'Connect wallet'}</strong>
          </p>
          {stats.referredBy ? (
            <p style={{ color: '#7dd3fc' }}>Referred by: {shortAddress(stats.referredBy, 8, 6)}</p>
          ) : (
            <form
              onSubmit={handleApplyReferral}
              style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginTop: '1rem' }}
            >
              <input
                className="tap-input"
                placeholder="Enter friend's referral code"
                value={referralInput}
                onChange={(e) => setReferralInput(e.target.value)}
              />
              <Button type="submit" disabled={!account} loading={isBusy}>
                Apply Code
              </Button>
            </form>
          )}
          <div style={{ marginTop: '1.25rem' }}>
            <strong>Invited Friends ({referralsInfo.invitedCount || 0})</strong>
            {referralsInfo.invited?.length > 0 ? (
              <ul style={{ paddingLeft: '1.2rem', color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
                {referralsInfo.invited.map((u) => (
                  <li key={u.address}>
                    {shortAddress(u.address, 8, 6)} — {u.points} pts
                  </li>
                ))}
              </ul>
            ) : (
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                No invited users yet. Share your code to earn +100 pts each!
              </p>
            )}
          </div>
        </Card>
      )}

      {activeTab === 'leaderboard' && (
        <Card title="Top 100 Leaderboard">
          <table className="data-table">
            <thead>
              <tr>
                <th>Rank</th>
                <th>Player</th>
                <th>Points</th>
              </tr>
            </thead>
            <tbody>
              {leaderboard.length === 0 ? (
                <tr>
                  <td colSpan="3">No players yet. Be the first to tap!</td>
                </tr>
              ) : (
                leaderboard.map((row) => (
                  <tr key={row.address}>
                    <td>
                      <Badge variant={row.rank <= 3 ? 'warning' : 'neutral'}>#{row.rank}</Badge>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                        <span className="lb-avatar" aria-hidden="true">
                          {row.address.slice(2, 4).toUpperCase()}
                        </span>
                        <span style={{ fontFamily: 'var(--font-mono)' }}>{shortAddress(row.address, 6, 4)}</span>
                      </div>
                    </td>
                    <td style={{ color: 'var(--accent-gold)', fontWeight: 700 }}>{row.points.toLocaleString()}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </Card>
      )}

      {activeTab === 'airdrop' && (
        <Card
          title={`${tokenInfo.symbol} Airdrop Claim`}
          headerRight={countdown && <Badge variant="info">{countdown}</Badge>}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
            <SHTCoin3D size={120} />
            <div style={{ display: 'grid', gap: '0.45rem', flex: 1, minWidth: '220px' }}>
              <div>Verified Points: <strong>{airdropStatus?.points ?? stats.points}</strong> (min {airdropStatus?.minAirdropPoints ?? 100})</div>
              <div>Tasks Completed: <strong>{airdropStatus?.tasksCompleted ?? 0}</strong> (min {airdropStatus?.minTasksForClaim ?? 1})</div>
              <div>
                Claimable {tokenInfo.symbol}:{' '}
                <strong style={{ color: 'var(--accent-gold)' }}>
                  {airdropStatus?.claimableSht ?? 0} {tokenInfo.symbol}
                </strong>
              </div>
              <div>
                Already Claimed On-Chain:{' '}
                <strong>{airdropStatus?.onChainClaimedSht ?? 0} {tokenInfo.symbol}</strong>
              </div>
              <div>
                Eligibility:{' '}
                <Badge variant={airdropStatus?.eligible ? 'success' : 'neutral'}>
                  {airdropStatus?.eligible ? 'Eligible' : 'Not yet eligible'}
                </Badge>
              </div>
            </div>
          </div>

          {airdrop.isDeployed ? (
            <div>
              <Button
                variant="gold"
                disabled={!account || !airdropStatus?.eligible}
                loading={airdrop.isSubmitting}
                onClick={() => airdrop.claim(loadAirdropStatus)}
              >
                Claim {airdropStatus?.claimableSht || 0} {tokenInfo.symbol} On-Chain
              </Button>
              <TxStatusBanner state={airdrop.txState} message={airdrop.txStatus} txHash={airdrop.txHash} />
            </div>
          ) : (
            <div>
              <p style={{ color: 'var(--text-secondary)', marginBottom: '0.75rem' }}>
                AirdropDistributor contract is compiled and ready for Sepolia deployment. On-chain
                claiming activates as soon as the contract is deployed and funded.
              </p>
              <Button disabled>Claiming Disabled (Pending Sepolia Deploy)</Button>
            </div>
          )}

          {airdropStatus?.claimedHistory?.length > 0 && (
            <div style={{ marginTop: '1.25rem' }}>
              <strong>Claimed History</strong>
              <table className="data-table" style={{ marginTop: '0.5rem' }}>
                <thead>
                  <tr>
                    <th>Amount</th>
                    <th>Nonce</th>
                    <th>Tx Hash</th>
                  </tr>
                </thead>
                <tbody>
                  {airdropStatus.claimedHistory.map((c) => (
                    <tr key={c.txHash}>
                      <td style={{ color: 'var(--accent-gold)' }}>{c.amountSht} {tokenInfo.symbol}</td>
                      <td>#{c.nonce}</td>
                      <td style={{ fontFamily: 'var(--font-mono)' }}>
                        <a href={etherscanTxUrl(c.txHash)} target="_blank" rel="noreferrer">
                          {shortAddress(c.txHash, 8, 6)} ↗
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {status && <div className="tap-status-banner">{status}</div>}
    </div>
  );
}
