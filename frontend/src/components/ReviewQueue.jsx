import { useCallback, useEffect, useState } from 'react';
import auth from '../hooks/useAuth';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import { shortAddress } from '../utils/format';
import Card from './ui/Card';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Input from './ui/Input';

export default function ReviewQueue({ account }) {
  const toast = useToast();
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [busyKey, setBusyKey] = useState('');
  const [rejectReasons, setRejectReasons] = useState({});

  const loadPending = useCallback(
    async (allowPrompt = false) => {
      if (!account) return;
      setLoading(true);
      try {
        let token = auth.getToken();
        if (token) {
          const payload = auth.decodeJwt(token);
          if (payload?.address?.toLowerCase() !== account.toLowerCase()) {
            auth.clearToken();
            token = null;
          }
        }
        if (!token) {
          if (!allowPrompt) {
            setNeedsSignIn(true);
            return;
          }
          token = await auth.getOrSignIn(account);
        }
        setNeedsSignIn(false);
        const list = await api.getTaskSubmissions(token, 'pending');
        setSubmissions(Array.isArray(list) ? list : []);
      } catch (err) {
        if (err?.status === 401 || err?.status === 403) {
          auth.clearToken();
          setNeedsSignIn(true);
        } else {
          toast.error(err?.message || 'Failed to load pending submissions');
        }
      } finally {
        setLoading(false);
      }
    },
    [account, toast]
  );

  useEffect(() => {
    loadPending(false);
  }, [loadPending]);

  const handleAction = async (sub, action) => {
    const key = `${sub.taskId}:${sub.userAddress}`;
    setBusyKey(key);
    try {
      const token = await auth.getOrSignIn(account);
      if (action === 'approve') {
        await api.approveTaskSubmission(token, sub.taskId, sub.userAddress);
        toast.success(`Approved "${sub.taskTitle}" (+${sub.taskRewardPoints ?? sub.rewardPoints ?? 0} pts)`);
      } else {
        const reason = (rejectReasons[key] || '').trim();
        await api.rejectTaskSubmission(token, sub.taskId, sub.userAddress, reason);
        toast.info(`Rejected "${sub.taskTitle}"`);
      }
      await loadPending(false);
    } catch (err) {
      toast.error(err?.message || `Failed to ${action} submission`);
    } finally {
      setBusyKey('');
    }
  };

  return (
    <Card
      title="Task Review Queue"
      headerRight={
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Badge variant={submissions.length > 0 ? 'warning' : 'success'} dot>
            {submissions.length} Pending
          </Badge>
          <Button variant="secondary" size="sm" onClick={() => loadPending(true)} loading={loading}>
            Refresh
          </Button>
        </div>
      }
    >
      {needsSignIn ? (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.9rem' }}>
            Sign in with your admin wallet to view and approve/reject pending task submissions.
          </p>
          <Button variant="gold" size="sm" onClick={() => loadPending(true)} loading={loading}>
            Sign In &amp; Load Queue
          </Button>
        </div>
      ) : submissions.length === 0 ? (
        <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.9rem' }}>
          No pending task submissions right now.
        </p>
      ) : (
        <div style={{ display: 'grid', gap: '0.9rem' }}>
          {submissions.map((sub) => {
            const key = `${sub.taskId}:${sub.userAddress}`;
            const isBusy = busyKey === key;
            return (
              <div
                key={key}
                style={{
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  borderRadius: '10px',
                  padding: '0.9rem',
                  display: 'grid',
                  gap: '0.6rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div>
                    <strong>{sub.taskTitle || 'Task'}</strong>{' '}
                    <Badge variant="gold">+{sub.taskRewardPoints ?? sub.rewardPoints ?? 0} pts</Badge>
                  </div>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    User: {shortAddress(sub.userAddress, 8, 6)}
                  </span>
                </div>

                <div style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                  Proof: <span style={{ color: 'var(--text-primary)' }}>{sub.proof || 'No proof text provided'}</span>
                </div>

                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  <div style={{ flex: '1 1 200px' }}>
                    <Input
                      placeholder="Optional rejection reason..."
                      value={rejectReasons[key] || ''}
                      onChange={(e) => setRejectReasons((prev) => ({ ...prev, [key]: e.target.value }))}
                    />
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    loading={isBusy}
                    onClick={() => handleAction(sub, 'approve')}
                  >
                    Approve
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    loading={isBusy}
                    onClick={() => handleAction(sub, 'reject')}
                  >
                    Reject
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
