const path = require('path');
const fs = require('fs');
const { createClient } = require('@libsql/client');
const { hashSecret } = require('./auth');

let client = null;
let initPromise = null;

// Low-cost in-memory read caches (invalidated immediately on writes)
const cache = {
  flags: { data: null, exp: 0 },
  leaderboard: new Map(),
};
const FLAGS_TTL_MS = 60 * 1000;
const LEADERBOARD_TTL_MS = 30 * 1000;

function invalidateFlagsCache() {
  cache.flags = { data: null, exp: 0 };
}
function invalidateLeaderboardCache() {
  cache.leaderboard.clear();
}

const STAGE_ORDER = [
  'Foundational Beginner',
  'Foundational Intermediate',
  'Foundational Advanced',
  'Preparatory Beginner',
  'Preparatory Intermediate',
  'Preparatory Advanced',
];

const DEFAULT_FLAGS = {
  leaderboard_enabled: true,
  leaderboard_default_sort: 'stars',
  leaderboard_allow_user_toggle: true,
  leaderboard_limit: 50,
  leaderboard_show_adm_no: false,
  maintenance_mode: false,
  maintenance_message: 'Maths Mania 2 is undergoing quick maintenance. Please check back shortly!',
  allow_student_dark_mode: true,
  default_dark_mode: false,
  allow_self_onboarding_level: true,
  default_stage: 'foundational',
  default_level: 'beginner',
  standard_qualifier_sec: 120,
  prep_adv_qualifier_sec: 210,
  practice_unlock_pct: 70,
  qualifier_pass_pct: 80,
  earned_level_protection: true,
  summit_vibe_enabled: true,
  enabled_ops: ['add', 'sub', 'mul', 'div'],
};

function computeStageIdx(stage, level, highestClearedTier) {
  let idx = 0;
  if (typeof highestClearedTier === 'number' && highestClearedTier >= 0) {
    idx = Math.min(5, highestClearedTier + 1);
  }
  const s = String(stage || 'foundational').toLowerCase();
  const l = String(level || 'beginner').toLowerCase();
  const base = s === 'preparatory' ? 3 : 0;
  const off = l === 'advanced' ? 2 : l === 'intermediate' ? 1 : 0;
  return Math.max(idx, Math.min(5, base + off));
}

function getDbUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (process.env.VERCEL) return 'file:/tmp/mathsmania2.db';
  const dataDir = path.join(__dirname, '..', 'data');
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  return `file:${path.join(dataDir, 'mathsmania2.db')}`;
}

function getDbMode() {
  const url = getDbUrl();
  if (url.startsWith('libsql://') || url.startsWith('https://')) return 'cloud-turso';
  if (process.env.VERCEL) return 'vercel-ephemeral-sqlite';
  return 'local-sqlite';
}

function getClient() {
  if (!client) {
    const url = getDbUrl();
    const config = { url };
    if (process.env.DATABASE_AUTH_TOKEN) config.authToken = process.env.DATABASE_AUTH_TOKEN;
    client = createClient(config);
  }
  return client;
}

