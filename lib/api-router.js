const crypto = require('crypto');
const {
  STAGE_ORDER, getClient, getDbMode, initDb, getFlags, updateFlags,
  createAdminSession, verifyAdminSession, listAdminSessions, revokeAdminSession, revokeAllAdminSessions,
  logAudit, getAuditLogs, getStudentProfile, saveStudentProgress, getLeaderboard, getAdminOverviewStats,
  invalidateLeaderboardCache, createLoginHelpReport, listLoginHelpReports, resolveLoginHelpReport,
} = require('./db');
const {
  hashSecret, verifySecret, isLegacyHash, signToken, verifyToken, extractBearerToken,
} = require('./auth');
const {
  getClientIp, getUserAgent, applySecurityHeaders, checkRateLimit,
  recordFailedAttempt, clearRateLimit, evaluatePasswordStrength,
} = require('./security');

function sendJson(res, status, data) {
  applySecurityHeaders(res, true);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    if (req.body && typeof req.body === 'object') return resolve(req.body);
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) reject(new Error('Payload too large'));
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { resolve({}); }
    });
    req.on('error', reject);
  });
}

function requireStudent(req) {
  const token = extractBearerToken(req);
  const payload = verifyToken(token);
  if (!payload || payload.role !== 'student' || !payload.studentId) return null;
  return payload;
}

async function requireAdmin(req) {
  const token = extractBearerToken(req);
  const payload = verifyToken(token);
  if (!payload || payload.role !== 'admin') return null;
  if (payload.jti) {
    const valid = await verifyAdminSession(payload.jti);
    if (!valid) return null;
  }
  return payload;
}

function isUsingDefaultPassword(passwordHash) {
  const defaultPass = process.env.DEFAULT_ADMIN_PASS || '1234';
  return verifySecret(defaultPass, passwordHash);
}

