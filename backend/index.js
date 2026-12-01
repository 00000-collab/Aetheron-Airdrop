// backend/index.js — Express server for Shahzaib Token (SHT) API & Tap-to-Earn Backend (Sepolia)
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { ethers } = require('ethers');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const path = require('path');
const db = require('./db');

const app = express();
const allowedOrigins = (process.env.FRONTEND_ORIGIN || 'http://localhost:5173,http://localhost:3000')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow any localhost port in development
      if (!origin) return callback(null, true);
      if (/^http:\/\/localhost(:\d+)?$/.test(origin)) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error(`CORS blocked origin: ${origin}`));
    },
    credentials: true,
  })
);
app.use(express.json());

// Load shared deployments.json if present
let sharedDeployments = {};
const sharedPath = path.resolve(__dirname, '..', 'shared', 'deployments.json');
try {
  if (fs.existsSync(sharedPath)) {
    sharedDeployments = JSON.parse(fs.readFileSync(sharedPath, 'utf8'));
  }
} catch (e) {
  console.warn('Warning: Could not parse shared/deployments.json:', e.message);
}

const PORT = process.env.PORT || 4000;
const CHAIN_ID = Number(process.env.CHAIN_ID || sharedDeployments.chainId || 11155111);
const RPC_URL = process.env.SEPOLIA_RPC_URL || process.env.RPC_URL || '';
const TOKEN_ADDRESS = process.env.TOKEN_ADDRESS || sharedDeployments.tokenAddress || '';
const DISTRIBUTOR_ADDRESS = process.env.DISTRIBUTOR_ADDRESS || sharedDeployments.distributorAddress || '';
const JWT_SECRET = process.env.JWT_SECRET || 'sht-dev-secret-change-in-production';

let signerWallet = null;
if (process.env.BACKEND_SIGNER_PRIVATE_KEY) {
  try {
    signerWallet = new ethers.Wallet(process.env.BACKEND_SIGNER_PRIVATE_KEY);
  } catch (e) {
    console.warn('Warning: Invalid BACKEND_SIGNER_PRIVATE_KEY:', e.message);
  }
}

let provider = null;
let tokenContract = null;
let distributorContract = null;

if (RPC_URL) {
  provider = new ethers.JsonRpcProvider(RPC_URL, CHAIN_ID, { staticNetwork: true });
  if (TOKEN_ADDRESS && ethers.isAddress(TOKEN_ADDRESS) && sharedDeployments.tokenAbi?.length) {
    tokenContract = new ethers.Contract(TOKEN_ADDRESS, sharedDeployments.tokenAbi, provider);
  }
  if (DISTRIBUTOR_ADDRESS && ethers.isAddress(DISTRIBUTOR_ADDRESS) && sharedDeployments.distributorAbi?.length) {
    distributorContract = new ethers.Contract(DISTRIBUTOR_ADDRESS, sharedDeployments.distributorAbi, provider);
  }
}

async function withRetry(fn, retries = 2, delayMs = 250) {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (i < retries) await new Promise((r) => setTimeout(r, delayMs * (i + 1)));
    }
  }
  throw lastErr;
}

// Simple in-memory rate limiter for /tap (max 20 req per 10s per user)
const tapRateMap = new Map();
function tapRateLimit(req, res, next) {
  const key = req.userAddress || req.ip;
  const now = Date.now();
  const windowMs = 10000;
  const hits = (tapRateMap.get(key) || []).filter((t) => now - t < windowMs);
  if (hits.length >= 20) {
    return res.status(429).json({ error: 'Too many taps too quickly. Please slow down.' });
  }
  hits.push(now);
  tapRateMap.set(key, hits);
  next();
}

function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Missing Authorization header' });
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.userAddress = payload.address;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session token. Please sign in again.' });
  }
}

function requireAdmin(req, res, next) {
  const adminAddress = (process.env.ADMIN_ADDRESS || '').toLowerCase();
  if (!adminAddress) return res.status(500).json({ error: 'ADMIN_ADDRESS not configured on server' });
  if (req.userAddress !== adminAddress) return res.status(403).json({ error: 'Forbidden: admin wallet required' });
  next();
}