async function initDb() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const db = getClient();

    await db.execute(`
      CREATE TABLE IF NOT EXISTS admin_config (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS app_flags (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS students (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        adm_no TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        pin_hash TEXT NOT NULL,
        pin_display TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        profile_json TEXT NOT NULL DEFAULT '{}',
        ops_json TEXT NOT NULL DEFAULT '{}',
        total_stars INTEGER NOT NULL DEFAULT 0,
        highest_stage_idx INTEGER NOT NULL DEFAULT 0,
        highest_stage TEXT NOT NULL DEFAULT 'Foundational Beginner',
        best_score INTEGER NOT NULL DEFAULT 0,
        total_sessions INTEGER NOT NULL DEFAULT 0,
        last_login_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);

    try { await db.execute("ALTER TABLE students ADD COLUMN profile_json TEXT NOT NULL DEFAULT '{}'"); } catch {}
    try { await db.execute("ALTER TABLE students ADD COLUMN ops_json TEXT NOT NULL DEFAULT '{}'"); } catch {}

    await db.execute(`
      CREATE TABLE IF NOT EXISTS operation_progress (
        student_id INTEGER NOT NULL,
        operation TEXT NOT NULL,
        unlocked_stage INTEGER NOT NULL DEFAULT 0,
        current_stage INTEGER NOT NULL DEFAULT 0,
        stars INTEGER NOT NULL DEFAULT 0,
        best_score INTEGER NOT NULL DEFAULT 0,
        best_streak INTEGER NOT NULL DEFAULT 0,
        best_accuracy INTEGER NOT NULL DEFAULT 0,
        sessions_played INTEGER NOT NULL DEFAULT 0,
        stage_scores_json TEXT NOT NULL DEFAULT '{}',
        updated_at TEXT NOT NULL,
        PRIMARY KEY (student_id, operation),
        FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS session_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL,
        operation TEXT NOT NULL,
        stage TEXT NOT NULL,
        score INTEGER NOT NULL DEFAULT 0,
        accuracy INTEGER NOT NULL DEFAULT 0,
        correct INTEGER NOT NULL DEFAULT 0,
        wrong INTEGER NOT NULL DEFAULT 0,
        best_streak INTEGER NOT NULL DEFAULT 0,
        passed INTEGER NOT NULL DEFAULT 0,
        is_qualifier INTEGER NOT NULL DEFAULT 0,
        stars_earned INTEGER NOT NULL DEFAULT 0,
        played_at TEXT NOT NULL,
        FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS admin_sessions (
        session_id TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        ip TEXT,
        user_agent TEXT,
        created_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        revoked INTEGER NOT NULL DEFAULT 0
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        actor TEXT NOT NULL,
        action TEXT NOT NULL,
        target TEXT,
        details_json TEXT,
        ip TEXT,
        created_at TEXT NOT NULL
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS login_help_reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        adm_no TEXT NOT NULL,
        student_name TEXT,
        note TEXT,
        status TEXT NOT NULL DEFAULT 'open',
        ip TEXT,
        created_at TEXT NOT NULL,
        resolved_at TEXT
      )
    `);

    const now = new Date().toISOString();

    const adminRow = await db.execute('SELECT id FROM admin_config WHERE id = 1');
    if (adminRow.rows.length === 0) {
      const defaultUser = process.env.DEFAULT_ADMIN_USER || 'admin';
      const defaultPass = process.env.DEFAULT_ADMIN_PASS || '1234';
      await db.execute({
        sql: 'INSERT INTO admin_config (id, username, password_hash, updated_at) VALUES (1, ?, ?, ?)',
        args: [defaultUser, hashSecret(defaultPass), now],
      });
    }

    for (const [k, v] of Object.entries(DEFAULT_FLAGS)) {
      await db.execute({
        sql: 'INSERT OR IGNORE INTO app_flags (key, value, updated_at) VALUES (?, ?, ?)',
        args: [k, JSON.stringify(v), now],
      });
    }
  })();

  return initPromise;
}

async function getFlags() {
  const now = Date.now();
  if (cache.flags.data && now < cache.flags.exp) return { ...cache.flags.data };
  await initDb();
  const db = getClient();
  const res = await db.execute('SELECT key, value FROM app_flags');
  const flags = { ...DEFAULT_FLAGS };
  for (const row of res.rows) {
    try { flags[row.key] = JSON.parse(row.value); } catch { flags[row.key] = row.value; }
  }
  cache.flags = { data: flags, exp: now + FLAGS_TTL_MS };
  return { ...flags };
}

async function updateFlags(patch) {
  await initDb();
  const db = getClient();
  const now = new Date().toISOString();
  for (const [key, val] of Object.entries(patch)) {
    if (!(key in DEFAULT_FLAGS)) continue;
    await db.execute({
      sql: 'INSERT INTO app_flags (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      args: [key, JSON.stringify(val), now],
    });
  }
  invalidateFlagsCache();
  return getFlags();
}

async function createAdminSession({ sessionId, username, ip, userAgent }) {
  await initDb();
  const db = getClient();
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT INTO admin_sessions (session_id, username, ip, user_agent, created_at, last_seen_at, revoked)
          VALUES (?, ?, ?, ?, ?, ?, 0)`,
    args: [sessionId, username, ip || '', userAgent || '', now, now],
  });
}

