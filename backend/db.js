// backend/db.js — SQLite database layer
const Database = require('better-sqlite3');
const path = require('path');
const crypto = require('crypto');

const DB_PATH = process.env.SQLITE_PATH || path.join(__dirname, 'sht.db');
const DEFAULT_DAILY_REWARDS = [50, 75, 100, 125, 150, 200, 300];

let db;
function getDb() {
  if (!db) {
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    initSchema();
  }
  return db;
}

function safeAddColumn(table, columnDef) {
  try {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${columnDef}`);
  } catch {
    // Column already exists
  }
}

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      pointsPerTap INTEGER NOT NULL DEFAULT 10,
      energyMax INTEGER NOT NULL DEFAULT 100,
      energyPerTap INTEGER NOT NULL DEFAULT 5,
      energyRegenPerMinute INTEGER NOT NULL DEFAULT 10,
      dailyTapLimit INTEGER NOT NULL DEFAULT 100,
      dailyRewardBasePoints INTEGER NOT NULL DEFAULT 50,
      dailyRewardsJson TEXT NOT NULL DEFAULT '[50,75,100,125,150,200,300]',
      dailyCycleEnabled INTEGER NOT NULL DEFAULT 1,
      referralRewardPoints INTEGER NOT NULL DEFAULT 100,
      pointsToTokenRate REAL NOT NULL DEFAULT 0.1,
      minAirdropPoints INTEGER NOT NULL DEFAULT 100,
      minTasksForClaim INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS users (
      address TEXT PRIMARY KEY,
      points INTEGER NOT NULL DEFAULT 0,
      energy INTEGER NOT NULL DEFAULT 100,
      lastEnergyUpdate INTEGER,
      tapDate TEXT,
      tapCount INTEGER NOT NULL DEFAULT 0,
      dailyRewardDate TEXT,
      dailyRewardStreak INTEGER NOT NULL DEFAULT 0,
      referralCode TEXT UNIQUE,
      referredBy TEXT,
      referralRewarded INTEGER NOT NULL DEFAULT 0,
      createdAt INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
    );

    CREATE TABLE IF NOT EXISTS daily_reward_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      userAddress TEXT NOT NULL,
      day INTEGER NOT NULL,
      points INTEGER NOT NULL,
      claimedAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      rewardPoints INTEGER NOT NULL DEFAULT 50,
      type TEXT NOT NULL DEFAULT 'social',
      link TEXT DEFAULT '',
      verificationType TEXT NOT NULL DEFAULT 'manual',
      autoRule TEXT DEFAULT '',
      requiresApproval INTEGER NOT NULL DEFAULT 1,
      active INTEGER NOT NULL DEFAULT 1,
      createdAt INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
    );

    CREATE TABLE IF NOT EXISTS task_completions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      userAddress TEXT NOT NULL,
      taskId TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      proof TEXT DEFAULT '',
      rejectionReason TEXT DEFAULT '',
      reviewedBy TEXT DEFAULT '',
      reviewedAt INTEGER,
      rewarded INTEGER NOT NULL DEFAULT 0,
      completedAt INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
      updatedAt INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
      UNIQUE (userAddress, taskId)
    );

    CREATE TABLE IF NOT EXISTS auth_nonces (
      address TEXT PRIMARY KEY,
      nonce TEXT NOT NULL,
      expiresAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS airdrop_claims (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      userAddress TEXT NOT NULL,
      amountWei TEXT NOT NULL,
      amountSht TEXT NOT NULL,
      nonce INTEGER NOT NULL,
      txHash TEXT UNIQUE NOT NULL,
      claimedAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      adminAddress TEXT NOT NULL,
      action TEXT NOT NULL,
      target TEXT DEFAULT '',
      details TEXT DEFAULT '',
      createdAt INTEGER NOT NULL
    );
  `);

  // Safe migrations for existing databases
  safeAddColumn('config', "dailyRewardsJson TEXT NOT NULL DEFAULT '[50,75,100,125,150,200,300]'");
  safeAddColumn('config', 'dailyCycleEnabled INTEGER NOT NULL DEFAULT 1');
  safeAddColumn('tasks', "link TEXT DEFAULT ''");
  safeAddColumn('tasks', "verificationType TEXT NOT NULL DEFAULT 'manual'");
  safeAddColumn('tasks', "autoRule TEXT DEFAULT ''");
  safeAddColumn('task_completions', "rejectionReason TEXT DEFAULT ''");
  safeAddColumn('task_completions', "reviewedBy TEXT DEFAULT ''");
  safeAddColumn('task_completions', 'reviewedAt INTEGER');
  safeAddColumn('task_completions', 'updatedAt INTEGER');

  const cfg = db.prepare('SELECT id FROM config WHERE id = 1').get();
  if (!cfg) {
    db.prepare('INSERT INTO config (id) VALUES (1)').run();
  }

  const taskCount = db.prepare('SELECT COUNT(*) as c FROM tasks').get().c;
  if (taskCount === 0) {
    const defaultTasks = [
      {
        title: 'Follow Shahzaib Token on X',
        description: 'Follow the official SHT account on X and submit your @handle.',
        rewardPoints: 50,
        type: 'social',
        link: 'https://x.com',
        verificationType: 'manual',
        autoRule: '',
        requiresApproval: 1,
      },
      {
        title: 'Join SHT Telegram Community',
        description: 'Join our Telegram group and submit your Telegram @username.',
        rewardPoints: 75,
        type: 'social',
        link: 'https://t.me',
        verificationType: 'manual',
        autoRule: '',
        requiresApproval: 1,
      },
      {
        title: 'Invite 1 Friend',
        description: 'Share your referral code and get at least 1 friend to join.',
        rewardPoints: 100,
        type: 'referral',
        link: '',
        verificationType: 'auto',
        autoRule: 'referral:1',
        requiresApproval: 0,
      },
      {
        title: 'Complete 10 Daily Taps',
        description: 'Tap the SHT coin at least 10 times today.',
        rewardPoints: 50,
        type: 'daily',
        link: '',
        verificationType: 'auto',
        autoRule: 'taps_today:10',
        requiresApproval: 0,
      },
      {
        title: 'Submit Community Feedback',
        description: 'Share feedback on Shahzaib Token and paste a link or note.',
        rewardPoints: 150,
        type: 'social',
        link: '',
        verificationType: 'manual',
        autoRule: '',
        requiresApproval: 1,
      },
    ];
    const insert = db.prepare(`
      INSERT INTO tasks (id, title, description, rewardPoints, type, link, verificationType, autoRule, requiresApproval, active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);
    for (const t of defaultTasks) {
      insert.run(
        crypto.randomUUID(),
        t.title,
        t.description,
        t.rewardPoints,
        t.type,
        t.link,
        t.verificationType,
        t.autoRule,
        t.requiresApproval
      );
    }
  } else {
    // Ensure legacy seeded X/Telegram tasks without autoRule require manual admin review
    db.prepare(`
      UPDATE tasks
      SET verificationType = 'manual', requiresApproval = 1
      WHERE (autoRule IS NULL OR autoRule = '')
        AND title IN ('Follow Shahzaib Token on X', 'Join SHT Telegram Community', 'Share SHT Referral Link')
    `).run();
    db.prepare(`
      UPDATE tasks
      SET verificationType = 'auto', autoRule = 'taps_today:10', requiresApproval = 0
      WHERE title = 'Complete 10 Daily Taps' AND (autoRule IS NULL OR autoRule = '')
    `).run();
  }
}

function parseDailyRewards(jsonStr) {
  try {
    const arr = JSON.parse(jsonStr);
    if (Array.isArray(arr) && arr.length === 7 && arr.every((n) => typeof n === 'number' && n >= 0)) {
      return arr;
    }
  } catch {
    // fallback
  }
  return [...DEFAULT_DAILY_REWARDS];
}

function getConfig() {
  const row = getDb().prepare('SELECT * FROM config WHERE id = 1').get();
  return {
    ...row,
    dailyRewards: parseDailyRewards(row.dailyRewardsJson),
    dailyCycleEnabled: Boolean(row.dailyCycleEnabled),
  };
}

function updateConfig(updates) {
  const d = getDb();
  const numericFields = [
    'pointsPerTap', 'energyMax', 'energyPerTap', 'energyRegenPerMinute',
    'dailyTapLimit', 'dailyRewardBasePoints', 'referralRewardPoints',
    'pointsToTokenRate', 'minAirdropPoints', 'minTasksForClaim',
  ];
  const cols = [];
  const vals = [];
  for (const key of numericFields) {
    if (updates[key] !== undefined && typeof updates[key] === 'number' && updates[key] >= 0) {
      cols.push(`${key} = ?`);
      vals.push(updates[key]);
    }
  }
  if (Array.isArray(updates.dailyRewards) && updates.dailyRewards.length === 7) {
    const clean = updates.dailyRewards.map((n) => Math.max(0, Math.floor(Number(n) || 0)));
    cols.push('dailyRewardsJson = ?');
    vals.push(JSON.stringify(clean));
  }
  if (typeof updates.dailyCycleEnabled === 'boolean') {
    cols.push('dailyCycleEnabled = ?');
    vals.push(updates.dailyCycleEnabled ? 1 : 0);
  }
  if (cols.length === 0) return getConfig();
  d.prepare(`UPDATE config SET ${cols.join(', ')} WHERE id = 1`).run(...vals);
  return getConfig();
}

function saveAuthNonce(address, nonce, expiresAt) {
  getDb().prepare('INSERT OR REPLACE INTO auth_nonces (address, nonce, expiresAt) VALUES (?, ?, ?)').run(
    address.toLowerCase(), nonce, expiresAt
  );
}

function getAuthNonce(address) {
  return getDb().prepare('SELECT * FROM auth_nonces WHERE address = ?').get(address.toLowerCase());
}

function deleteAuthNonce(address) {
  getDb().prepare('DELETE FROM auth_nonces WHERE address = ?').run(address.toLowerCase());
}

function generateReferralCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

function getOrCreateUser(address, cfg) {
  const d = getDb();
  const normalized = address.toLowerCase();
  let user = d.prepare('SELECT * FROM users WHERE address = ?').get(normalized);
  if (!user) {
    const code = generateReferralCode();
    const energyMax = cfg ? cfg.energyMax : 100;
    d.prepare(`
      INSERT INTO users (address, energy, referralCode, lastEnergyUpdate, createdAt)
      VALUES (?, ?, ?, ?, ?)
    `).run(normalized, energyMax, code, Date.now(), Date.now());
    user = d.prepare('SELECT * FROM users WHERE address = ?').get(normalized);
  }
  return user;
}

function regenEnergy(user, cfg) {
  const now = Date.now();
  const lastUpdate = user.lastEnergyUpdate || now;
  const minutes = Math.floor((now - lastUpdate) / 60000);
  if (minutes > 0) {
    const regen = minutes * cfg.energyRegenPerMinute;
    user.energy = Math.min(cfg.energyMax, user.energy + regen);
    user.lastEnergyUpdate = now;
  }
  return user;
}

function saveUser(user) {
  getDb().prepare(`
    UPDATE users SET
      points = ?, energy = ?, lastEnergyUpdate = ?, tapDate = ?, tapCount = ?,
      dailyRewardDate = ?, dailyRewardStreak = ?, referredBy = ?, referralRewarded = ?
    WHERE address = ?
  `).run(
    user.points, user.energy, user.lastEnergyUpdate, user.tapDate, user.tapCount,
    user.dailyRewardDate, user.dailyRewardStreak, user.referredBy, user.referralRewarded ? 1 : 0,
    user.address
  );
}

function getUserDailyHistory(address) {
  return getDb().prepare(
    'SELECT day, points, claimedAt FROM daily_reward_history WHERE userAddress = ? ORDER BY claimedAt ASC'
  ).all(address.toLowerCase());
}

function addDailyRewardHistory(address, day, points) {
  getDb().prepare(
    'INSERT INTO daily_reward_history (userAddress, day, points, claimedAt) VALUES (?, ?, ?, ?)'
  ).run(address.toLowerCase(), day, points, Date.now());
}

function claimDailyRewardTx(address, todayUtc, yesterdayUtc, dailyRewards) {
  const d = getDb();
  const normalized = address.toLowerCase();
  return d.transaction(() => {
    const cfg = getConfig();
    if (!cfg.dailyCycleEnabled) {
      return { error: 'Daily reward cycle is currently paused by the admin.', status: 403 };
    }
    let user = getOrCreateUser(normalized, cfg);
    user = regenEnergy(user, cfg);

    if (user.dailyRewardDate === todayUtc) {
      saveUser(user);
      return { error: 'Reward already claimed today', status: 429 };
    }

    const nextStreak = user.dailyRewardDate === yesterdayUtc ? (user.dailyRewardStreak % 7) + 1 : 1;
    const rewards = Array.isArray(dailyRewards) && dailyRewards.length === 7 ? dailyRewards : cfg.dailyRewards;
    const rewardPoints = Number(rewards[nextStreak - 1] ?? DEFAULT_DAILY_REWARDS[nextStreak - 1] ?? 50);

    user.points += rewardPoints;
    user.dailyRewardDate = todayUtc;
    user.dailyRewardStreak = nextStreak;
    saveUser(user);
    addDailyRewardHistory(normalized, nextStreak, rewardPoints);

    return {
      status: 200,
      points: user.points,
      streak: nextStreak,
      rewardPoints,
      dailyRewardDate: todayUtc,
      dailyRewardHistory: getUserDailyHistory(normalized),
    };
  })();
}

function getReferralsForUser(address) {
  return getDb().prepare(
    'SELECT address, points, createdAt FROM users WHERE referredBy = ? ORDER BY createdAt DESC'
  ).all(address.toLowerCase());
}

function getLeaderboard(limit = 100) {
  return getDb().prepare('SELECT address, points FROM users ORDER BY points DESC LIMIT ?').all(limit);
}

function getAllUsers(limit = 200) {
  return getDb().prepare(
    'SELECT address, points, energy, tapCount, dailyRewardStreak, referralCode, createdAt FROM users ORDER BY points DESC LIMIT ?'
  ).all(limit);
}

function getUserByReferralCode(code) {
  return getDb().prepare('SELECT * FROM users WHERE referralCode = ?').get(String(code).toUpperCase());
}

function getTasks(activeOnly = true) {
  if (activeOnly) {
    return getDb().prepare('SELECT * FROM tasks WHERE active = 1 ORDER BY createdAt DESC').all();
  }
  return getDb().prepare('SELECT * FROM tasks ORDER BY createdAt DESC').all();
}

function getTaskById(taskId, activeOnly = true) {
  if (activeOnly) {
    return getDb().prepare('SELECT * FROM tasks WHERE id = ? AND active = 1').get(taskId);
  }
  return getDb().prepare('SELECT * FROM tasks WHERE id = ?').get(taskId);
}

function createTask({ title, description, rewardPoints, type, link, verificationType, autoRule, requiresApproval, active }) {
  const id = crypto.randomUUID();
  const vType = verificationType === 'auto' ? 'auto' : 'manual';
  const reqApp = vType === 'manual' ? 1 : (requiresApproval ? 1 : 0);
  getDb().prepare(`
    INSERT INTO tasks (id, title, description, rewardPoints, type, link, verificationType, autoRule, requiresApproval, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    title,
    description || '',
    rewardPoints,
    type || 'social',
    link || '',
    vType,
    autoRule || '',
    reqApp,
    active !== false ? 1 : 0
  );
  return getDb().prepare('SELECT * FROM tasks WHERE id = ?').get(id);
}

function updateTask(taskId, updates) {
  const d = getDb();
  const existing = d.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId);
  if (!existing) return null;

  const title = updates.title !== undefined ? String(updates.title).trim() : existing.title;
  const description = updates.description !== undefined ? String(updates.description) : existing.description;
  const rewardPoints = updates.rewardPoints !== undefined ? Number(updates.rewardPoints) : existing.rewardPoints;
  const type = updates.type !== undefined ? String(updates.type) : existing.type;
  const link = updates.link !== undefined ? String(updates.link) : existing.link;
  const verificationType =
    updates.verificationType !== undefined
      ? updates.verificationType === 'auto'
        ? 'auto'
        : 'manual'
      : existing.verificationType;
  const autoRule = updates.autoRule !== undefined ? String(updates.autoRule) : existing.autoRule;
  const requiresApproval = verificationType === 'manual' ? 1 : 0;
  const active = updates.active !== undefined ? (updates.active ? 1 : 0) : existing.active;

  d.prepare(`
    UPDATE tasks
    SET title = ?, description = ?, rewardPoints = ?, type = ?, link = ?,
        verificationType = ?, autoRule = ?, requiresApproval = ?, active = ?
    WHERE id = ?
  `).run(title, description, rewardPoints, type, link, verificationType, autoRule, requiresApproval, active, taskId);

  return d.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId);
}