// ---- HEALTH & TOKEN ENDPOINTS ----

app.get('/health', async (req, res) => {
  let rpcConnected = false;
  let blockNumber = null;
  if (provider) {
    try {
      blockNumber = await provider.getBlockNumber();
      rpcConnected = true;
    } catch {
      rpcConnected = false;
    }
  }
  res.json({
    status: 'ok',
    network: 'sepolia',
    chainId: CHAIN_ID,
    rpcConnected,
    blockNumber,
    dbConnected: true,
    dbType: 'sqlite',
    signerConfigured: Boolean(signerWallet),
    signerAddress: signerWallet ? signerWallet.address : null,
    adminAddress: process.env.ADMIN_ADDRESS || null,
    tokenAddress: TOKEN_ADDRESS || null,
    distributorAddress: DISTRIBUTOR_ADDRESS || null,
  });
});

let tokenInfoCache = { data: null, expiresAt: 0 };
let tokenInfoInFlight = null;

app.get('/token/info', async (req, res) => {
  if (!tokenContract) {
    return res.json({
      deployed: false,
      tokenAddress: null,
      distributorAddress: null,
      name: 'AETHERON TOKEN',
      symbol: 'ATH',
      decimals: '18',
      totalSupply: '0',
      maxSupply: ethers.parseEther('1000000').toString(),
      paused: false,
      owner: process.env.ADMIN_ADDRESS || null,
      distributorBalance: '0',
    });
  }
  try {
    if (tokenInfoCache.data && Date.now() < tokenInfoCache.expiresAt) {
      return res.json(tokenInfoCache.data);
    }

    if (!tokenInfoInFlight) {
      tokenInfoInFlight = (async () => {
        const data = {
          tokenAddress: TOKEN_ADDRESS,
          distributorAddress: DISTRIBUTOR_ADDRESS || null,
        };
        const calls = [
          ['name', () => tokenContract.name()],
          ['symbol', () => tokenContract.symbol()],
          ['decimals', () => tokenContract.decimals()],
          ['totalSupply', () => tokenContract.totalSupply()],
          ['maxSupply', () => tokenContract.cap()],
          ['paused', () => tokenContract.paused()],
          ['owner', () => tokenContract.owner()],
        ];
        if (DISTRIBUTOR_ADDRESS && ethers.isAddress(DISTRIBUTOR_ADDRESS)) {
          calls.push(['distributorBalance', () => tokenContract.balanceOf(DISTRIBUTOR_ADDRESS)]);
        }
        for (const [key, fn] of calls) {
          const result = await withRetry(fn);
          data[key] = typeof result === 'bigint' ? result.toString() : result?.toString ? result.toString() : result;
        }
        return data;
      })();
    }

    const data = await tokenInfoInFlight;
    tokenInfoInFlight = null;
    tokenInfoCache = { data, expiresAt: Date.now() + 15000 };
    res.json(data);
  } catch (err) {
    tokenInfoInFlight = null;
    console.error('Unexpected /token/info error:', err);
    res.status(502).json({ error: err.shortMessage || err.message || 'Failed to fetch live token info from Sepolia' });
  }
});

app.get('/balance/:address', async (req, res) => {
  const { address } = req.params;
  if (!ethers.isAddress(address)) return res.status(400).json({ error: 'Invalid address' });
  if (!tokenContract) {
    let ethBalance = 0n;
    if (provider) {
      try {
        ethBalance = await withRetry(() => provider.getBalance(address));
      } catch {
        ethBalance = 0n;
      }
    }
    return res.json({
      address,
      deployed: false,
      balance: '0',
      ethBalance: ethBalance.toString(),
    });
  }
  try {
    const [balance, ethBalance] = await Promise.all([
      withRetry(() => tokenContract.balanceOf(address)),
      withRetry(() => provider.getBalance(address)),
    ]);
    res.json({
      address,
      balance: balance.toString(),
      ethBalance: ethBalance.toString(),
    });
  } catch (err) {
    res.status(502).json({ error: err.shortMessage || 'Failed to fetch balance from Sepolia' });
  }
});