async function verifyAdminSession(sessionId) {
  if (!sessionId) return false;
  await initDb();
  const db = getClient();
  const res = await db.execute({
    sql: 'SELECT session_id, revoked FROM admin_sessions WHERE session_id = ?',
    args: [sessionId],
  });
  if (res.rows.length === 0 || Number(res.rows[0].revoked) === 1) return false;
  await db.execute({
    sql: 'UPDATE admin_sessions SET last_seen_at = ? WHERE session_id = ?',
    args: [new Date().toISOString(), sessionId],
  });
  return true;
}

async function listAdminSessions() {
  await initDb();
  const db = getClient();
  const res = await db.execute(
    `SELECT session_id, username, ip, user_agent, created_at, last_seen_at, revoked
     FROM admin_sessions WHERE revoked = 0 ORDER BY last_seen_at DESC LIMIT 30`
  );
  return res.rows.map((r) => ({
    session_id: r.session_id,
    username: r.username,
    ip: r.ip || 'unknown',
    user_agent: r.user_agent || 'Unknown device',
    created_at: r.created_at,
    last_seen_at: r.last_seen_at,
  }));
}

async function revokeAdminSession(sessionId) {
  await initDb();
  const db = getClient();
  await db.execute({ sql: 'UPDATE admin_sessions SET revoked = 1 WHERE session_id = ?', args: [sessionId] });
}

async function revokeAllAdminSessions(exceptSessionId = null) {
  await initDb();
  const db = getClient();
  if (exceptSessionId) {
    await db.execute({ sql: 'UPDATE admin_sessions SET revoked = 1 WHERE session_id != ?', args: [exceptSessionId] });
  } else {
    await db.execute('UPDATE admin_sessions SET revoked = 1');
  }
}

