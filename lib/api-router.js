const { hashSecret, verifySecret, signToken, verifyToken, extractBearer } = require("./auth");
const {
  OPS,
  getClient,
  getDbMode,
  initDb,
  getFlags,
  setFlags,
  getStudentBundle,
  saveStudentBundle,
  getLeaderboard,
  getTierIndex
} = require("./db");

async function parseJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  return new Promise((resolve) => {
    let raw = "";
    req.on("data", (chunk) => { raw += chunk; });
    req.on("end", () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve({}); }
    });
    req.on("error", () => resolve({}));
  });
}

function sendJson(res, status, data) {
  const payload = JSON.stringify(data);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(payload);
}

function sendText(res, status, text, contentType = "text/plain; charset=utf-8", filename = null) {
  res.statusCode = status;
  res.setHeader("Content-Type", contentType);
  if (filename) res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.end(text);
}

function requireRole(req, role) {
  const token = extractBearer(req);
  const claims = verifyToken(token);
  if (!claims || (role && claims.role !== role)) return null;
  return claims;
}

async function handleApiRequest(req, res) {
  try {
    await initDb();
    const urlObj = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const rawPath = urlObj.searchParams.get("__path");
    const pathname = rawPath ? ("/api/" + rawPath.replace(/^\/+/, "")).replace(/\/+$/, "") : urlObj.pathname.replace(/\/+$/, "");
    const method = (req.method || "GET").toUpperCase();
    const db = getClient();

    // 1. Health & Public Flags
    if (pathname === "/api/health" && method === "GET") {
      const flags = await getFlags();
      return sendJson(res, 200, { ok: true, dbMode: getDbMode(), defaultDarkMode: Boolean(flags.default_dark_mode) });
    }

    // 2. Student Login (Adm No. + PIN)
    if (pathname === "/api/auth/login" && method === "POST") {
      const body = await parseJsonBody(req);
      const admNo = String(body.admNo || "").trim();
      const pin = String(body.pin || "").trim();
      if (!admNo || !pin) return sendJson(res, 400, { error: "Please enter both Admission No. and PIN." });

      const r = await db.execute({ sql: "SELECT * FROM students WHERE LOWER(adm_no) = LOWER(?)", args: [admNo] });
      if (r.rows.length === 0) return sendJson(res, 401, { error: "Invalid Admission No. or PIN." });
      const st = r.rows[0];
      if (!st.active) return sendJson(res, 403, { error: "This student account is disabled. Please ask your teacher." });
      if (!verifySecret(pin, st.pin_hash)) return sendJson(res, 401, { error: "Invalid Admission No. or PIN." });

      const token = signToken({ role: "student", studentId: Number(st.id), admNo: st.adm_no });
      const student = await getStudentBundle(Number(st.id));
      const flags = await getFlags();
      return sendJson(res, 200, { token, student, flags });
    }

    // 3. Hidden Admin Login
    if (pathname === "/api/auth/admin-login" && method === "POST") {
      const body = await parseJsonBody(req);
      const username = String(body.username || "").trim();
      const password = String(body.password || "");
      const r = await db.execute("SELECT * FROM admin_config WHERE id = 1");
      if (r.rows.length === 0) return sendJson(res, 500, { error: "Admin config missing." });
      const adm = r.rows[0];
      if (username.toLowerCase() !== String(adm.username).toLowerCase() || !verifySecret(password, adm.password_hash)) {
        return sendJson(res, 401, { error: "Invalid admin username or password." });
      }
      const token = signToken({ role: "admin", username: adm.username });
      return sendJson(res, 200, { token, username: adm.username, dbMode: getDbMode() });
    }

    // 4. Student Profile & Progress Sync
    if (pathname === "/api/student/me") {
      const claims = requireRole(req, "student");
      if (!claims) return sendJson(res, 401, { error: "Unauthorized" });
      if (method === "GET") {
        const student = await getStudentBundle(claims.studentId);
        if (!student || !student.active) return sendJson(res, 403, { error: "Account unavailable" });
        const flags = await getFlags();
        return sendJson(res, 200, { student, flags });
      }
      if (method === "PUT") {
        const body = await parseJsonBody(req);
        const student = await saveStudentBundle(claims.studentId, body);
        const flags = await getFlags();
        return sendJson(res, 200, { student, flags });
      }
    }

    // 5. Leaderboard (Student if enabled by flag, or Admin always)
    if (pathname === "/api/leaderboard" && method === "GET") {
      const claims = requireRole(req, null);
      if (!claims) return sendJson(res, 401, { error: "Unauthorized" });
      const flags = await getFlags();
      if (claims.role === "student" && !flags.leaderboard_enabled) {
        return sendJson(res, 403, { error: "Leaderboard is currently turned off by admin.", disabled: true });
      }
      const sort = urlObj.searchParams.get("sort") || flags.leaderboard_default_sort || "stars";
      const rows = await getLeaderboard(sort === "rank" ? "rank" : "stars", false);
      return sendJson(res, 200, {
        sort: sort === "rank" ? "rank" : "stars",
        enabled: Boolean(flags.leaderboard_enabled),
        myStudentId: claims.role === "student" ? claims.studentId : null,
        rows
      });
    }

    // 6. Admin-only Routes
    if (pathname.startsWith("/api/admin/")) {
      const claims = requireRole(req, "admin");
      if (!claims) return sendJson(res, 401, { error: "Admin authorization required" });

      // 6a. Flags
      if (pathname === "/api/admin/flags") {
        if (method === "GET") return sendJson(res, 200, { flags: await getFlags(), dbMode: getDbMode() });
        if (method === "PUT") {
          const body = await parseJsonBody(req);
          const flags = await setFlags(body);
          return sendJson(res, 200, { flags });
        }
      }

      // 6b. Students CRUD + Bulk Create + Reset Progress
      if (pathname === "/api/admin/students") {
        if (method === "GET") {
          const sRes = await db.execute("SELECT * FROM students ORDER BY id DESC");
          const opsRes = await db.execute("SELECT * FROM operation_progress");
          const histCountRes = await db.execute("SELECT COUNT(*) as totalSessions, AVG(accuracy) as avgAcc FROM session_history");
          const opsMap = new Map();
          for (const o of opsRes.rows) {
            const sid = Number(o.student_id);
            if (!opsMap.has(sid)) opsMap.set(sid, {});
            opsMap.get(sid)[o.op_id] = {
              stage: o.stage,
              level: o.level,
              highestClearedTier: Number(o.highest_cleared_tier),
              qualifierUnlocked: Boolean(o.qualifier_unlocked),
              setsCompleted: Number(o.sets_completed),
              bestScorePct: Number(o.best_score_pct)
            };
          }
          const students = sRes.rows.map((s) => {
            const sid = Number(s.id);
            const ops = opsMap.get(sid) || {};
            let maxTier = 0;
            let bestStage = "foundational";
            let bestLevel = "beginner";
            for (const opId of OPS) {
              const o = ops[opId];
              if (o) {
                const t = getTierIndex(o.stage, o.level);
                if (t >= maxTier) { maxTier = t; bestStage = o.stage; bestLevel = o.level; }
              }
            }
            return {
              id: sid,
              admNo: s.adm_no,
              name: s.name,
              pin: s.pin_plain,
              buddyId: s.buddy_id,
              stars: Number(s.stars),
              dailyStreak: Number(s.daily_streak),
              onboardingDone: Boolean(s.onboarding_done),
              active: Boolean(s.active),
              rankStage: bestStage,
              rankLevel: bestLevel,
              maxTier,
              ops,
              createdAt: s.created_at
            };
          });
          const hc = histCountRes.rows[0] || {};
          return sendJson(res, 200, {
            students,
            stats: {
              totalStudents: students.length,
              activeStudents: students.filter((x) => x.active).length,
              totalSessions: Number(hc.totalSessions || 0),
              avgAccuracy: Math.round(Number(hc.avgAcc || 0)),
              dbMode: getDbMode()
            }
          });
        }

        if (method === "POST") {
          const body = await parseJsonBody(req);
          const flags = await getFlags();
          const list = Array.isArray(body.students) ? body.students : [body];
          const now = new Date().toISOString();
          const created = [];
          const errors = [];

          for (const item of list) {
            const admNo = String(item.admNo || "").trim();
            const name = String(item.name || "").trim();
            const pin = String(item.pin || "1234").trim();
            const stage = item.stage === "preparatory" ? "preparatory" : (item.stage === "foundational" ? "foundational" : flags.default_stage);
            const level = ["beginner", "intermediate", "advanced"].includes(item.level) ? item.level : flags.default_level;
            const skipOnboard = Boolean(item.skipOnboarding);

            if (!admNo || !name || !pin) {
              errors.push(`Missing fields for "${admNo || name || "row"}"`);
              continue;
            }
            try {
              const ins = await db.execute({
                sql: `INSERT INTO students (adm_no, name, pin_hash, pin_plain, buddy_id, stars, daily_streak, sound_on, dark_mode, input_mode, onboarding_done, active, created_at, updated_at)
                      VALUES (?, ?, ?, ?, 'pip', 0, 0, 1, ?, 'choices', ?, 1, ?, ?)`,
                args: [admNo, name.slice(0, 32), hashSecret(pin), pin, flags.default_dark_mode ? 1 : 0, skipOnboard ? 1 : 0, now, now]
              });
              const sid = Number(ins.lastInsertRowid);
              for (const opId of OPS) {
                await db.execute({
                  sql: `INSERT INTO operation_progress (student_id, op_id, stage, level, micro_tier, highest_cleared_tier, qualifier_unlocked, sets_completed, best_score_pct, best_streak, last_decision)
                        VALUES (?, ?, ?, ?, 0.35, -1, 0, 0, 0, 0, 'new')`,
                  args: [sid, opId, stage, level]
                });
              }
              created.push({ id: sid, admNo, name, pin, stage, level });
            } catch (e) {
              errors.push(`Adm No. "${admNo}" already exists or invalid.`);
            }
          }
          if (created.length === 0 && errors.length > 0) {
            return sendJson(res, 400, { error: errors.join(" "), errors });
          }
          return sendJson(res, 201, { created, errors });
        }

        if (method === "PUT") {
          const body = await parseJsonBody(req);
          const id = Number(body.id);
          if (!id) return sendJson(res, 400, { error: "Student id is required." });
          const now = new Date().toISOString();

          if (body.resetProgress) {
            const flags = await getFlags();
            const stage = body.stage || flags.default_stage;
            const level = body.level || flags.default_level;
            await db.execute({
              sql: "UPDATE students SET stars = 0, daily_streak = 0, onboarding_done = 0, updated_at = ? WHERE id = ?",
              args: [now, id]
            });
            for (const opId of OPS) {
              await db.execute({
                sql: `UPDATE operation_progress SET stage = ?, level = ?, micro_tier = 0.35, highest_cleared_tier = -1, qualifier_unlocked = 0, sets_completed = 0, best_score_pct = 0, best_streak = 0, last_decision = 'new', last_played = NULL WHERE student_id = ? AND op_id = ?`,
                args: [stage, level, id, opId]
              });
            }
            await db.execute({ sql: "DELETE FROM session_history WHERE student_id = ?", args: [id] });
            return sendJson(res, 200, { ok: true, reset: true });
          }

          if (body.name !== undefined) {
            await db.execute({ sql: "UPDATE students SET name = ?, updated_at = ? WHERE id = ?", args: [String(body.name).trim().slice(0, 32), now, id] });
          }
          if (body.pin !== undefined && String(body.pin).trim()) {
            const pin = String(body.pin).trim();
            await db.execute({ sql: "UPDATE students SET pin_hash = ?, pin_plain = ?, updated_at = ? WHERE id = ?", args: [hashSecret(pin), pin, now, id] });
          }
          if (typeof body.active === "boolean") {
            await db.execute({ sql: "UPDATE students SET active = ?, updated_at = ? WHERE id = ?", args: [body.active ? 1 : 0, now, id] });
          }
          if (body.stage && body.level) {
            const targetOps = body.opId && OPS.includes(body.opId) ? [body.opId] : OPS;
            for (const opId of targetOps) {
              await db.execute({
                sql: "UPDATE operation_progress SET stage = ?, level = ?, qualifier_unlocked = 0 WHERE student_id = ? AND op_id = ?",
                args: [body.stage, body.level, id, opId]
              });
            }
          }
          return sendJson(res, 200, { ok: true });
        }

        if (method === "DELETE") {
          const id = Number(urlObj.searchParams.get("id"));
          if (!id) return sendJson(res, 400, { error: "Student id is required." });
          await db.execute({ sql: "DELETE FROM session_history WHERE student_id = ?", args: [id] });
          await db.execute({ sql: "DELETE FROM operation_progress WHERE student_id = ?", args: [id] });
          await db.execute({ sql: "DELETE FROM students WHERE id = ?", args: [id] });
          return sendJson(res, 200, { ok: true });
        }
      }

      // 6c. Change Admin Password
      if (pathname === "/api/admin/password" && method === "PUT") {
        const body = await parseJsonBody(req);
        const currentPassword = String(body.currentPassword || "");
        const newPassword = String(body.newPassword || "");
        if (newPassword.length < 4) return sendJson(res, 400, { error: "New password must be at least 4 characters." });

        const r = await db.execute("SELECT * FROM admin_config WHERE id = 1");
        const adm = r.rows[0];
        if (!verifySecret(currentPassword, adm.password_hash)) {
          return sendJson(res, 401, { error: "Current password is incorrect." });
        }
        await db.execute({
          sql: "UPDATE admin_config SET password_hash = ?, updated_at = ? WHERE id = 1",
          args: [hashSecret(newPassword), new Date().toISOString()]
        });
        return sendJson(res, 200, { ok: true });
      }

      // 6d. Export CSV / JSON Backup
      if (pathname === "/api/admin/backup" && method === "GET") {
        const format = urlObj.searchParams.get("format") || "json";
        if (format === "csv") {
          const lb = await getLeaderboard("stars", true);
          const lines = ["Position,AdmNo,Name,Stars,Streak,HighestStage,HighestLevel,Active"];
          for (const r of lb) {
            lines.push(`${r.position},"${String(r.admNo).replace(/"/g, '""')}","${String(r.name).replace(/"/g, '""')}",${r.stars},${r.dailyStreak},${r.rankStage},${r.rankLevel},${r.active ? "Yes" : "No"}`);
          }
          return sendText(res, 200, lines.join("\n"), "text/csv; charset=utf-8", "mathsmania2-students.csv");
        }
        const flags = await getFlags();
        const students = (await db.execute("SELECT * FROM students")).rows;
        const progress = (await db.execute("SELECT * FROM operation_progress")).rows;
        const history = (await db.execute("SELECT * FROM session_history ORDER BY id DESC LIMIT 500")).rows;
        return sendJson(res, 200, { exportedAt: new Date().toISOString(), version: 2, flags, students, progress, history });
      }
    }

    return sendJson(res, 404, { error: `Route not found: ${method} ${pathname}` });
  } catch (err) {
    console.error("API error:", err);
    return sendJson(res, 500, { error: err.message || "Internal server error" });
  }
}

module.exports = { handleApiRequest };
