(function () {
  const FLAGS_CACHE_KEY = 'mm2_fb_flags_cache_v1';
  const FLAGS_CACHE_TTL_MS = 5 * 60 * 1000;
  const STAGE_ORDER = ['Foundational Beginner', 'Foundational Intermediate', 'Foundational Advanced', 'Preparatory Beginner', 'Preparatory Intermediate', 'Preparatory Advanced'];

  async function sha256Hex(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  function getDb() {
    if (!window.firebase || !window.firebase.firestore) throw new Error('Firebase SDK not loaded. See FIREBASE_MIGRATION.md.');
    if (!window.firebase.apps.length) window.firebase.initializeApp(window.MM2_FIREBASE_CONFIG);
    return window.firebase.firestore();
  }
  function checkClientLimit(key) {
    try {
      const raw = JSON.parse(localStorage.getItem(key) || 'null');
      if (raw && raw.lockedUntil && Date.now() < raw.lockedUntil) return { allowed: false, retryAfterSec: Math.ceil((raw.lockedUntil - Date.now()) / 1000) };
      return { allowed: true };
    } catch { return { allowed: true }; }
  }
  function recordClientFail(key, maxAttempts = 5, lockoutMs = 120000) {
    try {
      const now = Date.now();
      let raw = JSON.parse(localStorage.getItem(key) || 'null') || { count: 0, lockedUntil: 0 };
      if (raw.lockedUntil && now > raw.lockedUntil) raw = { count: 0, lockedUntil: 0 };
      raw.count += 1;
      if (raw.count >= maxAttempts) raw.lockedUntil = now + lockoutMs;
      localStorage.setItem(key, JSON.stringify(raw));
      return { remaining: Math.max(0, maxAttempts - raw.count), locked: raw.count >= maxAttempts, retryAfterSec: raw.lockedUntil ? Math.ceil((raw.lockedUntil - now) / 1000) : 0 };
    } catch { return { remaining: 1, locked: false, retryAfterSec: 0 }; }
  }

  window.MM2FirebaseAdapter = {
    mode: 'firebase',
    getStudentToken() { return localStorage.getItem('mm2_fb_student_adm') || null; },
    setStudentToken(t) { if (t) localStorage.setItem('mm2_fb_student_adm', t); else localStorage.removeItem('mm2_fb_student_adm'); },
    getAdminToken() { return sessionStorage.getItem('mm2_fb_admin_token') || null; },
    setAdminToken(t) { if (t) sessionStorage.setItem('mm2_fb_admin_token', t); else sessionStorage.removeItem('mm2_fb_admin_token'); },
    async getFlagsCached() {
      try {
        const cached = JSON.parse(sessionStorage.getItem(FLAGS_CACHE_KEY) || 'null');
        if (cached && Date.now() < cached.exp) return cached.data;
      } catch {}
      const snap = await getDb().collection('config').doc('flags').get();
      const flags = snap.exists ? snap.data() : {
        leaderboard_enabled: true, leaderboard_default_sort: 'stars', leaderboard_allow_user_toggle: true,
        leaderboard_limit: 50, leaderboard_show_adm_no: false, maintenance_mode: false,
        maintenance_message: 'Maths Mania 2 is undergoing quick maintenance.', allow_student_dark_mode: true,
        standard_qualifier_sec: 120, prep_adv_qualifier_sec: 210, practice_unlock_pct: 70, qualifier_pass_pct: 80,
        earned_level_protection: true, summit_vibe_enabled: true, allow_self_onboarding_level: true,
        default_stage: 'foundational', default_level: 'beginner', enabled_ops: ['add', 'sub', 'mul', 'div'],
      };
      try { sessionStorage.setItem(FLAGS_CACHE_KEY, JSON.stringify({ data: flags, exp: Date.now() + FLAGS_CACHE_TTL_MS })); } catch {}
      return flags;
    },
    async health() { return { ok: true, app: 'mathsmania2', dbMode: 'firebase-firestore', flags: await this.getFlagsCached() }; },
    async studentLogin(adm_no, pin) {
      const key = `mm2_fb_rl_${String(adm_no).toLowerCase()}`;
      const rl = checkClientLimit(key);
      if (!rl.allowed) throw new Error(`Too many tries! Please wait ${rl.retryAfterSec}s, or tap "Notify Teacher" below.`);
      const flags = await this.getFlagsCached();
      if (flags.maintenance_mode) throw new Error(flags.maintenance_message || 'Maintenance mode is active.');
      const docId = String(adm_no).trim().toLowerCase();
      const snap = await getDb().collection('students').doc(docId).get();
      if (!snap.exists) { const fail = recordClientFail(key); throw new Error(fail.locked ? `Too many tries! Wait ${fail.retryAfterSec}s.` : `Wrong Admission Number or PIN. (${fail.remaining} tries left)`); }
      const s = snap.data();
      if (!s.active) throw new Error('This student account is currently disabled. Please contact your teacher.');
      const pinHash = await sha256Hex(`${docId}:${pin}`);
      if (s.pin_hash !== pinHash && s.pin !== String(pin)) { const fail = recordClientFail(key); throw new Error(fail.locked ? `Too many tries! Wait ${fail.retryAfterSec}s.` : `Wrong Admission Number or PIN. (${fail.remaining} tries left)`); }
      localStorage.removeItem(key);
      this.setStudentToken(docId);
      return { token: docId, student: { id: docId, adm_no: s.adm_no, admNo: s.adm_no, ...s }, flags };
    },
    async reportLoginHelp(adm_no, note) {
      const cleanAdm = String(adm_no || '').trim();
      if (!cleanAdm) throw new Error('Please enter your Admission Number first.');
      await getDb().collection('login_help_reports').add({ adm_no: cleanAdm, note: String(note || 'Unable to sign in').slice(0, 220), status: 'open', created_at: new Date().toISOString() });
      return { ok: true, message: 'Your teacher has been notified!' };
    },
    async getStudentMe() {
      const docId = this.getStudentToken();
      if (!docId) throw new Error('Unauthorized');
      const [snap, flags] = await Promise.all([getDb().collection('students').doc(docId).get(), this.getFlagsCached()]);
      if (!snap.exists || !snap.data().active) throw new Error('Account unavailable');
      const s = snap.data();
      return { student: { id: docId, adm_no: s.adm_no, admNo: s.adm_no, ...s }, flags };
    },
    async saveStudentProgress(payload) {
      const docId = this.getStudentToken();
      if (!docId) throw new Error('Unauthorized');
      const profile = payload.profile || {};
      await getDb().collection('students').doc(docId).set({ profile, ops: payload.ops || {}, total_stars: Number(profile.stars || 0), updated_at: new Date().toISOString() }, { merge: true });
      return { ok: true };
    },
    async getLeaderboard(sort = 'stars') {
      const flags = await this.getFlagsCached();
      if (!flags.leaderboard_enabled) return { enabled: false, sort, allow_toggle: false, entries: [] };
      const orderField = sort === 'rank' ? 'highest_stage_idx' : 'total_stars';
      const snap = await getDb().collection('students').where('active', '==', true).orderBy(orderField, 'desc').limit(Number(flags.leaderboard_limit) || 50).get();
      const me = this.getStudentToken();
      return {
        enabled: true, sort, allow_toggle: Boolean(flags.leaderboard_allow_user_toggle), show_adm_no: Boolean(flags.leaderboard_show_adm_no),
        entries: snap.docs.map((d, i) => {
          const r = d.data();
          return { position: i + 1, id: d.id, adm_no: flags.leaderboard_show_adm_no ? r.adm_no : undefined, name: r.name, total_stars: Number(r.total_stars) || 0, highest_stage_idx: Number(r.highest_stage_idx) || 0, highest_stage: r.highest_stage || STAGE_ORDER[0], best_score: Number(r.best_score) || 0, isCurrentUser: me === d.id };
        }),
      };
    },
  };
})();