function deleteTask(taskId) {
  const d = getDb();
  return d.transaction(() => {
    d.prepare('DELETE FROM task_completions WHERE taskId = ?').run(taskId);
    const info = d.prepare('DELETE FROM tasks WHERE id = ?').run(taskId);
    return info.changes > 0;
  })();
}

function getTaskCompletions(address) {
  return getDb().prepare('SELECT * FROM task_completions WHERE userAddress = ?').all(address.toLowerCase());
}

function getApprovedTaskCount(address) {
  return getDb().prepare(
    "SELECT COUNT(*) as c FROM task_completions WHERE userAddress = ? AND status = 'approved'"
  ).get(address.toLowerCase()).c;
}

function getTaskCompletion(address, taskId) {
  return getDb().prepare('SELECT * FROM task_completions WHERE userAddress = ? AND taskId = ?').get(address.toLowerCase(), taskId);
}

function startTask(userAddress, taskId) {
  const d = getDb();
  const normalized = userAddress.toLowerCase();
  const existing = getTaskCompletion(normalized, taskId);
  if (existing) return existing;
  const now = Date.now();
  d.prepare(`
    INSERT INTO task_completions (userAddress, taskId, status, proof, rewarded, completedAt, updatedAt)
    VALUES (?, ?, 'started', '', 0, ?, ?)
  `).run(normalized, taskId, now, now);
  return getTaskCompletion(normalized, taskId);
}

