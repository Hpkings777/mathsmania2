const fs = require("fs");
const path = require("path");
const { createClient } = require("@libsql/client");
const { hashSecret } = require("./auth");

const OPS = ["add", "sub", "mul", "div"];

const TIER_LADDER = [
  { stage: "foundational", level: "beginner" },
  { stage: "foundational", level: "intermediate" },
  { stage: "foundational", level: "advanced" },
  { stage: "preparatory", level: "beginner" },
  { stage: "preparatory", level: "intermediate" },
  { stage: "preparatory", level: "advanced" }
];

const DEFAULT_FLAGS = {
  leaderboard_enabled: true,
  leaderboard_default_sort: "stars",
  allow_self_onboarding_level: true,
  default_stage: "foundational",
  default_level: "beginner",
  standard_qualifier_sec: 120,
  prep_adv_qualifier_sec: 210,
  practice_unlock_pct: 70,
  qualifier_pass_pct: 80,
  earned_level_protection: true,
  summit_vibe_enabled: true,
  default_dark_mode: false,
  enabled_ops: ["add", "sub", "mul", "div"]
};

function getTierIndex(stage, level) {
  const idx = TIER_LADDER.findIndex((t) => t.stage === stage && t.level === level);
  return idx >= 0 ? idx : 0;
}

function resolveDbConfig() {
  const envUrl = (process.env.DATABASE_URL || "").trim();
  if (envUrl) {
    return {
      url: envUrl,
      authToken: (process.env.DATABASE_AUTH_TOKEN || "").trim() || undefined,
      mode: envUrl.startsWith("file:") ? "local-sqlite" : "cloud-libsql"
    };
  }
  if (process.env.VERCEL) {
    return {
      url: "file:/tmp/mathsmania2.db",
      authToken: undefined,
      mode: "vercel-tmp-sqlite"
    };
  }
  const dataDir = path.join(process.cwd(), "data");
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  return {
    url: `file:${path.join(dataDir, "mathsmania2.db")}`,
    authToken: undefined,
    mode: "local-sqlite"
  };
}

let _client = null;
let _mode = "local-sqlite";
let _initPromise = null;

function getClient() {
  if (!_client) {
    const cfg = resolveDbConfig();
    _mode = cfg.mode;
    _client = createClient({
      url: cfg.url,
      ...(cfg.authToken ? { authToken: cfg.authToken } : {})
    });
  }
  return _client;
}

function getDbMode() {
  getClient();
  return _mode;
}