app.get('/allowance/:owner/:spender', async (req, res) => {
  const { owner, spender } = req.params;
  if (!ethers.isAddress(owner) || !ethers.isAddress(spender)) {
    return res.status(400).json({ error: 'Invalid address(es)' });
  }
  if (!tokenContract) return res.status(503).json({ error: 'Token contract not configured' });
  try {
    const allowance = await withRetry(() => tokenContract.allowance(owner, spender));
    res.json({ owner, spender, allowance: allowance.toString() });
  } catch (err) {
    res.status(502).json({ error: 'Failed to fetch allowance from Sepolia' });
  }
});

// ---- AUTH ENDPOINTS (nonce + JWT) ----

app.get('/auth/nonce/:address', (req, res) => {
  const address = req.params.address.toLowerCase();
  if (!ethers.isAddress(address)) return res.status(400).json({ error: 'Invalid wallet address' });
  const nonce = crypto.randomUUID();
  const expiresAt = Date.now() + 5 * 60 * 1000;
  db.saveAuthNonce(address, nonce, expiresAt);
  res.json({ nonce, expiresAt });
});

app.post('/auth/verify', (req, res) => {
  const { address, signature, message } = req.body || {};
  if (!address || !signature || !message) {
    return res.status(400).json({ error: 'Missing address, signature, or message' });
  }
  if (!ethers.isAddress(address)) return res.status(400).json({ error: 'Invalid wallet address' });

  const record = db.getAuthNonce(address.toLowerCase());
  if (!record) return res.status(401).json({ error: 'No pending sign-in request. Request a nonce first.' });
  if (Date.now() > record.expiresAt) {
    db.deleteAuthNonce(address.toLowerCase());
    return res.status(401).json({ error: 'Sign-in nonce expired. Please try again.' });
  }

  let recovered;
  try {
    recovered = ethers.verifyMessage(message, signature);
  } catch {
    return res.status(401).json({ error: 'Invalid signature format' });
  }
  if (recovered.toLowerCase() !== address.toLowerCase()) {
    return res.status(401).json({ error: 'Signature does not match address' });
  }
  if (!message.includes(record.nonce)) {
    return res.status(401).json({ error: 'Signed message must include the server-issued nonce' });
  }

  db.deleteAuthNonce(address.toLowerCase());
  const token = jwt.sign({ address: address.toLowerCase() }, JWT_SECRET, { expiresIn: '24h' });
  res.json({ token });
});

function getUtcDateStr(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return d.toISOString().slice(0, 10);
}

function getNextUtcMidnightMs() {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0, 0);
}

function verifyAutoTaskRule(task, user, todayUtc) {
  const rule = String(task.autoRule || '').trim();
  if (!rule) {
    return { ok: false, error: 'Task has no automatic verification rule configured.' };
  }
  const [kind, rawParam] = rule.split(':');
  const param = Number(rawParam || 1);

  if (kind === 'taps_today') {
    const count = user.tapDate === todayUtc ? user.tapCount : 0;
    if (count < param) {
      return { ok: false, error: `Complete ${param} taps today first (currently ${count}/${param}).` };
    }
    return { ok: true };
  }
  if (kind === 'daily_checkin') {
    if (user.dailyRewardDate !== todayUtc) {
      return { ok: false, error: 'Claim today’s daily reward on the Daily tab first.' };
    }
    return { ok: true };
  }
  if (kind === 'referral') {
    const invited = db.getReferralsForUser(user.address).length;
    if (invited < param) {
      return { ok: false, error: `Invite at least ${param} friend(s) first (currently ${invited}/${param}).` };
    }
    return { ok: true };
  }
  return { ok: false, error: `Unsupported auto-verification rule: ${rule}` };
}

// ---- TAP-TO-EARN ENDPOINTS ----