async function logAudit({ actor = 'admin', action, target = '', details = null, ip = '' }) {
  try {
    await initDb();
    const db = getClient();
    await db.execute({
      sql: `INSERT INTO audit_logs (actor, action, target, details_json, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      args: [String(actor), String(action), String(target || ''), details ? JSON.stringify(details) : null, String(ip || ''), new Date().toISOString()],
    });
  } catch (err) {
    console.error('[AuditLog Error]', err);
  }
}

async function getAuditLogs({ limit = 60, action = '' } = {}) {
  await initDb();
  const db = getClient();
  const safeLimit = Math.min(Math.max(Number(limit) || 60, 1), 200);
  const res = action && action !== 'all'
    ? await db.execute({ sql: `SELECT id, actor, action, target, details_json, ip, created_at FROM audit_logs WHERE action = ? ORDER BY id DESC LIMIT ?`, args: [action, safeLimit] })
    : await db.execute({ sql: `SELECT id, actor, action, target, details_json, ip, created_at FROM audit_logs ORDER BY id DESC LIMIT ?`, args: [safeLimit] });
  return res.rows.map((r) => {
    let details = null;
    try { details = r.details_json ? JSON.parse(r.details_json) : null; } catch {}
    return { id: Number(r.id), actor: r.actor, action: r.action, target: r.target || '', details, ip: r.ip || '', created_at: r.created_at };
  });
}

async function getStudentProfile(studentId) {
  await initDb();
  const db = getClient();
  const sRes = await db.execute({
    sql: `SELECT id, adm_no, name, active, profile_json, ops_json, total_stars, highest_stage_idx, highest_stage, best_score, total_sessions, last_login_at, created_at, updated_at
          FROM students WHERE id = ?`,
    args: [studentId],
  });
  if (sRes.rows.length === 0) return null;
  const student = sRes.rows[0];
  let profileObj = {};
  let opsObj = {};
  try { profileObj = JSON.parse(student.profile_json || '{}'); } catch {}
  try { opsObj = JSON.parse(student.ops_json || '{}'); } catch {}

  const histRes = await db.execute({
    sql: `SELECT id, operation, stage, score, accuracy, correct, wrong, best_streak, passed, is_qualifier, stars_earned, played_at
          FROM session_history WHERE student_id = ? ORDER BY id DESC LIMIT 30`,
    args: [studentId],
  });
  const history = histRes.rows.map((h) => ({
    id: Number(h.id),
    opId: h.operation,
    mode: h.is_qualifier ? 'qualifier' : 'practice',
    stage: h.stage,
    rawCorrect: Number(h.correct) || 0,
    accuracy: Number(h.accuracy) || 0,
    totalSec: Number(h.best_streak) || 0,
    outcome: h.passed ? 'passed' : 'completed',
    date: h.played_at,
  }));

  return {
    id: Number(student.id),
    adm_no: student.adm_no,
    admNo: student.adm_no,
    name: student.name,
    active: Boolean(student.active),
    profile: {
      name: profileObj.name || student.name,
      buddyId: profileObj.buddyId || 'pip',
      stars: Number(profileObj.stars ?? student.total_stars) || 0,
      dailyStreak: Number(profileObj.dailyStreak || 0),
      lastActiveDate: profileObj.lastActiveDate || null,
      soundOn: profileObj.soundOn !== false,
      darkMode: Boolean(profileObj.darkMode),
      inputMode: profileObj.inputMode || 'choices',
      onboardingDone: Boolean(profileObj.onboardingDone),
    },
    ops: opsObj,
    totalStars: Number(student.total_stars) || 0,
    highestStageIdx: Number(student.highest_stage_idx) || 0,
    highestStage: student.highest_stage || STAGE_ORDER[0],
    bestScore: Number(student.best_score) || 0,
    totalSessions: Number(student.total_sessions) || 0,
    lastLoginAt: student.last_login_at,
    createdAt: student.created_at,
    history,
  };
}

async function saveStudentProgress(studentId, payload) {
  await initDb();
  const db = getClient();
  const now = new Date().toISOString();
  const existingRes = await db.execute({
    sql: 'SELECT name, total_stars, highest_stage_idx, best_score, total_sessions FROM students WHERE id = ?',
    args: [studentId],
  });
  if (existingRes.rows.length === 0) return null;
  const current = existingRes.rows[0];
  const profile = payload?.profile || {};
  const ops = payload?.ops || {};
  const newSession = payload?.newSession || payload?.latestSession || null;

  let highestStageIdx = Number(current.highest_stage_idx) || 0;
  let bestScore = Number(current.best_score) || 0;
  let totalSessions = Number(current.total_sessions) || 0;

  for (const opVal of Object.values(ops)) {
    if (!opVal || typeof opVal !== 'object') continue;
    const idx = computeStageIdx(opVal.stage, opVal.level, opVal.highestClearedTier);
    if (idx > highestStageIdx) highestStageIdx = idx;
    const bPct = Math.max(Number(opVal.bestPracticePct) || 0, Number(opVal.bestQualifierPct) || 0);
    if (bPct > bestScore) bestScore = bPct;
  }

  const totalStars = Math.max(0, Number(profile.stars ?? current.total_stars) || 0);

  if (newSession && typeof newSession === 'object') {
    totalSessions += 1;
    const acc = Number(newSession.accuracy) || 0;
    if (acc > bestScore) bestScore = acc;
    const stageLabel = newSession.level
      ? `${String(newSession.stage || 'foundational').replace(/^./, (c) => c.toUpperCase())} ${String(newSession.level).replace(/^./, (c) => c.toUpperCase())}`
      : String(newSession.stage || STAGE_ORDER[0]);

    await db.execute({
      sql: `INSERT INTO session_history
        (student_id, operation, stage, score, accuracy, correct, wrong, best_streak, passed, is_qualifier, stars_earned, played_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        studentId,
        String(newSession.opId || newSession.op || 'add'),
        stageLabel,
        Number(newSession.rawCorrect ?? newSession.score) || 0,
        acc,
        Number(newSession.rawCorrect ?? newSession.correct) || 0,
        Number(newSession.wrong) || 0,
        Number(newSession.totalSec ?? newSession.bestStreak) || 0,
        newSession.outcome === 'promoted' || newSession.outcome === 'passed' || newSession.passed ? 1 : 0,
        newSession.mode === 'qualifier' || newSession.isQualifier ? 1 : 0,
        Number(newSession.starsEarned) || 0,
        newSession.date || now,
      ],
    });
  }

  const highestStage = STAGE_ORDER[highestStageIdx] || STAGE_ORDER[0];
  await db.execute({
    sql: `UPDATE students SET
      profile_json = ?, ops_json = ?,
      total_stars = ?, highest_stage_idx = ?, highest_stage = ?,
      best_score = ?, total_sessions = ?, updated_at = ?
      WHERE id = ?`,
    args: [JSON.stringify(profile), JSON.stringify(ops), totalStars, highestStageIdx, highestStage, bestScore, totalSessions, now, studentId],
  });

  invalidateLeaderboardCache();
  return getStudentProfile(studentId);
}

