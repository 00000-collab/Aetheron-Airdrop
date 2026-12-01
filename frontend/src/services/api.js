import { APP_CONFIG } from '../config/appConfig';

const BASE = APP_CONFIG.apiBaseUrl;

async function request(path, options = {}) {
  const resp = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const err = new Error(data.error || `Request failed (${resp.status})`);
    err.status = resp.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  getHealth: () => request('/health'),
  getTokenInfo: () => request('/token/info'),
  getBalance: (address) => request(`/balance/${encodeURIComponent(address)}`),
  getAllowance: (owner, spender) =>
    request(`/allowance/${encodeURIComponent(owner)}/${encodeURIComponent(spender)}`),

  getAuthNonce: (address) => request(`/auth/nonce/${encodeURIComponent(address)}`),
  verifyAuth: (payload) =>
    request('/auth/verify', { method: 'POST', body: JSON.stringify(payload) }),

  getUser: (address) => request(`/user/${encodeURIComponent(address)}`),
  tap: (token) =>
    request('/tap', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({}),
    }),
  claimDailyReward: (token) =>
    request('/daily-reward', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({}),
    }),
  getTasks: (address) =>
    request(address ? `/tasks?address=${encodeURIComponent(address)}` : '/tasks'),
  startTask: (token, taskId) =>
    request(`/tasks/${encodeURIComponent(taskId)}/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({}),
    }),
  submitTask: (token, taskId, proof = '') =>
    request(`/tasks/${encodeURIComponent(taskId)}/submit`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ proof }),
    }),
  completeTask: (token, taskId, proof = '') =>
    request(`/tasks/${encodeURIComponent(taskId)}/submit`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ proof }),
    }),
  getReferrals: (address) => request(`/referrals?address=${encodeURIComponent(address)}`),
  applyReferral: (token, referralCode) =>
    request('/referral', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ referralCode }),
    }),
  getLeaderboard: () => request('/leaderboard'),
  getAirdropStatus: (address) => request(`/airdrop/status/${encodeURIComponent(address)}`),
  requestClaimSignature: (token) =>
    request('/airdrop/claim-signature', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({}),
    }),
  confirmClaim: (token, txHash) =>
    request('/airdrop/confirm-claim', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ txHash }),
    }),

  // Admin endpoints (require owner JWT)
  getAdminConfig: (token) =>
    request('/admin/config', { headers: { Authorization: `Bearer ${token}` } }),
  updateAdminConfig: (token, updates) =>
    request('/admin/config', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(updates),
    }),
  getAdminTasks: (token) =>
    request('/admin/tasks', { headers: { Authorization: `Bearer ${token}` } }),
  createAdminTask: (token, payload) =>
    request('/admin/tasks', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    }),
  updateAdminTask: (token, taskId, payload) =>
    request(`/admin/tasks/${encodeURIComponent(taskId)}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    }),
  deleteAdminTask: (token, taskId) =>
    request(`/admin/tasks/${encodeURIComponent(taskId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }),
  getTaskSubmissions: (token, status = '') =>
    request(`/admin/tasks/submissions${status ? `?status=${encodeURIComponent(status)}` : ''}`, {
      headers: { Authorization: `Bearer ${token}` },
    }),
  approveTaskSubmission: (token, taskId, targetAddress) =>
    request(`/admin/tasks/${encodeURIComponent(taskId)}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ targetAddress }),
    }),
  rejectTaskSubmission: (token, taskId, targetAddress, reason = '') =>
    request(`/admin/tasks/${encodeURIComponent(taskId)}/reject`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ targetAddress, reason }),
    }),
  getAuditLogs: (token) =>
    request('/admin/audit-logs', { headers: { Authorization: `Bearer ${token}` } }),
};

export default api;