app.get('/user/:address', (req, res) => {
  const { address } = req.params;
  if (!ethers.isAddress(address)) return res.status(400).json({ error: 'Invalid wallet address' });
  const cfg = db.getConfig();
  let user = db.getOrCreateUser(address, cfg);
  user = db.regenEnergy(user, cfg);
  const today = getUtcDateStr(0);
  const yesterday = getUtcDateStr(-1);
  if (user.tapDate !== today) {
    user.tapDate = today;
    user.tapCount = 0;
  }
  db.saveUser(user);

  const claimedToday = user.dailyRewardDate === today;
  const streakActive = user.dailyRewardDate === today || user.dailyRewardDate === yesterday;
  const effectiveStreak = streakActive ? user.dailyRewardStreak : 0;

  res.json({
    address: user.address,
    points: user.points,
    energy: user.energy,
    energyMax: cfg.energyMax,
    energyPerTap: cfg.energyPerTap,
    pointsPerTap: cfg.pointsPerTap,
    energyRegenPerMinute: cfg.energyRegenPerMinute,
    tapsToday: user.tapCount,
    dailyTapLimit: cfg.dailyTapLimit,
    referralCode: user.referralCode,
    referredBy: user.referredBy,
    dailyRewardDate: user.dailyRewardDate,
    dailyRewardStreak: effectiveStreak,
    claimedToday,
    dailyRewards: cfg.dailyRewards,
    dailyCycleEnabled: cfg.dailyCycleEnabled,
    nextClaimAtUtc: getNextUtcMidnightMs(),
    dailyRewardHistory: db.getUserDailyHistory(user.address),
  });
});

app.post('/tap', requireAuth, tapRateLimit, (req, res) => {
  const cfg = db.getConfig();
  let user = db.getOrCreateUser(req.userAddress, cfg);
  user = db.regenEnergy(user, cfg);

  const today = new Date().toISOString().slice(0, 10);
  if (user.tapDate !== today) {
    user.tapDate = today;
    user.tapCount = 0;
  }
  if (user.tapCount >= cfg.dailyTapLimit) {
    db.saveUser(user);
    return res.status(429).json({ error: 'Daily tap limit reached' });
  }
  if (user.energy < cfg.energyPerTap) {
    db.saveUser(user);
    return res.status(400).json({ error: 'Not enough energy' });
  }

  user.energy -= cfg.energyPerTap;
  user.points += cfg.pointsPerTap;
  user.tapCount += 1;
  db.saveUser(user);

  res.json({
    points: user.points,
    energy: user.energy,
    energyMax: cfg.energyMax,
    tapsToday: user.tapCount,
    dailyTapLimit: cfg.dailyTapLimit,
  });
});

app.post('/daily-reward', requireAuth, (req, res) => {
  const cfg = db.getConfig();
  const today = getUtcDateStr(0);
  const yesterday = getUtcDateStr(-1);
  const result = db.claimDailyRewardTx(req.userAddress, today, yesterday, cfg.dailyRewards);

  if (result.error) {
    return res.status(result.status).json({ error: result.error });
  }

  res.json({
    points: result.points,
    streak: result.streak,
    rewardPoints: result.rewardPoints,
    dailyRewardDate: result.dailyRewardDate,
    claimedToday: true,
    dailyRewards: cfg.dailyRewards,
    nextClaimAtUtc: getNextUtcMidnightMs(),
    dailyRewardHistory: result.dailyRewardHistory,
    message: `Day ${result.streak} reward granted: +${result.rewardPoints} points!`,
  });
});

app.get('/referrals', (req, res) => {
  const addr = req.query.address ? String(req.query.address) : null;
  if (!addr || !ethers.isAddress(addr)) {
    return res.status(400).json({ error: 'Valid address query parameter required' });
  }
  const cfg = db.getConfig();
  const user = db.getOrCreateUser(addr, cfg);
  const invited = db.getReferralsForUser(addr);
  res.json({
    referralCode: user.referralCode,
    referredBy: user.referredBy,
    referralRewardPoints: cfg.referralRewardPoints,
    invitedCount: invited.length,
    invited,
  });
});