function csvEscape(value) {
  return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

async function handleApiRequest(req, res) {
  await initDb();
  const db = getClient();
  const ip = getClientIp(req);
  const userAgent = getUserAgent(req);

  const urlObj = new URL(req.url, 'http://localhost');
  const queryPath = urlObj.searchParams.get('__path');
  let pathname = queryPath ? `/api/${queryPath.replace(/^\/+/, '')}` : urlObj.pathname;
  pathname = pathname.replace(/\/+$/, '') || '/';
  const method = (req.method || 'GET').toUpperCase();

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (method === 'OPTIONS') {
    applySecurityHeaders(res, true);
    res.statusCode = 204;
    return res.end();
  }

  try {
    if (pathname === '/api/health' && method === 'GET') {
      const flags = await getFlags();
      return sendJson(res, 200, { ok: true, app: 'mathsmania2', dbMode: getDbMode(), flags });
    }

    if (pathname === '/api/auth/login' && method === 'POST') {
      const body = await readBody(req);
      const admNo = String(body.adm_no || '').trim();
      const pin = String(body.pin || '').trim();
      if (!admNo || !pin) return sendJson(res, 400, { error: 'Admission Number and PIN are required.' });

      const limitKey = `${ip}:${admNo.toLowerCase()}`;
      const rl = checkRateLimit('student-login', limitKey);
      if (!rl.allowed) {
        return sendJson(res, 429, {
          error: `Too many tries! Please wait ${rl.retryAfterSec}s, or tap "Notify Teacher" below.`,
          retryAfterSec: rl.retryAfterSec,
        });
      }

      const flags = await getFlags();
      if (flags.maintenance_mode) {
        return sendJson(res, 503, { error: flags.maintenance_message || 'Maths Mania 2 is currently in maintenance mode.', maintenance: true });
      }

      const result = await db.execute({ sql: 'SELECT * FROM students WHERE lower(adm_no) = lower(?)', args: [admNo] });
      if (result.rows.length === 0) {
        const fail = recordFailedAttempt('student-login', limitKey, { maxAttempts: 5, windowMs: 10 * 60 * 1000, lockoutMs: 2 * 60 * 1000 });
        return sendJson(res, fail.locked ? 429 : 401, {
          error: fail.locked ? `Too many tries! Please wait ${fail.retryAfterSec}s, or tap "Notify Teacher" below.` : `Wrong Admission Number or PIN. (${fail.remaining} ${fail.remaining === 1 ? 'try' : 'tries'} left)`,
          retryAfterSec: fail.retryAfterSec,
        });
      }

      const student = result.rows[0];
      if (!student.active) return sendJson(res, 403, { error: 'This student account is currently disabled. Please contact your teacher.' });
      if (!verifySecret(pin, student.pin_hash)) {
        const fail = recordFailedAttempt('student-login', limitKey, { maxAttempts: 5, windowMs: 10 * 60 * 1000, lockoutMs: 2 * 60 * 1000 });
        return sendJson(res, fail.locked ? 429 : 401, {
          error: fail.locked ? `Too many tries! Please wait ${fail.retryAfterSec}s, or tap "Notify Teacher" below.` : `Wrong Admission Number or PIN. (${fail.remaining} ${fail.remaining === 1 ? 'try' : 'tries'} left)`,
          remainingAttempts: fail.remaining, locked: fail.locked, retryAfterSec: fail.retryAfterSec,
        });
      }

      clearRateLimit('student-login', limitKey);
      const now = new Date().toISOString();
      if (isLegacyHash(student.pin_hash)) {
        await db.execute({ sql: 'UPDATE students SET pin_hash = ?, last_login_at = ?, updated_at = ? WHERE id = ?', args: [hashSecret(pin), now, now, student.id] });
      } else {
        await db.execute({ sql: 'UPDATE students SET last_login_at = ? WHERE id = ?', args: [now, student.id] });
      }

      const token = signToken({ role: 'student', studentId: Number(student.id), adm_no: student.adm_no });
      const profile = await getStudentProfile(Number(student.id));
      return sendJson(res, 200, { token, student: profile, flags });
    }

    if (pathname === '/api/auth/login-help' && method === 'POST') {
      const rl = checkRateLimit('login-help', ip);
      if (!rl.allowed) return sendJson(res, 429, { error: `You already notified your teacher. Please wait ${rl.retryAfterSec}s before sending another report.` });
      const body = await readBody(req);
      const admNo = String(body.adm_no || '').trim();
      const note = String(body.note || 'Unable to sign in').trim();
      if (!admNo) return sendJson(res, 400, { error: 'Please enter your Admission Number first so your teacher knows who needs help.' });
      recordFailedAttempt('login-help', ip, { maxAttempts: 3, windowMs: 10 * 60 * 1000, lockoutMs: 5 * 60 * 1000 });
      const report = await createLoginHelpReport({ admNo, note, ip });
      await logAudit({ actor: `student:${admNo}`, action: 'student_login_help_reported', target: report.student_name ? `${report.student_name} (${admNo})` : admNo, details: { note }, ip });
      return sendJson(res, 201, { ok: true, report, message: 'Your teacher has been notified! They can check your Admission No. and help you sign in.' });
    }

    if (pathname === '/api/auth/admin-login' && method === 'POST') {
      const body = await readBody(req);
      const username = String(body.username || '').trim();
      const password = String(body.password || '').trim();
      if (!username || !password) return sendJson(res, 400, { error: 'Username and password are required.' });

      const rl = checkRateLimit('admin-login', ip);
      if (!rl.allowed) {
        await logAudit({ actor: username, action: 'admin_login_blocked', target: 'admin_portal', details: { retryAfterSec: rl.retryAfterSec }, ip });
        return sendJson(res, 429, { error: `Account temporarily locked due to repeated failed attempts. Retry in ${rl.retryAfterSec}s.`, retryAfterSec: rl.retryAfterSec });
      }

      const resAdmin = await db.execute('SELECT username, password_hash FROM admin_config WHERE id = 1');
      if (resAdmin.rows.length === 0) return sendJson(res, 500, { error: 'Admin account not initialized.' });
      const admin = resAdmin.rows[0];
      if (admin.username !== username || !verifySecret(password, admin.password_hash)) {
        const fail = recordFailedAttempt('admin-login', ip, { maxAttempts: 5, windowMs: 15 * 60 * 1000, lockoutMs: 15 * 60 * 1000 });
        await logAudit({ actor: username || 'unknown', action: 'admin_login_failed', target: 'admin_portal', details: { attempts: fail.attempts, locked: fail.locked }, ip });
        return sendJson(res, fail.locked ? 429 : 401, {
          error: fail.locked ? `Too many failed attempts. Admin login locked for ${Math.ceil(fail.retryAfterSec / 60)} minutes.` : `Invalid admin credentials. (${fail.remaining} attempts remaining)`,
          remainingAttempts: fail.remaining,
        });
      }

      clearRateLimit('admin-login', ip);
      let activeHash = admin.password_hash;
      if (isLegacyHash(activeHash)) {
        activeHash = hashSecret(password);
        await db.execute({ sql: 'UPDATE admin_config SET password_hash = ?, updated_at = ? WHERE id = 1', args: [activeHash, new Date().toISOString()] });
      }

      const sessionId = crypto.randomBytes(16).toString('hex');
      await createAdminSession({ sessionId, username: admin.username, ip, userAgent });
      await logAudit({ actor: admin.username, action: 'admin_login_success', target: 'admin_portal', details: { sessionId: sessionId.slice(0, 8) }, ip });

      const token = signToken({ role: 'admin', username: admin.username, jti: sessionId }, 60 * 60 * 12);
      const flags = await getFlags();
      return sendJson(res, 200, { token, admin: { username: admin.username, sessionId, defaultPasswordWarning: isUsingDefaultPassword(activeHash) }, flags });
    }

    if (pathname === '/api/auth/admin-logout' && method === 'POST') {
      const admin = await requireAdmin(req);
      if (admin?.jti) {
        await revokeAdminSession(admin.jti);
        await logAudit({ actor: admin.username, action: 'admin_logout', target: 'admin_portal', ip });
      }
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/student/me') {
      const auth = requireStudent(req);
      if (!auth) return sendJson(res, 401, { error: 'Unauthorized. Please sign in.' });
      if (method === 'GET') {
        const profile = await getStudentProfile(auth.studentId);
        if (!profile || !profile.active) return sendJson(res, 403, { error: 'Account unavailable or disabled.' });
        return sendJson(res, 200, { student: profile, flags: await getFlags() });
      }
      if (method === 'PUT') {
        const body = await readBody(req);
        const updated = await saveStudentProgress(auth.studentId, body);
        return sendJson(res, 200, { student: updated, flags: await getFlags() });
      }
    }

    if (pathname === '/api/leaderboard' && method === 'GET') {
      const flags = await getFlags();
      const admin = await requireAdmin(req);
      const student = requireStudent(req);
      if (!admin && !flags.leaderboard_enabled) {
        return sendJson(res, 200, { enabled: false, sort: flags.leaderboard_default_sort, allow_toggle: flags.leaderboard_allow_user_toggle, show_adm_no: Boolean(flags.leaderboard_show_adm_no), entries: [] });
      }
      let requestedSort = urlObj.searchParams.get('sort') || flags.leaderboard_default_sort || 'stars';
      if (!['stars', 'rank'].includes(requestedSort)) requestedSort = 'stars';
      if (!admin && !flags.leaderboard_allow_user_toggle) requestedSort = flags.leaderboard_default_sort || 'stars';
      const rawEntries = await getLeaderboard(requestedSort, flags.leaderboard_limit || 50);
      const showAdmNo = Boolean(admin || flags.leaderboard_show_adm_no);
      const entries = rawEntries.map((e) => ({ ...e, adm_no: showAdmNo ? e.adm_no : undefined, isCurrentUser: student ? student.studentId === e.id : false }));
      return sendJson(res, 200, { enabled: true, sort: requestedSort, allow_toggle: Boolean(flags.leaderboard_allow_user_toggle), show_adm_no: showAdmNo, entries });
    }

    if (pathname.startsWith('/api/admin/')) {
      const admin = await requireAdmin(req);
      if (!admin) return sendJson(res, 401, { error: 'Admin authentication required.' });

      if (pathname === '/api/admin/overview' && method === 'GET') {
        const [stats, flags, adminRow, recentAudit] = await Promise.all([
          getAdminOverviewStats(), getFlags(), db.execute('SELECT username, password_hash, updated_at FROM admin_config WHERE id = 1'), getAuditLogs({ limit: 8 }),
        ]);
        const cfg = adminRow.rows[0] || {};
        return sendJson(res, 200, { stats, flags, admin: { username: cfg.username || admin.username, sessionId: admin.jti, updatedAt: cfg.updated_at, defaultPasswordWarning: isUsingDefaultPassword(cfg.password_hash) }, recentAudit });
      }

      if (pathname === '/api/admin/flags') {
        if (method === 'GET') return sendJson(res, 200, { flags: await getFlags() });
        if (method === 'PUT') {
          const body = await readBody(req);
          const updated = await updateFlags(body.flags || body);
          await logAudit({ actor: admin.username, action: 'flags_updated', target: 'app_flags', details: { keys: Object.keys(body.flags || body) }, ip });
          return sendJson(res, 200, { flags: updated });
        }
      }

      if (pathname === '/api/admin/students') {
        if (method === 'GET') {
          const q = (urlObj.searchParams.get('q') || '').trim().toLowerCase();
          const status = (urlObj.searchParams.get('status') || 'all').toLowerCase();
          const stage = urlObj.searchParams.get('stage') || 'all';
          const sort = urlObj.searchParams.get('sort') || 'recent';
          let orderBy = 'id DESC';
          if (sort === 'stars') orderBy = 'total_stars DESC, highest_stage_idx DESC, id ASC';
          else if (sort === 'rank') orderBy = 'highest_stage_idx DESC, total_stars DESC, id ASC';
          else if (sort === 'name') orderBy = 'lower(name) ASC';
          else if (sort === 'adm_no') orderBy = 'adm_no ASC';

          const list = await db.execute(`SELECT id, adm_no, name, pin_display, active, total_stars, highest_stage_idx, highest_stage, best_score, total_sessions, last_login_at, created_at FROM students ORDER BY ${orderBy}`);
          let students = list.rows.map((r) => ({
            id: Number(r.id), adm_no: r.adm_no, name: r.name, pin: r.pin_display, active: Boolean(r.active),
            total_stars: Number(r.total_stars) || 0, highest_stage_idx: Number(r.highest_stage_idx) || 0,
            highest_stage: r.highest_stage || STAGE_ORDER[0], best_score: Number(r.best_score) || 0,
            total_sessions: Number(r.total_sessions) || 0, last_login_at: r.last_login_at, created_at: r.created_at,
          }));
          if (q) students = students.filter((s) => s.name.toLowerCase().includes(q) || s.adm_no.toLowerCase().includes(q) || s.highest_stage.toLowerCase().includes(q));
          if (status === 'active') students = students.filter((s) => s.active);
          else if (status === 'disabled') students = students.filter((s) => !s.active);
          if (stage !== 'all') students = students.filter((s) => s.highest_stage === stage);
          return sendJson(res, 200, { students });
        }

        if (method === 'POST') {
          const body = await readBody(req);
          const now = new Date().toISOString();
          if (Array.isArray(body.students)) {
            let created = 0;
            const skipped = [];
            for (const item of body.students) {
              const admNo = String(item.adm_no || '').trim();
              const name = String(item.name || '').trim();
              const pin = String(item.pin || '').trim();
              if (!admNo || !name || !pin) { skipped.push({ adm_no: admNo || '?', reason: 'Missing adm_no, name, or pin' }); continue; }
              try {
                await db.execute({ sql: `INSERT INTO students (adm_no, name, pin_hash, pin_display, active, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)`, args: [admNo, name, hashSecret(pin), pin, now, now] });
                created++;
              } catch { skipped.push({ adm_no: admNo, reason: 'Duplicate Admission No.' }); }
            }
            invalidateLeaderboardCache();
            await logAudit({ actor: admin.username, action: 'students_bulk_imported', target: `${created} created`, details: { created, skippedCount: skipped.length }, ip });
            return sendJson(res, 200, { created, skipped });
          }

          const admNo = String(body.adm_no || '').trim();
          const name = String(body.name || '').trim();
          const pin = String(body.pin || '').trim();
          if (!admNo || !name || !pin) return sendJson(res, 400, { error: 'Admission No, Name, and PIN are required.' });
          if (pin.length < 3 || pin.length > 12) return sendJson(res, 400, { error: 'PIN must be between 3 and 12 characters.' });
          try {
            const ins = await db.execute({ sql: `INSERT INTO students (adm_no, name, pin_hash, pin_display, active, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)`, args: [admNo, name, hashSecret(pin), pin, now, now] });
            const newId = Number(ins.lastInsertRowid);
            invalidateLeaderboardCache();
            await logAudit({ actor: admin.username, action: 'student_created', target: `${name} (${admNo})`, details: { studentId: newId }, ip });
            return sendJson(res, 201, { student: { id: newId, adm_no: admNo, name, pin, active: true } });
          } catch { return sendJson(res, 409, { error: `Admission No. "${admNo}" already exists.` }); }
        }

        if (method === 'PUT') {
          const body = await readBody(req);
          const id = Number(body.id);
          if (!id) return sendJson(res, 400, { error: 'Student ID is required.' });
          const now = new Date().toISOString();
          const existing = await db.execute({ sql: 'SELECT id, adm_no, name FROM students WHERE id = ?', args: [id] });
          if (existing.rows.length === 0) return sendJson(res, 404, { error: 'Student not found.' });
          const targetLabel = `${existing.rows[0].name} (${existing.rows[0].adm_no})`;

          if (body.reset_progress) {
            await db.execute({ sql: 'DELETE FROM operation_progress WHERE student_id = ?', args: [id] });
            await db.execute({ sql: 'DELETE FROM session_history WHERE student_id = ?', args: [id] });
            await db.execute({ sql: `UPDATE students SET profile_json = '{}', ops_json = '{}', total_stars = 0, highest_stage_idx = 0, highest_stage = ?, best_score = 0, total_sessions = 0, updated_at = ? WHERE id = ?`, args: [STAGE_ORDER[0], now, id] });
            await logAudit({ actor: admin.username, action: 'student_progress_reset', target: targetLabel, details: { studentId: id }, ip });
          }

          const updates = [];
          const args = [];
          if (typeof body.name === 'string' && body.name.trim()) { updates.push('name = ?'); args.push(body.name.trim()); }
          if (typeof body.adm_no === 'string' && body.adm_no.trim()) { updates.push('adm_no = ?'); args.push(body.adm_no.trim()); }
          if (typeof body.pin === 'string' && body.pin.trim()) { const cleanPin = body.pin.trim(); updates.push('pin_hash = ?', 'pin_display = ?'); args.push(hashSecret(cleanPin), cleanPin); }
          if (typeof body.active === 'boolean') { updates.push('active = ?'); args.push(body.active ? 1 : 0); }

          if (updates.length > 0) {
            updates.push('updated_at = ?');
            args.push(now, id);
            try { await db.execute({ sql: `UPDATE students SET ${updates.join(', ')} WHERE id = ?`, args }); }
            catch { return sendJson(res, 409, { error: 'Admission No. already in use by another student.' }); }
            await logAudit({ actor: admin.username, action: 'student_updated', target: targetLabel, details: { studentId: id, pinChanged: Boolean(body.pin), active: typeof body.active === 'boolean' ? body.active : undefined }, ip });
          }
          invalidateLeaderboardCache();
          return sendJson(res, 200, { ok: true });
        }

        if (method === 'DELETE') {
          const id = Number(urlObj.searchParams.get('id'));
          if (!id) return sendJson(res, 400, { error: 'Student ID is required.' });
          const existing = await db.execute({ sql: 'SELECT adm_no, name FROM students WHERE id = ?', args: [id] });
          await db.execute({ sql: 'DELETE FROM operation_progress WHERE student_id = ?', args: [id] });
          await db.execute({ sql: 'DELETE FROM session_history WHERE student_id = ?', args: [id] });
          await db.execute({ sql: 'DELETE FROM students WHERE id = ?', args: [id] });
          invalidateLeaderboardCache();
          if (existing.rows.length > 0) await logAudit({ actor: admin.username, action: 'student_deleted', target: `${existing.rows[0].name} (${existing.rows[0].adm_no})`, details: { studentId: id }, ip });
          return sendJson(res, 200, { ok: true });
        }
      }

      if (pathname === '/api/admin/students/activity' && method === 'GET') {
        const id = Number(urlObj.searchParams.get('id'));
        if (!id) return sendJson(res, 400, { error: 'Student ID is required.' });
        const profile = await getStudentProfile(id);
        if (!profile) return sendJson(res, 404, { error: 'Student not found.' });
        const pinRes = await db.execute({ sql: 'SELECT pin_display FROM students WHERE id = ?', args: [id] });
        return sendJson(res, 200, { student: { ...profile, pin: pinRes.rows[0]?.pin_display || '' } });
      }

      if (pathname === '/api/admin/students/bulk-action' && method === 'POST') {
        const body = await readBody(req);
        const ids = Array.isArray(body.ids) ? body.ids.map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];
        const action = String(body.action || '');
        if (!ids.length) return sendJson(res, 400, { error: 'Select at least one student.' });
        if (!['enable', 'disable', 'reset_progress', 'delete'].includes(action)) return sendJson(res, 400, { error: 'Invalid bulk action.' });
        const now = new Date().toISOString();
        const placeholders = ids.map(() => '?').join(',');
        if (action === 'enable' || action === 'disable') {
          await db.execute({ sql: `UPDATE students SET active = ?, updated_at = ? WHERE id IN (${placeholders})`, args: [action === 'enable' ? 1 : 0, now, ...ids] });
        } else if (action === 'reset_progress') {
          await db.execute({ sql: `DELETE FROM operation_progress WHERE student_id IN (${placeholders})`, args: ids });
          await db.execute({ sql: `DELETE FROM session_history WHERE student_id IN (${placeholders})`, args: ids });
          await db.execute({ sql: `UPDATE students SET profile_json = '{}', ops_json = '{}', total_stars = 0, highest_stage_idx = 0, highest_stage = ?, best_score = 0, total_sessions = 0, updated_at = ? WHERE id IN (${placeholders})`, args: [STAGE_ORDER[0], now, ...ids] });
        } else if (action === 'delete') {
          await db.execute({ sql: `DELETE FROM operation_progress WHERE student_id IN (${placeholders})`, args: ids });
          await db.execute({ sql: `DELETE FROM session_history WHERE student_id IN (${placeholders})`, args: ids });
          await db.execute({ sql: `DELETE FROM students WHERE id IN (${placeholders})`, args: ids });
        }
        invalidateLeaderboardCache();
        await logAudit({ actor: admin.username, action: `students_bulk_${action}`, target: `${ids.length} students`, details: { count: ids.length, ids }, ip });
        return sendJson(res, 200, { ok: true, affected: ids.length });
      }

      if ((pathname === '/api/admin/password' || pathname === '/api/admin/credentials') && method === 'PUT') {
        const body = await readBody(req);
        const currentPassword = String(body.current_password || '');
        const newPassword = String(body.new_password || '').trim();
        const newUsername = typeof body.new_username === 'string' ? body.new_username.trim() : '';
        if (!currentPassword) return sendJson(res, 400, { error: 'Current password is required.' });
        if (newPassword && newPassword.length < 4) return sendJson(res, 400, { error: 'New password must be at least 4 characters.' });
        if (!newPassword && !newUsername) return sendJson(res, 400, { error: 'Provide a new username or new password.' });

        const resAdmin = await db.execute('SELECT username, password_hash FROM admin_config WHERE id = 1');
        if (resAdmin.rows.length === 0 || !verifySecret(currentPassword, resAdmin.rows[0].password_hash)) return sendJson(res, 401, { error: 'Current password is incorrect.' });
        const finalUser = newUsername || resAdmin.rows[0].username;
        const finalHash = newPassword ? hashSecret(newPassword) : resAdmin.rows[0].password_hash;
        await db.execute({ sql: 'UPDATE admin_config SET username = ?, password_hash = ?, updated_at = ? WHERE id = 1', args: [finalUser, finalHash, new Date().toISOString()] });
        if (newPassword) await revokeAllAdminSessions(admin.jti);
        await logAudit({ actor: finalUser, action: 'admin_credentials_updated', target: 'admin_config', details: { usernameChanged: Boolean(newUsername && newUsername !== resAdmin.rows[0].username), passwordChanged: Boolean(newPassword), strength: newPassword ? evaluatePasswordStrength(newPassword).label : undefined }, ip });
        return sendJson(res, 200, { ok: true, username: finalUser, defaultPasswordWarning: isUsingDefaultPassword(finalHash) });
      }

      if (pathname === '/api/admin/sessions') {
        if (method === 'GET') {
          const sessions = await listAdminSessions();
          return sendJson(res, 200, { currentSessionId: admin.jti, sessions: sessions.map((s) => ({ ...s, isCurrent: s.session_id === admin.jti })) });
        }
        if (method === 'DELETE') {
          const targetId = urlObj.searchParams.get('session_id');
          if (targetId === 'all_others') {
            await revokeAllAdminSessions(admin.jti);
            await logAudit({ actor: admin.username, action: 'admin_sessions_revoked_others', target: 'admin_sessions', ip });
            return sendJson(res, 200, { ok: true });
          }
          if (targetId) {
            await revokeAdminSession(targetId);
            await logAudit({ actor: admin.username, action: 'admin_session_revoked', target: targetId.slice(0, 8), ip });
            return sendJson(res, 200, { ok: true });
          }
          return sendJson(res, 400, { error: 'session_id parameter required.' });
        }
      }

      if (pathname === '/api/admin/help-reports') {
        if (method === 'GET') {
          const status = urlObj.searchParams.get('status') || 'open';
          return sendJson(res, 200, { reports: await listLoginHelpReports({ status }) });
        }
        if (method === 'PUT') {
          const body = await readBody(req);
          if (!body.id) return sendJson(res, 400, { error: 'Report ID required.' });
          await resolveLoginHelpReport(body.id);
          await logAudit({ actor: admin.username, action: 'login_help_resolved', target: String(body.id), ip });
          return sendJson(res, 200, { ok: true });
        }
      }

      if (pathname === '/api/admin/audit' && method === 'GET') {
        return sendJson(res, 200, { logs: await getAuditLogs({ limit: urlObj.searchParams.get('limit') || 80, action: urlObj.searchParams.get('action') || 'all' }) });
      }

      if (pathname === '/api/admin/danger/reset-all' && method === 'POST') {
        const body = await readBody(req);
        const mode = String(body.mode || '');
        const confirmText = String(body.confirm || '').trim();
        if (mode === 'reset_progress') {
          if (confirmText !== 'RESET PROGRESS') return sendJson(res, 400, { error: 'Type "RESET PROGRESS" to confirm.' });
          const now = new Date().toISOString();
          await db.execute('DELETE FROM operation_progress');
          await db.execute('DELETE FROM session_history');
          await db.execute({ sql: `UPDATE students SET profile_json = '{}', ops_json = '{}', total_stars = 0, highest_stage_idx = 0, highest_stage = ?, best_score = 0, total_sessions = 0, updated_at = ?`, args: [STAGE_ORDER[0], now] });
          invalidateLeaderboardCache();
          await logAudit({ actor: admin.username, action: 'danger_reset_all_progress', target: 'all_students', ip });
          return sendJson(res, 200, { ok: true });
        }
        if (mode === 'delete_all_students') {
          if (confirmText !== 'DELETE ALL STUDENTS') return sendJson(res, 400, { error: 'Type "DELETE ALL STUDENTS" to confirm.' });
          await db.execute('DELETE FROM operation_progress');
          await db.execute('DELETE FROM session_history');
          await db.execute('DELETE FROM students');
          invalidateLeaderboardCache();
          await logAudit({ actor: admin.username, action: 'danger_delete_all_students', target: 'all_students', ip });
          return sendJson(res, 200, { ok: true });
        }
        return sendJson(res, 400, { error: 'Invalid reset mode.' });
      }

      if (pathname === '/api/admin/backup' && method === 'GET') {
        const format = urlObj.searchParams.get('format') || 'json';
        const students = (await db.execute('SELECT id, adm_no, name, pin_display, active, total_stars, highest_stage, best_score, total_sessions, last_login_at, created_at FROM students ORDER BY id ASC')).rows;
        const progress = (await db.execute('SELECT * FROM operation_progress')).rows;
        const history = (await db.execute('SELECT * FROM session_history ORDER BY id DESC LIMIT 1000')).rows;
        const flags = await getFlags();
        await logAudit({ actor: admin.username, action: 'data_exported', target: format, details: { studentCount: students.length }, ip });

        if (format === 'csv') {
          const headers = ['adm_no', 'name', 'pin', 'active', 'total_stars', 'highest_stage', 'best_score', 'total_sessions', 'last_login_at'];
          const lines = [headers.join(','), ...students.map((s) => [csvEscape(s.adm_no), csvEscape(s.name), csvEscape(s.pin_display), s.active ? 'active' : 'disabled', s.total_stars, csvEscape(s.highest_stage), s.best_score, s.total_sessions, csvEscape(s.last_login_at || '')].join(','))];
          applySecurityHeaders(res, true);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/csv; charset=utf-8');
          res.setHeader('Content-Disposition', 'attachment; filename="mathsmania2-students.csv"');
          return res.end(lines.join('\n'));
        }
        if (format === 'attempts_csv') {
          const histJoined = (await db.execute(`SELECT sh.id, s.adm_no, s.name, sh.operation, sh.stage, sh.score, sh.accuracy, sh.correct, sh.wrong, sh.best_streak, sh.passed, sh.stars_earned, sh.played_at FROM session_history sh JOIN students s ON s.id = sh.student_id ORDER BY sh.id DESC LIMIT 2000`)).rows;
          const headers = ['id', 'adm_no', 'name', 'operation', 'stage', 'score', 'accuracy', 'correct', 'wrong', 'best_streak', 'passed', 'stars_earned', 'played_at'];
          const lines = [headers.join(','), ...histJoined.map((h) => [h.id, csvEscape(h.adm_no), csvEscape(h.name), csvEscape(h.operation), csvEscape(h.stage), h.score, h.accuracy, h.correct, h.wrong, h.best_streak, h.passed ? 'yes' : 'no', h.stars_earned, csvEscape(h.played_at)].join(','))];
          applySecurityHeaders(res, true);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/csv; charset=utf-8');
          res.setHeader('Content-Disposition', 'attachment; filename="mathsmania2-attempts.csv"');
          return res.end(lines.join('\n'));
        }
        return sendJson(res, 200, { exported_at: new Date().toISOString(), app: 'mathsmania2', dbMode: getDbMode(), flags, students, operation_progress: progress, session_history: history });
      }
    }

    return sendJson(res, 404, { error: `API route not found: ${method} ${pathname}` });
  } catch (err) {
    console.error('[API Error]', err);
    return sendJson(res, 500, { error: 'Internal server error.' });
  }
}

module.exports = { handleApiRequest };