async function getLeaderboard(sortBy = 'stars', limit = 50) {
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 5), 200);
  const cKey = `${sortBy}:${safeLimit}`;
  const now = Date.now();
  const hit = cache.leaderboard.get(cKey);
  if (hit && now < hit.exp) return hit.data;

  await initDb();
  const db = getClient();
  const orderClause = sortBy === 'rank'
    ? 'highest_stage_idx DESC, total_stars DESC, best_score DESC, id ASC'
    : 'total_stars DESC, highest_stage_idx DESC, best_score DESC, id ASC';
  const res = await db.execute(
    `SELECT id, adm_no, name, total_stars, highest_stage_idx, highest_stage, best_score, total_sessions
     FROM students WHERE active = 1 ORDER BY ${orderClause} LIMIT ${safeLimit}`
  );
  const mapped = res.rows.map((r, idx) => ({
    position: idx + 1,
    id: Number(r.id),
    adm_no: r.adm_no,
    name: r.name,
    total_stars: Number(r.total_stars) || 0,
    highest_stage_idx: Number(r.highest_stage_idx) || 0,
    highest_stage: r.highest_stage || STAGE_ORDER[0],
    best_score: Number(r.best_score) || 0,
    total_sessions: Number(r.total_sessions) || 0,
  }));
  cache.leaderboard.set(cKey, { data: mapped, exp: now + LEADERBOARD_TTL_MS });
  return mapped;
}

async function getAdminOverviewStats() {
  await initDb();
  const db = getClient();
  const summary = await db.execute(`
    SELECT COUNT(*) AS total_students,
      SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END) AS active_students,
      COALESCE(SUM(total_stars), 0) AS total_stars,
      COALESCE(SUM(total_sessions), 0) AS total_sessions,
      COALESCE(MAX(best_score), 0) AS top_score
    FROM students
  `);
  const stageDistRes = await db.execute(`SELECT highest_stage_idx, COUNT(*) AS cnt FROM students GROUP BY highest_stage_idx`);
  const stageCounts = STAGE_ORDER.map((label, idx) => ({ stage: label, idx, count: 0 }));
  for (const r of stageDistRes.rows) {
    const idx = Number(r.highest_stage_idx) || 0;
    if (stageCounts[idx]) stageCounts[idx].count = Number(r.cnt) || 0;
  }
  const recentSessionsRes = await db.execute(`
    SELECT sh.id, s.adm_no, s.name, sh.operation, sh.stage, sh.score, sh.accuracy, sh.passed, sh.stars_earned, sh.played_at
    FROM session_history sh JOIN students s ON s.id = sh.student_id
    ORDER BY sh.id DESC LIMIT 12
  `);
  const row = summary.rows[0] || {};
  return {
    totalStudents: Number(row.total_students) || 0,
    activeStudents: Number(row.active_students) || 0,
    disabledStudents: (Number(row.total_students) || 0) - (Number(row.active_students) || 0),
    totalStars: Number(row.total_stars) || 0,
    totalSessions: Number(row.total_sessions) || 0,
    topScore: Number(row.top_score) || 0,
    stageDistribution: stageCounts,
    recentSessions: recentSessionsRes.rows.map((r) => ({
      id: Number(r.id), adm_no: r.adm_no, name: r.name, operation: r.operation,
      stage: r.stage, score: Number(r.score) || 0, accuracy: Number(r.accuracy) || 0,
      passed: Boolean(r.passed), stars_earned: Number(r.stars_earned) || 0, played_at: r.played_at,
    })),
    openHelpReports: Number((await db.execute("SELECT COUNT(*) AS cnt FROM login_help_reports WHERE status = 'open'")).rows[0]?.cnt || 0),
    dbMode: getDbMode(),
  };
}