async function initDb() {
  if (_initPromise) return _initPromise;
  _initPromise = (async () => {
    const db = getClient();
    await db.batch([
      `CREATE TABLE IF NOT EXISTS admin_config (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        username TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS app_flags (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS students (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        adm_no TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        pin_hash TEXT NOT NULL,
        pin_plain TEXT NOT NULL,
        buddy_id TEXT NOT NULL DEFAULT 'pip',
        stars INTEGER NOT NULL DEFAULT 0,
        daily_streak INTEGER NOT NULL DEFAULT 0,
        last_active_date TEXT,
        sound_on INTEGER NOT NULL DEFAULT 1,
        dark_mode INTEGER NOT NULL DEFAULT 0,
        input_mode TEXT NOT NULL DEFAULT 'choices',
        onboarding_done INTEGER NOT NULL DEFAULT 0,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS operation_progress (
        student_id INTEGER NOT NULL,
        op_id TEXT NOT NULL,
        stage TEXT NOT NULL DEFAULT 'foundational',
        level TEXT NOT NULL DEFAULT 'beginner',
        micro_tier REAL NOT NULL DEFAULT 0.35,
        highest_cleared_tier INTEGER NOT NULL DEFAULT -1,
        qualifier_unlocked INTEGER NOT NULL DEFAULT 0,
        sets_completed INTEGER NOT NULL DEFAULT 0,
        best_score_pct INTEGER NOT NULL DEFAULT 0,
        best_streak INTEGER NOT NULL DEFAULT 0,
        last_decision TEXT NOT NULL DEFAULT 'new',
        last_played TEXT,
        PRIMARY KEY (student_id, op_id),
        FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS session_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL,
        op_id TEXT NOT NULL,
        mode TEXT NOT NULL,
        stage TEXT NOT NULL,
        level TEXT NOT NULL,
        raw_correct INTEGER NOT NULL,
        accuracy INTEGER NOT NULL,
        total_sec REAL NOT NULL,
        outcome TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
      )`
    ], "write");

    const now = new Date().toISOString();

    // Seed default admin (admin / 1234) if absent
    const adminRow = await db.execute("SELECT id FROM admin_config WHERE id = 1");
    if (adminRow.rows.length === 0) {
      await db.execute({
        sql: "INSERT INTO admin_config (id, username, password_hash, updated_at) VALUES (1, ?, ?, ?)",
        args: ["admin", hashSecret("1234"), now]
      });
    }

    // Seed default flags if absent
    for (const [k, v] of Object.entries(DEFAULT_FLAGS)) {
      await db.execute({
        sql: "INSERT OR IGNORE INTO app_flags (key, value, updated_at) VALUES (?, ?, ?)",
        args: [k, JSON.stringify(v), now]
      });
    }

    // Seed realistic starter students if table is empty (for instant demo/verification)
    const countRow = await db.execute("SELECT COUNT(*) as cnt FROM students");
    if (Number(countRow.rows[0].cnt) === 0) {
      const demos = [
        { adm_no: "1001", name: "Aarav", pin: "1234", buddy: "pip", stars: 145, streak: 3, stage: "preparatory", level: "intermediate", cleared: 3, qual: 1, onboard: 1 },
        { adm_no: "1002", name: "Simran", pin: "1234", buddy: "mochi", stars: 260, streak: 5, stage: "preparatory", level: "advanced", cleared: 4, qual: 1, onboard: 1 },
        { adm_no: "1003", name: "Kabir", pin: "1234", buddy: "bolt", stars: 92, streak: 2, stage: "foundational", level: "advanced", cleared: 1, qual: 0, onboard: 1 },
        { adm_no: "1004", name: "Meera", pin: "1234", buddy: "pip", stars: 48, streak: 1, stage: "foundational", level: "intermediate", cleared: 0, qual: 0, onboard: 1 }
      ];
      for (const s of demos) {
        const res = await db.execute({
          sql: `INSERT INTO students (adm_no, name, pin_hash, pin_plain, buddy_id, stars, daily_streak, last_active_date, sound_on, dark_mode, input_mode, onboarding_done, active, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 0, 'choices', ?, 1, ?, ?)`,
          args: [s.adm_no, s.name, hashSecret(s.pin), s.pin, s.buddy, s.stars, s.streak, now.slice(0, 10), s.onboard, now, now]
        });
        const sid = Number(res.lastInsertRowid);
        for (const opId of OPS) {
          await db.execute({
            sql: `INSERT INTO operation_progress (student_id, op_id, stage, level, micro_tier, highest_cleared_tier, qualifier_unlocked, sets_completed, best_score_pct, best_streak, last_decision, last_played)
                  VALUES (?, ?, ?, ?, 0.35, ?, ?, 2, 85, 9, 'steady', ?)`,
            args: [sid, opId, s.stage, s.level, s.cleared, opId === "add" ? s.qual : 0, now]
          });
        }
      }
    }
  })();
  return _initPromise;
}

async function getFlags() {
  await initDb();
  const db = getClient();
  const res = await db.execute("SELECT key, value FROM app_flags");
  const flags = { ...DEFAULT_FLAGS };
  for (const row of res.rows) {
    try {
      flags[row.key] = JSON.parse(row.value);
    } catch {
      flags[row.key] = row.value;
    }
  }
  return flags;
}