function upsertTaskSubmissionTx({ userAddress, task, status, proof, autoApprove }) {
  const d = getDb();
  const normalized = userAddress.toLowerCase();
  const now = Date.now();

  return d.transaction(() => {
    const cfg = getConfig();
    const user = getOrCreateUser(normalized, cfg);
    const existing = getTaskCompletion(normalized, task.id);

    if (existing && (existing.status === 'approved' || existing.rewarded === 1)) {
      return { conflict: true, error: 'Task already completed and rewarded', statusCode: 409, completion: existing, points: user.points };
    }
    if (existing && existing.status === 'pending') {
      return { conflict: true, error: 'Task submission is already pending review', statusCode: 409, completion: existing, points: user.points };
    }

    const finalStatus = autoApprove ? 'approved' : status;
    const rewarded = autoApprove ? 1 : 0;

    if (existing) {
      d.prepare(`
        UPDATE task_completions
        SET status = ?, proof = ?, rejectionReason = '', reviewedBy = '', reviewedAt = NULL,
            rewarded = ?, updatedAt = ?
        WHERE userAddress = ? AND taskId = ? AND rewarded = 0
      `).run(finalStatus, proof || '', rewarded, now, normalized, task.id);
    } else {
      d.prepare(`
        INSERT INTO task_completions (userAddress, taskId, status, proof, rejectionReason, rewarded, completedAt, updatedAt)
        VALUES (?, ?, ?, ?, '', ?, ?, ?)
      `).run(normalized, task.id, finalStatus, proof || '', rewarded, now, now);
    }

    if (autoApprove) {
      user.points += task.rewardPoints;
      saveUser(user);
    }

    return {
      conflict: false,
      completion: getTaskCompletion(normalized, task.id),
      points: user.points,
    };
  })();
}