async function createLoginHelpReport({ admNo, note = '', ip = '' }) {
  await initDb();
  const db = getClient();
  const cleanAdm = String(admNo || '').trim().slice(0, 40);
  const cleanNote = String(note || '').trim().slice(0, 220);
  let studentName = null;
  if (cleanAdm) {
    const match = await db.execute({ sql: 'SELECT name FROM students WHERE lower(adm_no) = lower(?) LIMIT 1', args: [cleanAdm] });
    if (match.rows.length > 0) studentName = match.rows[0].name;
  }
  const now = new Date().toISOString();
  const ins = await db.execute({
    sql: `INSERT INTO login_help_reports (adm_no, student_name, note, status, ip, created_at) VALUES (?, ?, ?, 'open', ?, ?)`,
    args: [cleanAdm || 'Not entered', studentName, cleanNote || 'Unable to sign in', ip || '', now],
  });
  return { id: Number(ins.lastInsertRowid), adm_no: cleanAdm || 'Not entered', student_name: studentName, note: cleanNote || 'Unable to sign in', status: 'open', created_at: now };
}

async function listLoginHelpReports({ status = 'open', limit = 40 } = {}) {
  await initDb();
  const db = getClient();
  const safeLimit = Math.min(Math.max(Number(limit) || 40, 1), 100);
  const res = status === 'all'
    ? await db.execute({ sql: `SELECT id, adm_no, student_name, note, status, ip, created_at, resolved_at FROM login_help_reports ORDER BY id DESC LIMIT ?`, args: [safeLimit] })
    : await db.execute({ sql: `SELECT id, adm_no, student_name, note, status, ip, created_at, resolved_at FROM login_help_reports WHERE status = ? ORDER BY id DESC LIMIT ?`, args: [status, safeLimit] });
  return res.rows.map((r) => ({
    id: Number(r.id), adm_no: r.adm_no, student_name: r.student_name || null, note: r.note || '',
    status: r.status, ip: r.ip || '', created_at: r.created_at, resolved_at: r.resolved_at || null,
  }));
}

async function resolveLoginHelpReport(id) {
  await initDb();
  const db = getClient();
  const now = new Date().toISOString();
  if (id === 'all') {
    await db.execute({ sql: `UPDATE login_help_reports SET status = 'resolved', resolved_at = ? WHERE status = 'open'`, args: [now] });
  } else {
    await db.execute({ sql: `UPDATE login_help_reports SET status = 'resolved', resolved_at = ? WHERE id = ?`, args: [now, Number(id)] });
  }
}

module.exports = {
  STAGE_ORDER, DEFAULT_FLAGS, getClient, getDbMode, initDb, getFlags, updateFlags,
  createAdminSession, verifyAdminSession, listAdminSessions, revokeAdminSession, revokeAllAdminSessions,
  logAudit, getAuditLogs, getStudentProfile, saveStudentProgress, getLeaderboard, getAdminOverviewStats,
  invalidateLeaderboardCache, createLoginHelpReport, listLoginHelpReports, resolveLoginHelpReport,
};