app.post('/referral', requireAuth, (req, res) => {
  const { referralCode } = req.body || {};
  if (!referralCode) return res.status(400).json({ error: 'Missing referralCode' });

  const cfg = db.getConfig();
  const user = db.getOrCreateUser(req.userAddress, cfg);
  if (user.referredBy || user.referralRewarded) {
    return res.status(400).json({ error: 'Already referred' });
  }

  const referrer = db.getUserByReferralCode(referralCode);
  if (!referrer) return res.status(404).json({ error: 'Referral code not found' });
  if (referrer.address.toLowerCase() === user.address.toLowerCase()) {
    return res.status(400).json({ error: 'Self-referral not allowed' });
  }

  user.referredBy = referrer.address;
  user.referralRewarded = true;
  user.points += cfg.referralRewardPoints;
  db.saveUser(user);

  const referrerFull = db.getOrCreateUser(referrer.address, cfg);
  referrerFull.points += cfg.referralRewardPoints;
  db.saveUser(referrerFull);

  res.json({ points: user.points, referredBy: user.referredBy, message: 'Referral linked and rewarded' });
});

app.get('/leaderboard', (req, res) => {
  const top = db.getLeaderboard(100);
  res.json(top.map((u, idx) => ({ rank: idx + 1, address: u.address, points: u.points })));
});

// ---- TASKS ENDPOINTS ----

app.get('/tasks', (req, res) => {
  const tasks = db.getTasks(true);
  const address = req.query.address ? String(req.query.address).toLowerCase() : null;
  let completionMap = {};
  if (address && ethers.isAddress(address)) {
    for (const c of db.getTaskCompletions(address)) {
      completionMap[c.taskId] = {
        status: c.status,
        proof: c.proof || '',
        rejectionReason: c.rejectionReason || '',
        rewarded: Boolean(c.rewarded),
      };
    }
  }
  res.json(
    tasks.map((t) => ({
      _id: t.id,
      id: t.id,
      title: t.title,
      description: t.description,
      rewardPoints: t.rewardPoints,
      type: t.type,
      link: t.link || '',
      verificationType: t.verificationType || (t.requiresApproval ? 'manual' : 'auto'),
      autoRule: t.autoRule || '',
      requiresApproval: (t.verificationType || (t.requiresApproval ? 'manual' : 'auto')) === 'manual',
      active: Boolean(t.active),
      completion: completionMap[t.id] || null,
    }))
  );
});

app.post('/tasks/:taskId/start', requireAuth, (req, res) => {
  const { taskId } = req.params;
  const task = db.getTaskById(taskId, true);
  if (!task) return res.status(404).json({ error: 'Task not found or inactive' });

  const existing = db.getTaskCompletion(req.userAddress, taskId);
  if (existing && (existing.status === 'approved' || existing.status === 'pending')) {
    return res.status(409).json({ error: `Task is already ${existing.status}` });
  }

  const completion = db.startTask(req.userAddress, taskId);
  res.json({
    taskId,
    status: completion.status,
    rewarded: Boolean(completion.rewarded),
  });
});

function handleTaskSubmit(req, res) {
  const { taskId } = req.params;
  const task = db.getTaskById(taskId, true);
  if (!task) return res.status(404).json({ error: 'Task not found or inactive' });

  const cfg = db.getConfig();
  const user = db.getOrCreateUser(req.userAddress, cfg);
  const vType = task.verificationType || (task.requiresApproval ? 'manual' : 'auto');
  const todayUtc = getUtcDateStr(0);

  if (vType === 'auto') {
    const check = verifyAutoTaskRule(task, user, todayUtc);
    if (!check.ok) {
      return res.status(400).json({ error: check.error });
    }
    const result = db.upsertTaskSubmissionTx({
      userAddress: req.userAddress,
      task,
      status: 'approved',
      proof: '',
      autoApprove: true,
    });
    if (result.conflict) {
      return res.status(result.statusCode).json({ error: result.error });
    }
    return res.json({
      taskId,
      status: result.completion.status,
      rewarded: Boolean(result.completion.rewarded),
      points: result.points,
    });
  }

  // Manual task: user must provide proof; NEVER auto-approved on submit
  const proof = req.body?.proof !== undefined ? String(req.body.proof).trim() : '';
  if (!proof) {
    return res.status(400).json({ error: 'Please enter proof (e.g. your @username or link) before submitting.' });
  }

  const result = db.upsertTaskSubmissionTx({
    userAddress: req.userAddress,
    task,
    status: 'pending',
    proof,
    autoApprove: false,
  });
  if (result.conflict) {
    return res.status(result.statusCode).json({ error: result.error });
  }

  return res.json({
    taskId,
    status: result.completion.status,
    proof: result.completion.proof,
    rewarded: false,
    points: result.points,
  });
}

