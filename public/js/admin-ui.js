(function () {
  const state = { section: 'overview', adminUser: 'admin', defaultPasswordWarning: false, flags: {}, students: [], selectedIds: new Set(), showPins: false, helpReports: [], overview: null, drawerStudentId: null };
  function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function fmtDate(iso) { if (!iso) return '—'; try { return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return iso; } }
  function scorePassword(pwd) {
    const p = String(pwd || '');
    let score = 0;
    if (p.length >= 6) score++; if (p.length >= 10) score++;
    if (/[a-z]/.test(p) && /[A-Z]/.test(p)) score++; if (/\d/.test(p)) score++; if (/[^A-Za-z0-9]/.test(p)) score++;
    const meta = [
      { label: 'Very Weak', color: '#e11d48', pct: 15 }, { label: 'Weak', color: '#f97316', pct: 32 },
      { label: 'Fair', color: '#f59e0b', pct: 52 }, { label: 'Good', color: '#10b981', pct: 74 },
      { label: 'Strong', color: '#059669', pct: 90 }, { label: 'Excellent', color: '#4f46e5', pct: 100 },
    ];
    return meta[Math.min(score, meta.length - 1)];
  }

  function init() {
    const gate = document.getElementById('adminAuthGate');
    const gateForm = document.getElementById('adminLoginForm');
    const gateUser = document.getElementById('adminUserInput');
    const gatePass = document.getElementById('adminPassInput');
    const gateTogglePass = document.getElementById('toggleAdminPassBtn');
    const gateError = document.getElementById('adminLoginError');
    const gateSubmit = document.getElementById('adminLoginSubmitBtn');
    const shell = document.getElementById('adminShell');
    const sidebar = document.getElementById('adminSidebar');
    const sidebarBackdrop = document.getElementById('adminSidebarBackdrop');
    const menuBtn = document.getElementById('adminMobileMenuBtn');
    const topTitle = document.getElementById('adminTopTitle');
    const bodyEl = document.getElementById('adminMainBody');
    const defaultPwdBanner = document.getElementById('adminDefaultPwdBanner');
    const helpCountPill = document.getElementById('adminNavHelpPill');
    const studentCountPill = document.getElementById('adminNavStudentsPill');
    const adminUserBadge = document.getElementById('adminUserBadge');
    const drawerBackdrop = document.getElementById('studentDrawerBackdrop');
    const drawerTitle = document.getElementById('studentDrawerTitle');
    const drawerBody = document.getElementById('studentDrawerBody');
    if (!gate || !shell) return;

    function closeMobileSidebar() { sidebar?.classList.remove('is-open'); sidebarBackdrop?.classList.remove('is-open'); }
    menuBtn?.addEventListener('click', () => { sidebar?.classList.toggle('is-open'); sidebarBackdrop?.classList.toggle('is-open'); });
    sidebarBackdrop?.addEventListener('click', closeMobileSidebar);
    document.getElementById('adminThemeToggleBtn')?.addEventListener('click', () => document.documentElement.classList.toggle('dark'));
    gateTogglePass?.addEventListener('click', () => {
      const show = gatePass.type === 'password';
      gatePass.type = show ? 'text' : 'password';
      gateTogglePass.innerHTML = show ? '<i data-lucide="eye-off" class="w-4 h-4"></i>' : '<i data-lucide="eye" class="w-4 h-4"></i>';
      if (window.lucide) lucide.createIcons();
    });
    document.querySelectorAll('[data-exit-admin]').forEach((btn) => btn.addEventListener('click', () => {
      window.history.replaceState({}, '', window.location.origin + window.location.pathname.replace(/\/admin$/, '/'));
      gate.classList.add('hidden'); shell.classList.add('hidden');
      window.MM2LoginUI?.show(state.flags);
    }));
    document.getElementById('adminLogoutBtn')?.addEventListener('click', async () => {
      await window.MM2Api.adminLogout();
      shell.classList.add('hidden'); gate.classList.remove('hidden'); gatePass.value = '';
      window.MM2Toast?.('Signed out of Admin Command Center', 'success');
    });
    document.querySelectorAll('[data-admin-section]').forEach((btn) => btn.addEventListener('click', () => { switchSection(btn.getAttribute('data-admin-section')); closeMobileSidebar(); }));
    document.getElementById('jumpToSecurityBtn')?.addEventListener('click', () => switchSection('security'));

    function closeDrawer() { state.drawerStudentId = null; drawerBackdrop?.classList.add('hidden'); }
    document.getElementById('closeStudentDrawerBtn')?.addEventListener('click', closeDrawer);
    drawerBackdrop?.addEventListener('click', (e) => { if (e.target === drawerBackdrop) closeDrawer(); });

    gateForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      gateError.classList.add('hidden');
      gateSubmit.disabled = true;
      gateSubmit.innerHTML = '<span class="mm-spinner"></span><span>Verifying...</span>';
      try {
        const data = await window.MM2Api.adminLogin(gateUser.value.trim(), gatePass.value);
        window.MM2Api.setAdminToken(data.token);
        state.adminUser = data.admin?.username || 'admin';
        state.defaultPasswordWarning = Boolean(data.admin?.defaultPasswordWarning);
        state.flags = data.flags || {};
        gate.classList.add('hidden'); shell.classList.remove('hidden');
        updateChrome();
        await switchSection('overview');
      } catch (err) {
        gateError.textContent = err.message || 'Authentication failed.';
        gateError.classList.remove('hidden');
      } finally {
        gateSubmit.disabled = false;
        gateSubmit.textContent = 'Unlock Command Center';
      }
    });

    function updateChrome() {
      if (adminUserBadge) adminUserBadge.textContent = state.adminUser;
      defaultPwdBanner?.classList.toggle('hidden', !state.defaultPasswordWarning);
      if (helpCountPill) { const cnt = state.helpReports.length; helpCountPill.textContent = String(cnt); helpCountPill.classList.toggle('hidden', cnt === 0); }
      if (studentCountPill && state.overview) studentCountPill.textContent = String(state.overview.totalStudents ?? state.students.length);
    }

    async function switchSection(section) {
      state.section = section;
      document.querySelectorAll('[data-admin-section]').forEach((btn) => btn.classList.toggle('is-active', btn.getAttribute('data-admin-section') === section));
      const titles = { overview: 'Overview & Live Help Desk', students: 'Student Directory & Accounts', controls: 'Controls, Flags & Gameplay', security: 'Security, Sessions & Audit Log', database: 'Database, Exports & Danger Zone' };
      if (topTitle) topTitle.textContent = titles[section] || 'Admin Command Center';
      bodyEl.innerHTML = '<div class="py-12 text-center font-bold text-slate-400">Loading...</div>';
      try {
        if (section === 'overview') await renderOverview();
        else if (section === 'students') await renderStudentsSection();
        else if (section === 'controls') await renderControlsSection();
        else if (section === 'security') await renderSecuritySection();
        else if (section === 'database') await renderDatabaseSection();
        if (window.lucide) lucide.createIcons();
      } catch (err) {
        if (err.status === 401) { window.MM2Api.setAdminToken(null); shell.classList.add('hidden'); gate.classList.remove('hidden'); window.MM2Toast?.('Admin session expired.', 'warn'); }
        else bodyEl.innerHTML = `<div class="mm-panel text-rose-500 font-bold">${esc(err.message)}</div>`;
      }
    }

    async function renderOverview() {
      const [ovData, helpData] = await Promise.all([window.MM2Api.getAdminOverview(), window.MM2Api.getHelpReports('open')]);
      state.overview = ovData.stats; state.flags = ovData.flags || state.flags;
      state.adminUser = ovData.admin?.username || state.adminUser;
      state.defaultPasswordWarning = Boolean(ovData.admin?.defaultPasswordWarning);
      state.helpReports = helpData.reports || [];
      updateChrome();
      const s = state.overview;
      const maxStageCount = Math.max(1, ...(s.stageDistribution || []).map((d) => d.count));

      const helpHtml = state.helpReports.length ? `<div class="mm-panel mb-5 border-amber-400/50 bg-amber-50/60 dark:bg-amber-950/20"><div class="mm-panel-header mb-3"><div><div class="mm-panel-title flex items-center gap-2 text-amber-800 dark:text-amber-300"><i data-lucide="bell-ring" class="w-5 h-5"></i>Student Login Help Requests (${state.helpReports.length})</div><div class="mm-panel-sub">Students who tapped "Notify Teacher" on the login screen</div></div><button id="resolveAllHelpBtn" class="mm-btn mm-btn-sm mm-press">Mark All Resolved</button></div><div class="space-y-2">${state.helpReports.map((r) => `<div class="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800/60"><div class="min-w-0"><div class="font-extrabold text-sm flex items-center gap-2 flex-wrap"><span class="mm-badge mm-badge-amber mm-tabular">#${esc(r.adm_no)}</span><span>${r.student_name ? esc(r.student_name) : '<span class="text-rose-500">ID not found</span>'}</span><span class="text-xs font-semibold text-slate-400">${fmtDate(r.created_at)}</span></div><div class="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-1">${esc(r.note)}</div></div><div class="flex items-center gap-2"><button class="mm-btn mm-btn-sm mm-btn-primary mm-press" data-help-lookup="${esc(r.adm_no)}">Check Student</button><button class="mm-btn mm-btn-sm mm-press" data-help-resolve="${r.id}">Resolve</button></div></div>`).join('')}</div></div>` : '';

      bodyEl.innerHTML = `${helpHtml}
        <div class="mm-kpi-grid mb-5">
          <div class="mm-kpi-card"><div class="mm-kpi-label">Total Students</div><div class="mm-kpi-value mm-tabular">${s.totalStudents}</div><div class="mm-kpi-sub">${s.activeStudents} active · ${s.disabledStudents} disabled</div></div>
          <div class="mm-kpi-card"><div class="mm-kpi-label">Total Stars Earned</div><div class="mm-kpi-value mm-tabular text-amber-500">★ ${s.totalStars}</div><div class="mm-kpi-sub">Across all operations</div></div>
          <div class="mm-kpi-card"><div class="mm-kpi-label">Rounds Completed</div><div class="mm-kpi-value mm-tabular">${s.totalSessions}</div><div class="mm-kpi-sub">Practice &amp; qualifiers</div></div>
          <div class="mm-kpi-card"><div class="mm-kpi-label">Open Help Alerts</div><div class="mm-kpi-value mm-tabular ${state.helpReports.length ? 'text-amber-500' : 'text-emerald-500'}">${state.helpReports.length}</div><div class="mm-kpi-sub">${state.flags.maintenance_mode ? 'Maintenance Mode ON' : 'Portal Online'}</div></div>
        </div>
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div class="mm-panel">
            <div class="mm-panel-header"><div><div class="mm-panel-title">Stage Distribution</div><div class="mm-panel-sub">Highest unlocked tier across enrolled students</div></div><button class="mm-btn mm-btn-sm mm-btn-primary mm-press" id="ovAddStudentBtn">+ Add Student</button></div>
            ${s.totalStudents === 0 ? '<div class="mm-empty-state py-8"><p class="font-bold text-sm">No students added yet.</p><p class="text-xs mt-1">Zero mock data is loaded. Add real students or import a CSV in the Students tab.</p></div>' : (s.stageDistribution || []).map((row) => `<div class="mm-dist-row"><span class="truncate">${esc(row.stage)}</span><div class="mm-dist-track"><div class="mm-dist-fill" style="width:${Math.round((row.count / maxStageCount) * 100)}%"></div></div><span class="text-right mm-tabular">${row.count}</span></div>`).join('')}
          </div>
          <div class="mm-panel">
            <div class="mm-panel-header"><div><div class="mm-panel-title">Recent Practice &amp; Qualifier Rounds</div><div class="mm-panel-sub">Latest completed student sessions</div></div><button class="mm-btn mm-btn-sm mm-press" id="ovViewFlagsBtn">Controls &amp; Flags</button></div>
            ${(s.recentSessions || []).length === 0 ? '<div class="mm-empty-state py-8"><p class="font-bold text-sm">No sessions recorded yet.</p></div>' : `<div class="space-y-2 max-h-72 overflow-y-auto">${s.recentSessions.map((r) => `<div class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs"><div class="min-w-0"><div class="font-extrabold truncate">${esc(r.name)} <span class="text-slate-400 mm-tabular">#${esc(r.adm_no)}</span></div><div class="text-slate-500 dark:text-slate-400 font-semibold">${esc(r.operation.toUpperCase())} · ${esc(r.stage)}</div></div><div class="text-right shrink-0 mm-tabular"><span class="mm-badge ${r.passed ? 'mm-badge-green' : 'mm-badge-indigo'}">${r.accuracy}%</span><div class="text-[11px] text-slate-400 mt-0.5">${fmtDate(r.played_at)}</div></div></div>`).join('')}</div>`}
          </div>
        </div>`;

      document.getElementById('ovAddStudentBtn')?.addEventListener('click', () => switchSection('students'));
      document.getElementById('ovViewFlagsBtn')?.addEventListener('click', () => switchSection('controls'));
      document.getElementById('resolveAllHelpBtn')?.addEventListener('click', async () => { await window.MM2Api.resolveHelpReport('all'); window.MM2Toast?.('All help requests resolved'); renderOverview(); });
      bodyEl.querySelectorAll('[data-help-resolve]').forEach((btn) => btn.addEventListener('click', async () => { await window.MM2Api.resolveHelpReport(btn.getAttribute('data-help-resolve')); window.MM2Toast?.('Help request resolved'); renderOverview(); }));
      bodyEl.querySelectorAll('[data-help-lookup]').forEach((btn) => btn.addEventListener('click', async () => { const adm = btn.getAttribute('data-help-lookup'); await switchSection('students'); const si = document.getElementById('stuSearchInput'); if (si) { si.value = adm; si.dispatchEvent(new Event('input')); } }));
    }

    async function renderStudentsSection() {
      const data = await window.MM2Api.getStudents();
      state.students = data.students || [];
      state.selectedIds.clear();
      if (studentCountPill) studentCountPill.textContent = String(state.students.length);
      bodyEl.innerHTML = `
        <div class="grid grid-cols-1 xl:grid-cols-2 gap-4 mb-5">
          <div class="mm-panel"><div class="mm-panel-title mb-3">Add Student Account</div><form id="addStudentForm" class="grid grid-cols-1 sm:grid-cols-3 gap-2.5"><input id="newAdmNo" class="mm-admin-input mm-tabular" placeholder="Admission No." required /><input id="newStuName" class="mm-admin-input" placeholder="Student Full Name" required /><div class="flex gap-2"><input id="newStuPin" class="mm-admin-input mm-tabular" placeholder="PIN (4-6 digits)" required /><button type="submit" class="mm-btn mm-btn-primary mm-press shrink-0">Add</button></div></form></div>
          <div class="mm-panel"><div class="flex items-center justify-between mb-2"><div class="mm-panel-title">Bulk CSV Import</div><span class="text-xs font-bold text-slate-400">Format: adm_no,name,pin</span></div><div class="flex gap-2"><textarea id="bulkCsvInput" rows="2" class="mm-admin-textarea font-mono text-xs" placeholder="202601,Aarav Sharma,4821&#10;202602,Simran Kaur,3910"></textarea><button id="bulkCsvImportBtn" class="mm-btn mm-btn-primary mm-press shrink-0 self-end">Import</button></div></div>
        </div>
        <div class="mm-panel">
          <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div class="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
              <input id="stuSearchInput" class="mm-admin-input max-w-xs" placeholder="Search by name or Admission No..." />
              <select id="stuStatusFilter" class="mm-admin-select w-auto"><option value="all">All Status</option><option value="active">Active</option><option value="disabled">Disabled</option></select>
              <select id="stuSortSelect" class="mm-admin-select w-auto"><option value="recent">Newest First</option><option value="stars">Most Stars</option><option value="rank">Highest Stage</option><option value="name">Name (A-Z)</option><option value="adm_no">Admission No.</option></select>
            </div>
            <button id="togglePinsBtn" class="mm-btn mm-btn-sm mm-press"><i data-lucide="${state.showPins ? 'eye-off' : 'eye'}" class="w-4 h-4"></i><span>${state.showPins ? 'Hide PINs' : 'Show PINs'}</span></button>
          </div>
          <div id="stuBulkBar" class="mm-bulk-bar hidden"><span id="stuBulkCount" class="font-extrabold text-sm text-indigo-700 dark:text-indigo-300">0 selected</span><div class="flex flex-wrap gap-2"><button class="mm-btn mm-btn-sm mm-press" data-bulk="enable">Enable</button><button class="mm-btn mm-btn-sm mm-press" data-bulk="disable">Disable</button><button class="mm-btn mm-btn-sm mm-press" data-bulk="reset_progress">Reset Progress</button><button class="mm-btn mm-btn-sm mm-btn-danger mm-press" data-bulk="delete">Delete</button></div></div>
          <div class="mm-table-wrap"><table class="mm-table"><thead><tr><th class="w-10"><input type="checkbox" id="stuSelectAll" /></th><th>Adm. No.</th><th>Student</th><th>PIN</th><th>Stage</th><th>Stars</th><th>Status</th><th class="text-right">Actions</th></tr></thead><tbody id="adminStudentsTbody"></tbody></table></div>
        </div>`;

      const tbody = document.getElementById('adminStudentsTbody');
      const searchEl = document.getElementById('stuSearchInput');
      const statusEl = document.getElementById('stuStatusFilter');
      const sortEl = document.getElementById('stuSortSelect');
      const selectAllEl = document.getElementById('stuSelectAll');
      const bulkBar = document.getElementById('stuBulkBar');
      const bulkCount = document.getElementById('stuBulkCount');

      function updateBulkBar() { const n = state.selectedIds.size; bulkBar.classList.toggle('hidden', n === 0); bulkCount.textContent = `${n} ${n === 1 ? 'student' : 'students'} selected`; }
      function renderRows() {
        const q = searchEl.value.trim().toLowerCase(), st = statusEl.value, sort = sortEl.value;
        let list = [...state.students];
        if (q) list = list.filter((x) => x.name.toLowerCase().includes(q) || x.adm_no.toLowerCase().includes(q) || x.highest_stage.toLowerCase().includes(q));
        if (st === 'active') list = list.filter((x) => x.active); else if (st === 'disabled') list = list.filter((x) => !x.active);
        if (sort === 'stars') list.sort((a, b) => b.total_stars - a.total_stars);
        else if (sort === 'rank') list.sort((a, b) => b.highest_stage_idx - a.highest_stage_idx || b.total_stars - a.total_stars);
        else if (sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
        else if (sort === 'adm_no') list.sort((a, b) => a.adm_no.localeCompare(b.adm_no));
        if (list.length === 0) {
          tbody.innerHTML = `<tr><td colspan="8" class="py-12 text-center text-slate-400 font-bold">${state.students.length === 0 ? 'No students enrolled yet. Add your first student above or import a CSV.' : 'No students match your current filter.'}</td></tr>`;
          return;
        }
        tbody.innerHTML = list.map((s) => `<tr><td><input type="checkbox" class="stu-row-check" data-id="${s.id}" ${state.selectedIds.has(s.id) ? 'checked' : ''} /></td><td class="font-extrabold mm-tabular">#${esc(s.adm_no)}</td><td><div class="font-extrabold">${esc(s.name)}</div><div class="text-xs text-slate-400 font-semibold">${s.total_sessions} rounds · Last login: ${fmtDate(s.last_login_at)}</div></td><td class="font-mono font-bold mm-tabular">${state.showPins ? esc(s.pin) : '••••'}</td><td><span class="mm-badge mm-badge-indigo">${esc(s.highest_stage)}</span></td><td class="font-extrabold text-amber-600 dark:text-amber-400 mm-tabular">★ ${s.total_stars}</td><td><span class="mm-badge ${s.active ? 'mm-badge-green' : 'mm-badge-rose'}">${s.active ? 'Active' : 'Disabled'}</span></td><td class="text-right"><button class="mm-btn mm-btn-sm mm-press" data-open-drawer="${s.id}">Manage</button></td></tr>`).join('');
      }
      renderRows();
      searchEl.addEventListener('input', renderRows); statusEl.addEventListener('change', renderRows); sortEl.addEventListener('change', renderRows);
      document.getElementById('togglePinsBtn')?.addEventListener('click', () => { state.showPins = !state.showPins; const b = document.getElementById('togglePinsBtn'); b.innerHTML = `<i data-lucide="${state.showPins ? 'eye-off' : 'eye'}" class="w-4 h-4"></i><span>${state.showPins ? 'Hide PINs' : 'Show PINs'}</span>`; if (window.lucide) lucide.createIcons(); renderRows(); });
      selectAllEl?.addEventListener('change', () => { state.selectedIds.clear(); if (selectAllEl.checked) state.students.forEach((s) => state.selectedIds.add(s.id)); renderRows(); updateBulkBar(); });
      tbody.addEventListener('change', (e) => { const cb = e.target.closest('.stu-row-check'); if (!cb) return; const id = Number(cb.getAttribute('data-id')); if (cb.checked) state.selectedIds.add(id); else state.selectedIds.delete(id); updateBulkBar(); });
      tbody.addEventListener('click', (e) => { const btn = e.target.closest('[data-open-drawer]'); if (btn) openStudentDrawer(Number(btn.getAttribute('data-open-drawer'))); });
      bodyEl.querySelectorAll('[data-bulk]').forEach((btn) => btn.addEventListener('click', async () => {
        const action = btn.getAttribute('data-bulk'), ids = Array.from(state.selectedIds);
        if (!ids.length) return;
        if ((action === 'delete' || action === 'reset_progress') && !confirm(`Apply "${action.replace('_', ' ')}" to ${ids.length} students?`)) return;
        try { await window.MM2Api.bulkActionStudents(ids, action); window.MM2Toast?.(`Updated ${ids.length} students`); await renderStudentsSection(); } catch (err) { window.MM2Toast?.(err.message, 'error'); }
      }));
      document.getElementById('addStudentForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const adm_no = document.getElementById('newAdmNo').value.trim(), name = document.getElementById('newStuName').value.trim(), pin = document.getElementById('newStuPin').value.trim();
        try { await window.MM2Api.createStudent({ adm_no, name, pin }); window.MM2Toast?.(`Created ${name} (#${adm_no})`); await renderStudentsSection(); } catch (err) { window.MM2Toast?.(err.message, 'error'); }
      });
      document.getElementById('bulkCsvImportBtn')?.addEventListener('click', async () => {
        const raw = document.getElementById('bulkCsvInput').value.trim();
        if (!raw) return window.MM2Toast?.('Paste CSV lines first (adm_no,name,pin)', 'warn');
        const students = [];
        for (const line of raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
          const [adm_no, name, pin] = line.split(',').map((s) => (s || '').trim());
          if (adm_no.toLowerCase() === 'adm_no') continue;
          students.push({ adm_no, name, pin });
        }
        try { const res = await window.MM2Api.bulkImportStudents(students); window.MM2Toast?.(`Imported ${res.created} students`); await renderStudentsSection(); } catch (err) { window.MM2Toast?.(err.message, 'error'); }
      });
    }

    async function openStudentDrawer(studentId) {
      state.drawerStudentId = studentId; drawerBackdrop.classList.remove('hidden');
      drawerTitle.textContent = 'Loading student...'; drawerBody.innerHTML = '<div class="py-10 text-center font-bold text-slate-400">Loading details...</div>';
      try {
        const { student } = await window.MM2Api.getStudentActivity(studentId);
        drawerTitle.textContent = `${student.name} (#${student.adm_no})`;
        drawerBody.innerHTML = `<form id="drawerEditForm" class="space-y-4"><div><label class="block text-xs font-extrabold uppercase text-slate-500 mb-1">Student Name</label><input id="drName" class="mm-admin-input" value="${esc(student.name)}" required /></div><div class="grid grid-cols-2 gap-3"><div><label class="block text-xs font-extrabold uppercase text-slate-500 mb-1">Admission No.</label><input id="drAdmNo" class="mm-admin-input mm-tabular" value="${esc(student.adm_no)}" required /></div><div><label class="block text-xs font-extrabold uppercase text-slate-500 mb-1">Login PIN</label><input id="drPin" class="mm-admin-input font-mono mm-tabular" value="${esc(student.pin)}" required /></div></div><div class="mm-switch-row"><div><div class="font-extrabold text-sm">Account Active</div><div class="text-xs text-slate-400">Disabled students cannot sign in</div></div><label class="mm-switch"><input type="checkbox" id="drActive" ${student.active ? 'checked' : ''} /><span class="mm-switch-slider"></span></label></div><div class="flex gap-2 pt-2"><button type="submit" class="mm-btn mm-btn-primary mm-press flex-1">Save Changes</button><button type="button" id="drResetBtn" class="mm-btn mm-press">Reset Progress</button></div></form><div class="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800"><div class="font-extrabold text-sm mb-2">Recent Rounds (${(student.history || []).length})</div>${(student.history || []).length === 0 ? '<p class="text-xs text-slate-400 font-semibold">No rounds completed yet.</p>' : `<div class="space-y-2">${student.history.slice(0, 8).map((h) => `<div class="flex items-center justify-between text-xs p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60"><div><div class="font-extrabold">${esc(String(h.opId || '').toUpperCase())} · ${esc(h.stage)}</div><div class="text-slate-400">${fmtDate(h.date)}</div></div><span class="mm-badge mm-badge-indigo mm-tabular">${h.accuracy}%</span></div>`).join('')}</div>`}</div><div class="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800"><button type="button" id="drDeleteBtn" class="mm-btn mm-btn-danger mm-press w-full">Delete Student Account</button></div>`;
        document.getElementById('drawerEditForm')?.addEventListener('submit', async (e) => { e.preventDefault(); try { await window.MM2Api.updateStudent({ id: studentId, name: document.getElementById('drName').value.trim(), adm_no: document.getElementById('drAdmNo').value.trim(), pin: document.getElementById('drPin').value.trim(), active: document.getElementById('drActive').checked }); window.MM2Toast?.('Student updated'); closeDrawer(); renderStudentsSection(); } catch (err) { window.MM2Toast?.(err.message, 'error'); } });
        document.getElementById('drResetBtn')?.addEventListener('click', async () => { if (!confirm(`Reset progress for ${student.name}?`)) return; await window.MM2Api.updateStudent({ id: studentId, reset_progress: true }); window.MM2Toast?.('Progress reset'); closeDrawer(); renderStudentsSection(); });
        document.getElementById('drDeleteBtn')?.addEventListener('click', async () => { if (!confirm(`Delete ${student.name} (#${student.adm_no})?`)) return; await window.MM2Api.deleteStudent(studentId); window.MM2Toast?.('Student deleted'); closeDrawer(); renderStudentsSection(); });
      } catch (err) { drawerBody.innerHTML = `<div class="text-rose-500 font-bold">${esc(err.message)}</div>`; }
    }

    async function renderControlsSection() {
      const { flags } = await window.MM2Api.getFlags();
      state.flags = flags;
      const ops = Array.isArray(flags.enabled_ops) ? flags.enabled_ops : ['add', 'sub', 'mul', 'div'];
      bodyEl.innerHTML = `<form id="adminFlagsForm" class="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div class="mm-panel"><div class="mm-panel-title mb-1">Portal Access &amp; Leaderboard</div><div class="mm-panel-sub mb-3">Control student visibility, privacy, and maintenance mode</div>
          <div class="mm-switch-row"><div><div class="font-extrabold text-sm">Maintenance Mode</div><div class="text-xs text-slate-400">Temporarily pause student sign-ins</div></div><label class="mm-switch"><input type="checkbox" name="maintenance_mode" ${flags.maintenance_mode ? 'checked' : ''} /><span class="mm-switch-slider"></span></label></div>
          <div class="py-2"><label class="block text-xs font-extrabold uppercase text-slate-500 mb-1">Maintenance Message</label><input name="maintenance_message" class="mm-admin-input" value="${esc(flags.maintenance_message || '')}" /></div>
          <div class="mm-switch-row"><div><div class="font-extrabold text-sm">Leaderboard Enabled</div><div class="text-xs text-slate-400">Show Champions button to students</div></div><label class="mm-switch"><input type="checkbox" name="leaderboard_enabled" ${flags.leaderboard_enabled ? 'checked' : ''} /><span class="mm-switch-slider"></span></label></div>
          <div class="mm-switch-row"><div><div class="font-extrabold text-sm">Allow Student Sort Toggle</div><div class="text-xs text-slate-400">Switch between Stars and Rank</div></div><label class="mm-switch"><input type="checkbox" name="leaderboard_allow_user_toggle" ${flags.leaderboard_allow_user_toggle ? 'checked' : ''} /><span class="mm-switch-slider"></span></label></div>
          <div class="mm-switch-row"><div><div class="font-extrabold text-sm">Show Admission No. on Leaderboard</div><div class="text-xs text-slate-400">Keep off for student privacy</div></div><label class="mm-switch"><input type="checkbox" name="leaderboard_show_adm_no" ${flags.leaderboard_show_adm_no ? 'checked' : ''} /><span class="mm-switch-slider"></span></label></div>
          <div class="grid grid-cols-2 gap-3 pt-3"><div><label class="block text-xs font-extrabold uppercase text-slate-500 mb-1">Default Sort</label><select name="leaderboard_default_sort" class="mm-admin-select"><option value="stars" ${flags.leaderboard_default_sort === 'stars' ? 'selected' : ''}>By Stars</option><option value="rank" ${flags.leaderboard_default_sort === 'rank' ? 'selected' : ''}>By Stage Rank</option></select></div><div><label class="block text-xs font-extrabold uppercase text-slate-500 mb-1">Top Entries Limit</label><input type="number" min="5" max="200" name="leaderboard_limit" class="mm-admin-input mm-tabular" value="${Number(flags.leaderboard_limit) || 50}" /></div></div>
          <div class="mm-switch-row mt-2"><div><div class="font-extrabold text-sm">Allow Student Dark Mode</div><div class="text-xs text-slate-400">Show theme switch in student topbar</div></div><label class="mm-switch"><input type="checkbox" name="allow_student_dark_mode" ${flags.allow_student_dark_mode !== false ? 'checked' : ''} /><span class="mm-switch-slider"></span></label></div>
        </div>
        <div class="mm-panel"><div class="mm-panel-title mb-1">Gameplay, Timers &amp; Difficulty</div><div class="mm-panel-sub mb-3">Tune thresholds, qualifier durations, and active operations</div>
          <div class="grid grid-cols-2 gap-3 mb-3">
            <div><label class="block text-xs font-extrabold uppercase text-slate-500 mb-1">Standard Timer (sec)</label><input type="number" min="30" max="600" name="standard_qualifier_sec" class="mm-admin-input mm-tabular" value="${Number(flags.standard_qualifier_sec) || 120}" /></div>
            <div><label class="block text-xs font-extrabold uppercase text-slate-500 mb-1">Prep Advanced Timer (sec)</label><input type="number" min="60" max="600" name="prep_adv_qualifier_sec" class="mm-admin-input mm-tabular" value="${Number(flags.prep_adv_qualifier_sec) || 210}" /></div>
            <div><label class="block text-xs font-extrabold uppercase text-slate-500 mb-1">Practice Unlock (%)</label><input type="number" min="40" max="100" name="practice_unlock_pct" class="mm-admin-input mm-tabular" value="${Number(flags.practice_unlock_pct) || 70}" /></div>
            <div><label class="block text-xs font-extrabold uppercase text-slate-500 mb-1">Qualifier Pass (%)</label><input type="number" min="50" max="100" name="qualifier_pass_pct" class="mm-admin-input mm-tabular" value="${Number(flags.qualifier_pass_pct) || 80}" /></div>
          </div>
          <div class="mm-switch-row"><div><div class="font-extrabold text-sm">Earned-Level Protection</div><div class="text-xs text-slate-400">Prevent losing unlocked tiers after promotion</div></div><label class="mm-switch"><input type="checkbox" name="earned_level_protection" ${flags.earned_level_protection !== false ? 'checked' : ''} /><span class="mm-switch-slider"></span></label></div>
          <div class="mm-switch-row"><div><div class="font-extrabold text-sm">Preparatory Summit Vibe</div><div class="text-xs text-slate-400">Enable Summit atmosphere in Prep Advanced</div></div><label class="mm-switch"><input type="checkbox" name="summit_vibe_enabled" ${flags.summit_vibe_enabled !== false ? 'checked' : ''} /><span class="mm-switch-slider"></span></label></div>
          <div class="mm-switch-row"><div><div class="font-extrabold text-sm">Allow Self-Onboarding Tier</div><div class="text-xs text-slate-400">Let new students choose starting tier</div></div><label class="mm-switch"><input type="checkbox" name="allow_self_onboarding_level" ${flags.allow_self_onboarding_level !== false ? 'checked' : ''} /><span class="mm-switch-slider"></span></label></div>
          <div class="pt-3"><label class="block text-xs font-extrabold uppercase text-slate-500 mb-2">Enabled Operations</label><div class="grid grid-cols-2 sm:grid-cols-4 gap-2">${[['add', '+ Addition'], ['sub', '− Subtraction'], ['mul', '× Multiply'], ['div', '÷ Division']].map(([id, label]) => `<label class="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-extrabold cursor-pointer"><input type="checkbox" name="enabled_op" value="${id}" ${ops.includes(id) ? 'checked' : ''} /><span>${label}</span></label>`).join('')}</div></div>
          <div class="mt-5"><button type="submit" class="mm-btn mm-btn-primary mm-press w-full h-11">Save All Controls &amp; Flags</button></div>
        </div></form>`;
      document.getElementById('adminFlagsForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target), enabledOps = fd.getAll('enabled_op');
        if (!enabledOps.length) return window.MM2Toast?.('Keep at least one operation enabled.', 'warn');
        try {
          const res = await window.MM2Api.updateFlags({
            maintenance_mode: fd.has('maintenance_mode'), maintenance_message: String(fd.get('maintenance_message') || '').trim(),
            leaderboard_enabled: fd.has('leaderboard_enabled'), leaderboard_allow_user_toggle: fd.has('leaderboard_allow_user_toggle'),
            leaderboard_show_adm_no: fd.has('leaderboard_show_adm_no'), leaderboard_default_sort: String(fd.get('leaderboard_default_sort') || 'stars'),
            leaderboard_limit: Number(fd.get('leaderboard_limit')) || 50, allow_student_dark_mode: fd.has('allow_student_dark_mode'),
            standard_qualifier_sec: Number(fd.get('standard_qualifier_sec')) || 120, prep_adv_qualifier_sec: Number(fd.get('prep_adv_qualifier_sec')) || 210,
            practice_unlock_pct: Number(fd.get('practice_unlock_pct')) || 70, qualifier_pass_pct: Number(fd.get('qualifier_pass_pct')) || 80,
            earned_level_protection: fd.has('earned_level_protection'), summit_vibe_enabled: fd.has('summit_vibe_enabled'),
            allow_self_onboarding_level: fd.has('allow_self_onboarding_level'), enabled_ops: enabledOps,
          });
          state.flags = res.flags; window.MM2Game?.applyFlags(res.flags);
          window.MM2Toast?.('All controls saved & cache refreshed!');
        } catch (err) { window.MM2Toast?.(err.message, 'error'); }
      });
    }

    async function renderSecuritySection() {
      const [sessData, auditData] = await Promise.all([window.MM2Api.getAdminSessions(), window.MM2Api.getAuditLogs('all', 60)]);
      const sessions = sessData.sessions || [], logs = auditData.logs || [];
      bodyEl.innerHTML = `<div class="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
        <div class="mm-panel"><div class="mm-panel-title mb-1">Admin Credentials</div><div class="mm-panel-sub mb-4">Salted scrypt hashing · Changing password signs out other sessions</div>
          <form id="adminCredsForm" class="space-y-3">
            <div><label class="block text-xs font-extrabold uppercase text-slate-500 mb-1">Admin Username</label><input id="secUsername" class="mm-admin-input" value="${esc(state.adminUser)}" required /></div>
            <div><label class="block text-xs font-extrabold uppercase text-slate-500 mb-1">Current Password</label><input type="password" id="secCurPwd" class="mm-admin-input" placeholder="Enter current password" required /></div>
            <div><label class="block text-xs font-extrabold uppercase text-slate-500 mb-1">New Password</label><input type="password" id="secNewPwd" class="mm-admin-input" placeholder="At least 6+ characters recommended" /><div class="mm-strength-bar"><div id="secStrengthFill" class="mm-strength-fill" style="width:0%"></div></div><div id="secStrengthLabel" class="text-xs font-bold text-slate-400 mt-1"></div></div>
            <button type="submit" class="mm-btn mm-btn-primary mm-press w-full">Update Credentials</button>
          </form>
        </div>
        <div class="mm-panel"><div class="mm-panel-header"><div><div class="mm-panel-title">Active Admin Sessions (${sessions.length})</div><div class="mm-panel-sub">Revoke any unrecognized browser session</div></div><button id="revokeOtherSessionsBtn" class="mm-btn mm-btn-sm mm-btn-danger mm-press">Sign Out Others</button></div>
          <div class="space-y-2 max-h-72 overflow-y-auto">${sessions.map((s) => `<div class="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs"><div class="min-w-0"><div class="font-extrabold flex items-center gap-2"><span>${esc(s.username)}</span>${s.isCurrent ? '<span class="mm-badge mm-badge-green">Current</span>' : ''}</div><div class="text-slate-400 truncate mt-0.5">${esc(s.ip)} · Last seen ${fmtDate(s.last_seen_at)}</div></div>${s.isCurrent ? '' : `<button class="mm-btn mm-btn-sm mm-press" data-revoke-sess="${esc(s.session_id)}">Revoke</button>`}</div>`).join('')}</div>
        </div>
      </div>
      <div class="mm-panel"><div class="mm-panel-header"><div><div class="mm-panel-title">Security &amp; Activity Audit Log</div><div class="mm-panel-sub">Recent admin logins, student edits, flag changes, and help requests</div></div></div>
        <div class="mm-table-wrap"><table class="mm-table"><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Target</th><th>IP</th></tr></thead><tbody>${logs.length === 0 ? '<tr><td colspan="5" class="py-8 text-center text-slate-400 font-bold">No audit entries yet.</td></tr>' : logs.map((l) => `<tr><td class="text-xs text-slate-400 whitespace-nowrap mm-tabular">${fmtDate(l.created_at)}</td><td class="font-extrabold text-xs">${esc(l.actor)}</td><td><span class="mm-badge mm-badge-indigo">${esc(l.action)}</span></td><td class="text-xs font-semibold">${esc(l.target)}</td><td class="text-xs font-mono text-slate-400">${esc(l.ip)}</td></tr>`).join('')}</tbody></table></div>
      </div>`;
      const newPwdEl = document.getElementById('secNewPwd'), fillEl = document.getElementById('secStrengthFill'), labelEl = document.getElementById('secStrengthLabel');
      newPwdEl?.addEventListener('input', () => { if (!newPwdEl.value) { fillEl.style.width = '0%'; labelEl.textContent = ''; return; } const m = scorePassword(newPwdEl.value); fillEl.style.width = m.pct + '%'; fillEl.style.backgroundColor = m.color; labelEl.textContent = `Strength: ${m.label}`; labelEl.style.color = m.color; });
      document.getElementById('adminCredsForm')?.addEventListener('submit', async (e) => { e.preventDefault(); try { const res = await window.MM2Api.updateAdminCredentials({ new_username: document.getElementById('secUsername').value.trim(), current_password: document.getElementById('secCurPwd').value, new_password: document.getElementById('secNewPwd').value.trim() }); state.adminUser = res.username || state.adminUser; state.defaultPasswordWarning = Boolean(res.defaultPasswordWarning); updateChrome(); window.MM2Toast?.('Admin credentials updated!'); renderSecuritySection(); } catch (err) { window.MM2Toast?.(err.message, 'error'); } });
      document.getElementById('revokeOtherSessionsBtn')?.addEventListener('click', async () => { await window.MM2Api.revokeAdminSession('all_others'); window.MM2Toast?.('Signed out all other sessions'); renderSecuritySection(); });
      bodyEl.querySelectorAll('[data-revoke-sess]').forEach((btn) => btn.addEventListener('click', async () => { await window.MM2Api.revokeAdminSession(btn.getAttribute('data-revoke-sess')); window.MM2Toast?.('Session revoked'); renderSecuritySection(); }));
    }

    async function renderDatabaseSection() {
      const ov = state.overview || (await window.MM2Api.getAdminOverview()).stats;
      state.overview = ov;
      bodyEl.innerHTML = `<div class="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
        <div class="mm-panel"><div class="mm-panel-title mb-1">Database Engine &amp; Cost Optimization</div><div class="mm-panel-sub mb-4">Minimal reads/writes for SQLite, Turso, or Firebase Spark Free Tier</div><div class="space-y-2.5 text-sm"><div class="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800"><span class="text-slate-500 font-bold">Active Engine</span><span class="mm-badge mm-badge-indigo">${esc(ov.dbMode || 'local-sqlite')}</span></div><div class="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800"><span class="text-slate-500 font-bold">Flags &amp; Leaderboard Cache</span><span class="font-extrabold text-emerald-600 dark:text-emerald-400">60s / 30s TTL Active</span></div><div class="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800"><span class="text-slate-500 font-bold">Student Progress Writes</span><span class="font-extrabold">Checkpoint + 8s Debounce</span></div><div class="flex justify-between py-2"><span class="text-slate-500 font-bold">Firebase Adapter</span><span class="font-extrabold">Ready (js/firebase-adapter.js)</span></div></div></div>
        <div class="mm-panel"><div class="mm-panel-title mb-1">Export &amp; Backups</div><div class="mm-panel-sub mb-4">Download school records anytime</div><div class="space-y-2.5"><button class="mm-btn mm-btn-primary mm-press w-full justify-between" data-export="json"><span>Full Database Backup (JSON)</span><i data-lucide="download" class="w-4 h-4"></i></button><button class="mm-btn mm-press w-full justify-between" data-export="csv"><span>Student Directory &amp; PINs (CSV)</span><i data-lucide="file-spreadsheet" class="w-4 h-4"></i></button><button class="mm-btn mm-press w-full justify-between" data-export="attempts_csv"><span>Session Attempts History (CSV)</span><i data-lucide="history" class="w-4 h-4"></i></button></div></div>
      </div>
      <div class="mm-panel border-rose-300 dark:border-rose-900/70"><div class="mm-panel-title text-rose-600 dark:text-rose-400 mb-1">Danger Zone</div><div class="mm-panel-sub mb-4">Irreversible bulk actions — require exact confirmation phrase</div><div class="grid grid-cols-1 md:grid-cols-2 gap-4"><div class="p-4 rounded-2xl bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/50"><div class="font-extrabold text-sm">Reset All Student Progress</div><p class="text-xs text-slate-500 mt-1 mb-3">Keeps accounts &amp; PINs, resets stars and stages.</p><div class="flex gap-2"><input id="dangerResetInput" class="mm-admin-input text-xs" placeholder='Type "RESET PROGRESS"' /><button id="dangerResetBtn" class="mm-btn mm-btn-danger mm-press shrink-0">Reset</button></div></div><div class="p-4 rounded-2xl bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/50"><div class="font-extrabold text-sm">Delete All Students</div><p class="text-xs text-slate-500 mt-1 mb-3">Wipes every student account and history.</p><div class="flex gap-2"><input id="dangerDeleteInput" class="mm-admin-input text-xs" placeholder='Type "DELETE ALL STUDENTS"' /><button id="dangerDeleteBtn" class="mm-btn mm-btn-danger mm-press shrink-0">Wipe</button></div></div></div></div>`;
      bodyEl.querySelectorAll('[data-export]').forEach((btn) => btn.addEventListener('click', async () => { try { await window.MM2Api.downloadBackup(btn.getAttribute('data-export')); window.MM2Toast?.('Download started'); } catch (err) { window.MM2Toast?.(err.message, 'error'); } }));
      document.getElementById('dangerResetBtn')?.addEventListener('click', async () => { try { await window.MM2Api.dangerResetAll('reset_progress', document.getElementById('dangerResetInput').value.trim()); window.MM2Toast?.('All progress reset'); renderDatabaseSection(); } catch (err) { window.MM2Toast?.(err.message, 'error'); } });
      document.getElementById('dangerDeleteBtn')?.addEventListener('click', async () => { try { await window.MM2Api.dangerResetAll('delete_all_students', document.getElementById('dangerDeleteInput').value.trim()); window.MM2Toast?.('All students deleted'); renderDatabaseSection(); } catch (err) { window.MM2Toast?.(err.message, 'error'); } });
    }

    window.MM2AdminUI = {
      async open() {
        if (window.MM2Api.getAdminToken()) {
          try {
            const ov = await window.MM2Api.getAdminOverview();
            state.overview = ov.stats; state.flags = ov.flags || {}; state.adminUser = ov.admin?.username || 'admin'; state.defaultPasswordWarning = Boolean(ov.admin?.defaultPasswordWarning);
            gate.classList.add('hidden'); shell.classList.remove('hidden'); updateChrome(); await switchSection('overview'); return;
          } catch { window.MM2Api.setAdminToken(null); }
        }
        shell.classList.add('hidden'); gate.classList.remove('hidden');
        if (window.lucide) lucide.createIcons();
        setTimeout(() => gateUser?.focus(), 60);
      },
    };
  }
  window.addEventListener('DOMContentLoaded', init);
})();
