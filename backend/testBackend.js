'use strict';
// backend/testBackend.js — Mocha + Supertest tests for SQLite-based JWT backend

const assert = require('assert');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const path = require('path');
const fs = require('fs');

// Use a separate temp DB for tests
const TEST_DB_PATH = path.join(__dirname, 'test_sht.db');
process.env.SQLITE_PATH = TEST_DB_PATH;
process.env.LOCAL_MODE = 'TRUE';
process.env.CHAIN_ID = '11155111';
process.env.JWT_SECRET = 'test-jwt-secret-not-for-prod';

// Admin wallet address (we fake-sign JWTs, no real MetaMask needed)
const ADMIN_ADDR = '0xfce4781272ac916c4D0873Badc693c9F684329F2';
process.env.ADMIN_ADDRESS = ADMIN_ADDR;

// Delete test DB before running
if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH);

const { app, db: dbModule } = require('./index');

/** Create a JWT signed as a given address */
function makeJwt(address) {
  return jwt.sign({ address: address.toLowerCase() }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

function authHeader(address) {
  return { Authorization: `Bearer ${makeJwt(address)}` };
}

const USER_ADDR = '0x35152196cA25847B0a3A58f82c1deA4cA8dB089e';
const USER2_ADDR = '0xcf029F426D9e73513DbE57d059f3AE12f05BEDe0';

describe('Shahzaib Token (SHT) Tap-to-Earn Backend Tests', function () {
  this.timeout(30000);

  after(() => {
    // Clean up test DB
    try { if (fs.existsSync(TEST_DB_PATH)) fs.unlinkSync(TEST_DB_PATH); } catch {}
  });

  // ---- Health ----
  it('GET /health returns sepolia network status with SQLite', async () => {
    const res = await request(app).get('/health');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.status, 'ok');
    assert.strictEqual(res.body.network, 'sepolia');
    assert.strictEqual(res.body.dbConnected, true);
    assert.strictEqual(res.body.dbType, 'sqlite');
  });

  // ---- User creation ----
  it('GET /user/:address creates user on first visit', async () => {
    const res = await request(app).get(`/user/${USER_ADDR}`);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.address, USER_ADDR.toLowerCase());
    assert.strictEqual(res.body.points, 0);
    assert.ok(res.body.energy > 0);
    assert.ok(res.body.referralCode);
    assert.strictEqual(res.body.referralCode.length, 6);
  });

  // ---- Auth ----
  it('POST /tap without JWT returns 401', async () => {
    const res = await request(app).post('/tap').send({});
    assert.strictEqual(res.status, 401);
  });

  it('POST /daily-reward without JWT returns 401', async () => {
    const res = await request(app).post('/daily-reward').send({});
    assert.strictEqual(res.status, 401);
  });

  // ---- Tap flow ----
  it('POST /tap awards points and deducts energy', async () => {
    const res = await request(app).post('/tap').set(authHeader(USER_ADDR)).send({});
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.points, 10);
    assert.strictEqual(res.body.energy, 95);
    assert.strictEqual(res.body.tapsToday, 1);
  });

  it('POST /tap accumulates points across multiple taps', async () => {
    // 2nd tap
    const res = await request(app).post('/tap').set(authHeader(USER_ADDR)).send({});
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.points, 20);
    assert.strictEqual(res.body.tapsToday, 2);
  });

  it('Enforces daily tap limit', async () => {
    // Force tapCount to 100 in DB
    const dbInst = require('./db');
    const user = dbInst.getOrCreateUser(USER_ADDR, dbInst.getConfig());
    user.tapCount = 100;
    user.tapDate = new Date().toISOString().slice(0, 10);
    dbInst.saveUser(user);

    const res = await request(app).post('/tap').set(authHeader(USER_ADDR)).send({});
    assert.strictEqual(res.status, 429);
    assert.ok(res.body.error.includes('Daily tap limit'));

    // Reset for next tests
    user.tapCount = 2;
    dbInst.saveUser(user);
  });

  it('Energy regenerates based on server-side lastEnergyUpdate', async () => {
    const dbInst = require('./db');
    const user = dbInst.getOrCreateUser(USER_ADDR, dbInst.getConfig());
    user.energy = 50;
    user.lastEnergyUpdate = Date.now() - 3 * 60 * 1000; // 3 minutes ago
    dbInst.saveUser(user);

    const res = await request(app).get(`/user/${USER_ADDR}`);
    assert.strictEqual(res.status, 200);
    // 50 + 3 * 10 = 80
    assert.strictEqual(res.body.energy, 80);
  });

  // ---- Daily reward ----
  it('POST /daily-reward grants streak=1, +50pts on first claim', async () => {
    // Reset daily reward for clean test
    const dbInst = require('./db');
    const user = dbInst.getOrCreateUser(USER_ADDR, dbInst.getConfig());
    user.dailyRewardDate = null;
    user.dailyRewardStreak = 0;
    dbInst.saveUser(user);

    const res = await request(app).post('/daily-reward').set(authHeader(USER_ADDR)).send({});
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.streak, 1);
    assert.strictEqual(res.body.rewardPoints, 50);
    assert.ok(res.body.message.includes('Day 1'));
    assert.ok(res.body.dailyRewardHistory.length >= 1);
  });

  it('POST /daily-reward returns 429 when already claimed today', async () => {
    const res = await request(app).post('/daily-reward').set(authHeader(USER_ADDR)).send({});
    assert.strictEqual(res.status, 429);
    assert.ok(res.body.error.includes('already claimed'));
  });

  // ---- Referrals ----
  it('Referral: prevents self-referral, rewards both parties once, blocks duplicates', async () => {
    // Init user2
    const r1 = await request(app).get(`/user/${USER2_ADDR}`);
    const refCode = r1.body.referralCode;
    assert.ok(refCode);

    // Self-referral blocked
    const selfRes = await request(app)
      .post('/referral')
      .set(authHeader(USER2_ADDR))
      .send({ referralCode: refCode });
    assert.strictEqual(selfRes.status, 400);
    assert.ok(selfRes.body.error.includes('Self-referral'));

    // Valid referral: USER_ADDR uses USER2_ADDR's code
    const validRes = await request(app)
      .post('/referral')
      .set(authHeader(USER_ADDR))
      .send({ referralCode: refCode });
    assert.strictEqual(validRes.status, 200);

    // Duplicate blocked
    const dupRes = await request(app)
      .post('/referral')
      .set(authHeader(USER_ADDR))
      .send({ referralCode: refCode });
    assert.strictEqual(dupRes.status, 400);
    assert.ok(dupRes.body.error.includes('Already referred'));
  });

  // ---- Tasks ----
  it('GET /tasks returns 5 seeded tasks', async () => {
    const res = await request(app).get('/tasks');
    assert.strictEqual(res.status, 200);
    assert.ok(Array.isArray(res.body));
    assert.strictEqual(res.body.length, 5);
    assert.ok(res.body.some((t) => t.title.includes('Shahzaib Token')));
    assert.ok(res.body.some((t) => t.title.includes('Telegram')));
  });

  it('Task completion awards points and blocks duplicates', async () => {
    const tasksRes = await request(app).get('/tasks');
    const freeTask = tasksRes.body.find((t) => !t.requiresApproval);
    assert.ok(freeTask, 'No auto-approve task found');

    const compRes = await request(app)
      .post(`/tasks/${freeTask._id}/complete`)
      .set(authHeader(USER2_ADDR))
      .send({});
    assert.strictEqual(compRes.status, 200);
    assert.strictEqual(compRes.body.status, 'approved');
    assert.strictEqual(compRes.body.rewarded, true);
    assert.ok(compRes.body.points >= freeTask.rewardPoints);

    // Duplicate blocked
    const dupRes = await request(app)
      .post(`/tasks/${freeTask._id}/complete`)
      .set(authHeader(USER2_ADDR))
      .send({});
    assert.strictEqual(dupRes.status, 409);
  });

  // ---- Admin ----
  it('Admin endpoints: non-admin rejected (403), admin can update config and create tasks', async () => {
    // Non-admin rejected
    const forbidden = await request(app)
      .put('/admin/config')
      .set(authHeader(USER_ADDR))
      .send({ pointsPerTap: 999 });
    assert.strictEqual(forbidden.status, 403);

    // Admin updates config
    const cfgRes = await request(app)
      .put('/admin/config')
      .set(authHeader(ADMIN_ADDR))
      .send({ pointsPerTap: 15 });
    assert.strictEqual(cfgRes.status, 200);
    assert.strictEqual(cfgRes.body.pointsPerTap, 15);

    // Verify via GET /admin/config
    const getCfgRes = await request(app).get('/admin/config').set(authHeader(ADMIN_ADDR));
    assert.strictEqual(getCfgRes.status, 200);
    assert.strictEqual(getCfgRes.body.pointsPerTap, 15);

    // Admin creates a new task
    const taskRes = await request(app)
      .post('/admin/tasks')
      .set(authHeader(ADMIN_ADDR))
      .send({ title: 'Admin Test Task', rewardPoints: 200, requiresApproval: true });
    assert.strictEqual(taskRes.status, 201);
    assert.strictEqual(taskRes.body.title, 'Admin Test Task');
    const taskId = taskRes.body.id || taskRes.body._id;
    assert.ok(taskId);

    // User submits task (pending approval since requiresApproval=true)
    const compRes = await request(app)
      .post(`/tasks/${taskId}/complete`)
      .set(authHeader(USER2_ADDR))
      .send({ proof: '@test' });
    assert.strictEqual(compRes.status, 200);
    assert.strictEqual(compRes.body.status, 'pending');
    assert.strictEqual(compRes.body.rewarded, false);

    // Admin approves task
    const approveRes = await request(app)
      .post(`/admin/tasks/${taskId}/approve`)
      .set(authHeader(ADMIN_ADDR))
      .send({ targetAddress: USER2_ADDR });
    assert.strictEqual(approveRes.status, 200);
    assert.strictEqual(approveRes.body.status, 'approved');
  });

  // ---- Leaderboard & Airdrop ----
  it('GET /leaderboard returns sorted players, GET /airdrop/status returns eligibility', async () => {
    const lbRes = await request(app).get('/leaderboard');
    assert.strictEqual(lbRes.status, 200);
    assert.ok(Array.isArray(lbRes.body));
    assert.ok(lbRes.body.length >= 2);
    // Ensure sorted descending
    for (let i = 0; i < lbRes.body.length - 1; i++) {
      assert.ok(lbRes.body[i].points >= lbRes.body[i + 1].points);
    }

    const statusRes = await request(app).get(`/airdrop/status/${USER_ADDR}`);
    assert.strictEqual(statusRes.status, 200);
    assert.strictEqual(statusRes.body.contractDeployed, false);
    assert.ok('eligible' in statusRes.body);
  });

  // ---- Auth nonce flow ----
  it('GET /auth/nonce returns a UUID nonce, POST /auth/verify fails with wrong sig', async () => {
    const nonceRes = await request(app).get(`/auth/nonce/${USER_ADDR}`);
    assert.strictEqual(nonceRes.status, 200);
    assert.ok(nonceRes.body.nonce);
    assert.ok(nonceRes.body.expiresAt > Date.now());

    // Verify with wrong signature → 401
    const badVerify = await request(app).post('/auth/verify').send({
      address: USER_ADDR,
      signature: '0xinvalidsignature',
      message: `Sign in to SHT\n\nNonce: ${nonceRes.body.nonce}`,
    });
    assert.strictEqual(badVerify.status, 401);
  });
});