function approveTaskSubmissionTx(adminAddress, targetAddress, taskId) {
  const d = getDb();
  const normalizedTarget = targetAddress.toLowerCase();
  const normalizedAdmin = adminAddress.toLowerCase();
  const now = Date.now();

  return d.transaction(() => {
    const task = getTaskById(taskId, false);
    if (!task) return { statusCode: 404, error: 'Task not found' };

    const completion = getTaskCompletion(normalizedTarget, taskId);
    if (!completion) return { statusCode: 404, error: 'Task submission not found' };
    if (completion.rewarded || completion.status === 'approved') {
      return { statusCode: 409, error: 'Task reward already granted' };
    }

    const updated = d.prepare(`
      UPDATE task_completions
      SET status = 'approved', rewarded = 1, rejectionReason = '', reviewedBy = ?, reviewedAt = ?, updatedAt = ?
      WHERE userAddress = ? AND taskId = ? AND rewarded = 0
    `).run(normalizedAdmin, now, now, normalizedTarget, taskId);

    if (updated.changes === 0) {
      return { statusCode: 409, error: 'Task reward already granted' };
    }

    const cfg = getConfig();
    const user = getOrCreateUser(normalizedTarget, cfg);
    user.points += task.rewardPoints;
    saveUser(user);

    logAdminAction(normalizedAdmin, 'APPROVE_TASK', `${normalizedTarget}:${taskId}`, `Approved "${task.title}" (+${task.rewardPoints} pts)`);

    return {
      statusCode: 200,
      userAddress: user.address,
      points: user.points,
      taskId,
      status: 'approved',
    };
  })();
}