app.post('/tasks/:taskId/submit', requireAuth, handleTaskSubmit);
app.post('/tasks/:taskId/complete', requireAuth, handleTaskSubmit);

// ---- AIRDROP STATUS & EIP-712 CLAIM SIGNATURE ----

app.get('/airdrop/status/:address', async (req, res) => {
  const address = req.params.address.toLowerCase();
  if (!ethers.isAddress(address)) return res.status(400).json({ error: 'Invalid address' });

  const cfg = db.getConfig();
  const user = db.getOrCreateUser(address, cfg);
  const tasksCompleted = db.getApprovedTaskCount(address);
  const claimedHistory = db.getAirdropClaims(address);

  const totalEarnedSht = Number((user.points * cfg.pointsToTokenRate).toFixed(4));
  let onChainClaimedSht = 0;
  let windowStart = null;
  let windowEnd = null;
  let perWalletCapSht = null;
  let distributorBalanceSht = null;

  if (distributorContract) {
    try {
      const [claimedWei, wStart, wEnd, capWei] = await Promise.all([
        withRetry(() => distributorContract.claimedBy(address)),
        withRetry(() => distributorContract.windowStart()),
        withRetry(() => distributorContract.windowEnd()),
        withRetry(() => distributorContract.perWalletCap()),
      ]);
      onChainClaimedSht = Number(ethers.formatEther(claimedWei));
      windowStart = Number(wStart);
      windowEnd = Number(wEnd);
      perWalletCapSht = Number(ethers.formatEther(capWei));
      if (tokenContract) {
        const distBal = await withRetry(() => tokenContract.balanceOf(DISTRIBUTOR_ADDRESS));
        distributorBalanceSht = Number(ethers.formatEther(distBal));
      }
    } catch (e) {
      console.warn('Warning: Failed to read distributor state:', e.shortMessage || e.message);
    }
  }

  const cappedTotal = perWalletCapSht !== null ? Math.min(totalEarnedSht, perWalletCapSht) : totalEarnedSht;
  const claimableSht = Math.max(0, Number((cappedTotal - onChainClaimedSht).toFixed(4)));
  const eligible =
    user.points >= cfg.minAirdropPoints &&
    tasksCompleted >= cfg.minTasksForClaim &&
    claimableSht > 0;

  res.json({
    address,
    points: user.points,
    tasksCompleted,
    minTasksForClaim: cfg.minTasksForClaim,
    minAirdropPoints: cfg.minAirdropPoints,
    pointsToTokenRate: cfg.pointsToTokenRate,
    eligible,
    estimatedTokens: claimableSht,
    claimableSht,
    onChainClaimedSht,
    perWalletCapSht,
    distributorBalanceSht,
    windowStart,
    windowEnd,
    contractDeployed: Boolean(DISTRIBUTOR_ADDRESS && ethers.isAddress(DISTRIBUTOR_ADDRESS)),
    distributorAddress: DISTRIBUTOR_ADDRESS || null,
    claimedHistory,
  });
});