async function setFlags(updates) {
  await initDb();
  const db = getClient();
  const now = new Date().toISOString();
  const allowed = Object.keys(DEFAULT_FLAGS);
  for (const k of allowed) {
    if (Object.prototype.hasOwnProperty.call(updates, k)) {
      await db.execute({
        sql: `INSERT INTO app_flags (key, value, updated_at) VALUES (?, ?, ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        args: [k, JSON.stringify(updates[k]), now]
      });
    }
  }
  return getFlags();
}

async function getStudentBundle(studentId) {
  await initDb();
  const db = getClient();
  const sRes = await db.execute({ sql: "SELECT * FROM students WHERE id = ?", args: [studentId] });
  if (sRes.rows.length === 0) return null;
  const s = sRes.rows[0];
  const opsRes = await db.execute({ sql: "SELECT * FROM operation_progress WHERE student_id = ?", args: [studentId] });
  const histRes = await db.execute({
    sql: "SELECT * FROM session_history WHERE student_id = ? ORDER BY id DESC LIMIT 24",
    args: [studentId]
  });

  const ops = {};
  for (const opId of OPS) {
    const r = opsRes.rows.find((x) => x.op_id === opId);
    ops[opId] = r
      ? {
          stage: r.stage,
          level: r.level,
          microTier: Number(r.micro_tier),
          highestClearedTier: Number(r.highest_cleared_tier),
          qualifierUnlocked: Boolean(r.qualifier_unlocked),
          setsCompleted: Number(r.sets_completed),
          bestScorePct: Number(r.best_score_pct),
          bestStreak: Number(r.best_streak),
          lastDecision: r.last_decision || "new",
          lastPlayed: r.last_played || null
        }
      : {
          stage: "foundational",
          level: "beginner",
          microTier: 0.35,
          highestClearedTier: -1,
          qualifierUnlocked: false,
          setsCompleted: 0,
          bestScorePct: 0,
          bestStreak: 0,
          lastDecision: "new",
          lastPlayed: null
        };
  }

  return {
    id: Number(s.id),
    admNo: s.adm_no,
    active: Boolean(s.active),
    profile: {
      name: s.name,
      buddyId: s.buddy_id,
      stars: Number(s.stars),
      dailyStreak: Number(s.daily_streak),
      lastActiveDate: s.last_active_date || null,
      soundOn: Boolean(s.sound_on),
      darkMode: Boolean(s.dark_mode),
      inputMode: s.input_mode || "choices",
      onboardingDone: Boolean(s.onboarding_done)
    },
    ops,
    history: histRes.rows.map((h) => ({
      date: h.created_at,
      opId: h.op_id,
      mode: h.mode,
      stage: h.stage,
      level: h.level,
      rawCorrect: Number(h.raw_correct),
      accuracy: Number(h.accuracy),
      totalSec: Number(h.total_sec),
      outcome: h.outcome
    }))
  };
}

async function saveStudentBundle(studentId, payload) {
  await initDb();
  const db = getClient();
  const now = new Date().toISOString();
  const p = payload.profile || {};

  await db.execute({
    sql: `UPDATE students
          SET name = COALESCE(?, name),
              buddy_id = COALESCE(?, buddy_id),
              stars = COALESCE(?, stars),
              daily_streak = COALESCE(?, daily_streak),
              last_active_date = ?,
              sound_on = COALESCE(?, sound_on),
              dark_mode = COALESCE(?, dark_mode),
              input_mode = COALESCE(?, input_mode),
              onboarding_done = COALESCE(?, onboarding_done),
              updated_at = ?
          WHERE id = ?`,
    args: [
      p.name ? String(p.name).slice(0, 32) : null,
      p.buddyId || null,
      typeof p.stars === "number" ? Math.max(0, Math.floor(p.stars)) : null,
      typeof p.dailyStreak === "number" ? Math.max(0, Math.floor(p.dailyStreak)) : null,
      p.lastActiveDate || null,
      typeof p.soundOn === "boolean" ? (p.soundOn ? 1 : 0) : null,
      typeof p.darkMode === "boolean" ? (p.darkMode ? 1 : 0) : null,
      p.inputMode || null,
      typeof p.onboardingDone === "boolean" ? (p.onboardingDone ? 1 : 0) : null,
      now,
      studentId
    ]
  });

  if (payload.ops && typeof payload.ops === "object") {
    for (const opId of OPS) {
      const o = payload.ops[opId];
      if (!o) continue;
      await db.execute({
        sql: `INSERT INTO operation_progress
              (student_id, op_id, stage, level, micro_tier, highest_cleared_tier, qualifier_unlocked, sets_completed, best_score_pct, best_streak, last_decision, last_played)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT(student_id, op_id) DO UPDATE SET
                stage = excluded.stage,
                level = excluded.level,
                micro_tier = excluded.micro_tier,
                highest_cleared_tier = excluded.highest_cleared_tier,
                qualifier_unlocked = excluded.qualifier_unlocked,
                sets_completed = excluded.sets_completed,
                best_score_pct = excluded.best_score_pct,
                best_streak = excluded.best_streak,
                last_decision = excluded.last_decision,
                last_played = excluded.last_played`,
        args: [
          studentId,
          opId,
          o.stage || "foundational",
          o.level || "beginner",
          Number(o.microTier ?? 0.35),
          Number(o.highestClearedTier ?? -1),
          o.qualifierUnlocked ? 1 : 0,
          Number(o.setsCompleted ?? 0),
          Number(o.bestScorePct ?? 0),
          Number(o.bestStreak ?? 0),
          o.lastDecision || "new",
          o.lastPlayed || null
        ]
      });
    }
  }

  if (payload.newSession && typeof payload.newSession === "object") {
    const ns = payload.newSession;
    await db.execute({
      sql: `INSERT INTO session_history (student_id, op_id, mode, stage, level, raw_correct, accuracy, total_sec, outcome, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        studentId,
        ns.opId || "add",
        ns.mode || "practice",
        ns.stage || "foundational",
        ns.level || "beginner",
        Number(ns.rawCorrect ?? 0),
        Number(ns.accuracy ?? 0),
        Number(ns.totalSec ?? 0),
        ns.outcome || "steady",
        ns.date || now
      ]
    });
  }

  return getStudentBundle(studentId);
}

async function getLeaderboard(sortBy = "stars", includeInactive = false) {
  await initDb();
  const db = getClient();
  const sRes = await db.execute(
    includeInactive
      ? "SELECT * FROM students ORDER BY id ASC"
      : "SELECT * FROM students WHERE active = 1 ORDER BY id ASC"
  );
  const opsRes = await db.execute("SELECT * FROM operation_progress");

  const opsByStudent = new Map();
  for (const r of opsRes.rows) {
    const sid = Number(r.student_id);
    if (!opsByStudent.has(sid)) opsByStudent.set(sid, []);
    opsByStudent.get(sid).push(r);
  }

  const rows = sRes.rows.map((s) => {
    const sid = Number(s.id);
    const sOps = opsByStudent.get(sid) || [];
    let maxTier = 0;
    let totalMilestones = 0;
    let bestOpStage = "foundational";
    let bestOpLevel = "beginner";
    for (const o of sOps) {
      const t = getTierIndex(o.stage, o.level);
      totalMilestones += t + 1;
      if (t >= maxTier) {
        maxTier = t;
        bestOpStage = o.stage;
        bestOpLevel = o.level;
      }
    }
    return {
      id: sid,
      admNo: s.adm_no,
      name: s.name,
      buddyId: s.buddy_id,
      stars: Number(s.stars),
      dailyStreak: Number(s.daily_streak),
      maxTier,
      totalMilestones,
      rankStage: bestOpStage,
      rankLevel: bestOpLevel,
      active: Boolean(s.active)
    };
  });

  if (sortBy === "rank") {
    rows.sort((a, b) => b.maxTier - a.maxTier || b.totalMilestones - a.totalMilestones || b.stars - a.stars);
  } else {
    rows.sort((a, b) => b.stars - a.stars || b.totalMilestones - a.totalMilestones || b.maxTier - a.maxTier);
  }

  return rows.map((r, i) => ({ position: i + 1, ...r }));
}

module.exports = {
  OPS,
  TIER_LADDER,
  DEFAULT_FLAGS,
  getTierIndex,
  getClient,
  getDbMode,
  initDb,
  getFlags,
  setFlags,
  getStudentBundle,
  saveStudentBundle,
  getLeaderboard
};