function rejectTaskSubmissionTx(adminAddress, targetAddress, taskId, reason = '') {
  const d = getDb();
  const normalizedTarget = targetAddress.toLowerCase();
  const normalizedAdmin = adminAddress.toLowerCase();
  const now = Date.now();

  return d.transaction(() => {
    const task = getTaskById(taskId, false);
    if (!task) return { statusCode: 404, error: 'Task not found' };

    const completion = getTaskCompletion(normalizedTarget, taskId);
    if (!completion) return { statusCode: 404, error: 'Task submission not found' };
    if (completion.rewarded || completion.status === 'approved') {
      return { statusCode: 409, error: 'Cannot reject an already approved task' };
    }

    d.prepare(`
      UPDATE task_completions
      SET status = 'rejected', rewarded = 0, rejectionReason = ?, reviewedBy = ?, reviewedAt = ?, updatedAt = ?
      WHERE userAddress = ? AND taskId = ?
    `).run(String(reason || '').trim(), normalizedAdmin, now, now, normalizedTarget, taskId);

    logAdminAction(
      normalizedAdmin,
      'REJECT_TASK',
      `${normalizedTarget}:${taskId}`,
      `Rejected "${task.title}"${reason ? `: ${reason}` : ''}`
    );

    return {
      statusCode: 200,
      userAddress: normalizedTarget,
      taskId,
      status: 'rejected',
      rejectionReason: String(reason || '').trim(),
    };
  })();
}