app.post('/airdrop/claim-signature', requireAuth, async (req, res) => {
  if (!signerWallet || !distributorContract || !DISTRIBUTOR_ADDRESS) {
    return res.status(503).json({
      error: 'Airdrop distributor or backend signer is not configured yet.',
    });
  }

  const cfg = db.getConfig();
  const user = db.getOrCreateUser(req.userAddress, cfg);
  const tasksCompleted = db.getApprovedTaskCount(req.userAddress);

  if (user.points < cfg.minAirdropPoints) {
    return res.status(400).json({ error: `Minimum ${cfg.minAirdropPoints} points required to claim.` });
  }
  if (tasksCompleted < cfg.minTasksForClaim) {
    return res.status(400).json({ error: `Complete at least ${cfg.minTasksForClaim} task before claiming.` });
  }

  const [nonce, claimedWei, perWalletCapWei] = await Promise.all([
    withRetry(() => distributorContract.nonces(req.userAddress)),
    withRetry(() => distributorContract.claimedBy(req.userAddress)),
    withRetry(() => distributorContract.perWalletCap()),
  ]);

  const totalEarnedWei = ethers.parseEther((user.points * cfg.pointsToTokenRate).toFixed(4));
  const cappedWei = totalEarnedWei > perWalletCapWei ? perWalletCapWei : totalEarnedWei;
  if (cappedWei <= claimedWei) {
    return res.status(400).json({ error: 'No new claimable SHT available for this wallet.' });
  }
  const amountWei = cappedWei - claimedWei;
  const deadline = Math.floor(Date.now() / 1000) + 15 * 60; // 15 min

  const domain = {
    name: 'SHT Airdrop Distributor',
    version: '1',
    chainId: CHAIN_ID,
    verifyingContract: DISTRIBUTOR_ADDRESS,
  };
  const types = {
    Claim: [
      { name: 'user', type: 'address' },
      { name: 'amount', type: 'uint256' },
      { name: 'nonce', type: 'uint256' },
      { name: 'deadline', type: 'uint256' },
    ],
  };
  const value = {
    user: ethers.getAddress(req.userAddress),
    amount: amountWei,
    nonce,
    deadline,
  };

  const signature = await signerWallet.signTypedData(domain, types, value);
  res.json({
    amountWei: amountWei.toString(),
    amountSht: ethers.formatEther(amountWei),
    nonce: Number(nonce),
    deadline,
    signature,
    distributorAddress: DISTRIBUTOR_ADDRESS,
  });
});

app.post('/airdrop/confirm-claim', requireAuth, async (req, res) => {
  const { txHash } = req.body || {};
  if (!txHash || !/^0x[a-fA-F0-9]{64}$/.test(txHash)) {
    return res.status(400).json({ error: 'Valid txHash is required' });
  }
  if (!provider || !distributorContract) {
    return res.status(503).json({ error: 'Sepolia provider/distributor not configured' });
  }
  const receipt = await withRetry(() => provider.getTransactionReceipt(txHash));
  if (!receipt || receipt.status !== 1) {
    return res.status(400).json({ error: 'Transaction not confirmed on-chain' });
  }

  for (const log of receipt.logs) {
    if (log.address.toLowerCase() === DISTRIBUTOR_ADDRESS.toLowerCase()) {
      try {
        const parsed = distributorContract.interface.parseLog(log);
        if (parsed?.name === 'Claimed' && parsed.args.user.toLowerCase() === req.userAddress.toLowerCase()) {
          db.recordAirdropClaim({
            userAddress: req.userAddress,
            amountWei: parsed.args.amount.toString(),
            amountSht: ethers.formatEther(parsed.args.amount),
            nonce: Number(parsed.args.nonce),
            txHash,
          });
          return res.json({ recorded: true, txHash });
        }
      } catch {
        // ignore non-matching logs
      }
    }
  }
  return res.status(400).json({ error: 'No matching Claimed event found in transaction receipt' });
});

// ---- PROTECTED ADMIN ENDPOINTS ----

app.get('/admin/config', requireAuth, requireAdmin, (req, res) => {
  res.json(db.getConfig());
});

app.put('/admin/config', requireAuth, requireAdmin, (req, res) => {
  const payload = req.body?.updates || req.body || {};
  const updated = db.updateConfig(payload);
  db.logAdminAction(req.userAddress, 'UPDATE_CONFIG', 'config', JSON.stringify(payload).slice(0, 200));
  res.json(updated);
});

app.get('/admin/users', requireAuth, requireAdmin, (req, res) => {
  res.json(db.getAllUsers(200));
});