function getTaskSubmissions(statusFilter = null) {
  const d = getDb();
  const baseSql = `
    SELECT tc.*, t.title AS taskTitle, t.rewardPoints AS taskRewardPoints, t.verificationType
    FROM task_completions tc
    JOIN tasks t ON t.id = tc.taskId
  `;
  if (statusFilter) {
    return d.prepare(`${baseSql} WHERE tc.status = ? ORDER BY tc.updatedAt DESC`).all(statusFilter);
  }
  return d.prepare(`${baseSql} WHERE tc.status != 'started' ORDER BY tc.updatedAt DESC`).all();
}

function logAdminAction(adminAddress, action, target = '', details = '') {
  getDb().prepare(`
    INSERT INTO admin_audit_log (adminAddress, action, target, details, createdAt)
    VALUES (?, ?, ?, ?, ?)
  `).run(String(adminAddress).toLowerCase(), action, String(target || ''), String(details || ''), Date.now());
}

function getAdminAuditLogs(limit = 100) {
  return getDb().prepare('SELECT * FROM admin_audit_log ORDER BY createdAt DESC LIMIT ?').all(limit);
}

function recordAirdropClaim({ userAddress, amountWei, amountSht, nonce, txHash }) {
  getDb().prepare(`
    INSERT OR IGNORE INTO airdrop_claims (userAddress, amountWei, amountSht, nonce, txHash, claimedAt)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(userAddress.toLowerCase(), String(amountWei), String(amountSht), Number(nonce), txHash, Date.now());
}

function getAirdropClaims(address) {
  return getDb().prepare(
    'SELECT amountWei, amountSht, nonce, txHash, claimedAt FROM airdrop_claims WHERE userAddress = ? ORDER BY claimedAt DESC'
  ).all(address.toLowerCase());
}

module.exports = {
  getDb,
  DEFAULT_DAILY_REWARDS,
  getConfig,
  updateConfig,
  saveAuthNonce,
  getAuthNonce,
  deleteAuthNonce,
  getOrCreateUser,
  regenEnergy,
  saveUser,
  getUserDailyHistory,
  addDailyRewardHistory,
  claimDailyRewardTx,
  getReferralsForUser,
  getLeaderboard,
  getAllUsers,
  getUserByReferralCode,
  getTasks,
  getTaskById,
  createTask,
  updateTask,
  deleteTask,
  getTaskCompletions,
  getApprovedTaskCount,
  getTaskCompletion,
  startTask,
  upsertTaskSubmissionTx,
  approveTaskSubmissionTx,
  rejectTaskSubmissionTx,
  getTaskSubmissions,
  logAdminAction,
  getAdminAuditLogs,
  recordAirdropClaim,
  getAirdropClaims,
};