app.get('/admin/tasks', requireAuth, requireAdmin, (req, res) => {
  res.json(
    db.getTasks(false).map((t) => ({
      ...t,
      _id: t.id,
      active: Boolean(t.active),
      requiresApproval: (t.verificationType || (t.requiresApproval ? 'manual' : 'auto')) === 'manual',
    }))
  );
});

app.post('/admin/tasks', requireAuth, requireAdmin, (req, res) => {
  const { title, description, rewardPoints, type, link, verificationType, autoRule, requiresApproval, active } =
    req.body || {};
  const pts = Number(rewardPoints);
  if (!title || !String(title).trim() || !Number.isFinite(pts) || pts < 1) {
    return res.status(400).json({ error: 'Invalid task title or rewardPoints' });
  }
  const vType = verificationType || (requiresApproval === false ? 'auto' : 'manual');
  const task = db.createTask({
    title: String(title).trim(),
    description,
    rewardPoints: Math.floor(pts),
    type,
    link,
    verificationType: vType,
    autoRule,
    requiresApproval: vType === 'manual',
    active,
  });
  db.logAdminAction(req.userAddress, 'CREATE_TASK', task.id, `Created "${task.title}" (${vType}, +${task.rewardPoints} pts)`);
  res.status(201).json({ ...task, _id: task.id, active: Boolean(task.active) });
});

app.put('/admin/tasks/:taskId', requireAuth, requireAdmin, (req, res) => {
  const { taskId } = req.params;
  const updated = db.updateTask(taskId, req.body || {});
  if (!updated) return res.status(404).json({ error: 'Task not found' });
  db.logAdminAction(req.userAddress, 'UPDATE_TASK', taskId, `Updated "${updated.title}" (active=${Boolean(updated.active)})`);
  res.json({ ...updated, _id: updated.id, active: Boolean(updated.active) });
});

app.delete('/admin/tasks/:taskId', requireAuth, requireAdmin, (req, res) => {
  const { taskId } = req.params;
  const existing = db.getTaskById(taskId, false);
  if (!existing) return res.status(404).json({ error: 'Task not found' });
  db.deleteTask(taskId);
  db.logAdminAction(req.userAddress, 'DELETE_TASK', taskId, `Deleted "${existing.title}"`);
  res.json({ deleted: true, taskId });
});

app.get('/admin/tasks/submissions', requireAuth, requireAdmin, (req, res) => {
  const statusFilter = req.query.status ? String(req.query.status) : null;
  res.json(db.getTaskSubmissions(statusFilter));
});

app.post('/admin/tasks/:taskId/approve', requireAuth, requireAdmin, (req, res) => {
  const { taskId } = req.params;
  const { targetAddress } = req.body || {};
  if (!ethers.isAddress(targetAddress || '')) return res.status(400).json({ error: 'Invalid targetAddress' });

  const result = db.approveTaskSubmissionTx(req.userAddress, targetAddress, taskId);
  if (result.error) return res.status(result.statusCode).json({ error: result.error });
  res.json(result);
});

app.post('/admin/tasks/:taskId/reject', requireAuth, requireAdmin, (req, res) => {
  const { taskId } = req.params;
  const { targetAddress, reason } = req.body || {};
  if (!ethers.isAddress(targetAddress || '')) return res.status(400).json({ error: 'Invalid targetAddress' });

  const result = db.rejectTaskSubmissionTx(req.userAddress, targetAddress, taskId, reason || '');
  if (result.error) return res.status(result.statusCode).json({ error: result.error });
  res.json(result);
});

app.get('/admin/audit-logs', requireAuth, requireAdmin, (req, res) => {
  res.json(db.getAdminAuditLogs(100));
});

// Global JSON error handler
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

if (require.main === module) {
  try {
    db.getDb();
    console.log('SQLite database ready:', process.env.SQLITE_PATH || 'backend/sht.db');
  } catch (e) {
    console.error('SQLite init failed:', e.message);
    process.exit(1);
  }
  app.listen(PORT, () => {
    console.log(`SHT backend listening on http://localhost:${PORT} (network: sepolia, chainId: ${CHAIN_ID})`);
  });
}

module.exports = { app, db };
