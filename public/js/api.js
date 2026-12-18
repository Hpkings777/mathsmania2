(function () {
  const STUDENT_TOKEN_KEY = 'mm2_student_token_v2';
  const ADMIN_TOKEN_KEY = 'mm2_admin_token_v2';

  async function request(url, { method = 'GET', body = null, token = null } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(url, { method, headers, body: body !== null ? JSON.stringify(body) : undefined });
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await res.json() : await res.text();
    if (!res.ok) {
      const err = new Error((data && data.error) || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  const restAdapter = {
    mode: 'rest',
    getStudentToken() { try { return localStorage.getItem(STUDENT_TOKEN_KEY); } catch { return null; } },
    setStudentToken(t) { try { if (t) localStorage.setItem(STUDENT_TOKEN_KEY, t); else localStorage.removeItem(STUDENT_TOKEN_KEY); } catch {} },
    getAdminToken() { try { return sessionStorage.getItem(ADMIN_TOKEN_KEY) || localStorage.getItem(ADMIN_TOKEN_KEY); } catch { return null; } },
    setAdminToken(t) { try { if (t) { sessionStorage.setItem(ADMIN_TOKEN_KEY, t); localStorage.setItem(ADMIN_TOKEN_KEY, t); } else { sessionStorage.removeItem(ADMIN_TOKEN_KEY); localStorage.removeItem(ADMIN_TOKEN_KEY); } } catch {} },
    health() { return request('/api/health'); },
    studentLogin(adm_no, pin) { return request('/api/auth/login', { method: 'POST', body: { adm_no, pin } }); },
    reportLoginHelp(adm_no, note) { return request('/api/auth/login-help', { method: 'POST', body: { adm_no, note } }); },
    adminLogin(username, password) { return request('/api/auth/admin-login', { method: 'POST', body: { username, password } }); },
    adminLogout() {
      const token = this.getAdminToken();
      this.setAdminToken(null);
      if (!token) return Promise.resolve({ ok: true });
      return request('/api/auth/admin-logout', { method: 'POST', token }).catch(() => ({ ok: true }));
    },
    getStudentMe() { return request('/api/student/me', { token: this.getStudentToken() }); },
    saveStudentProgress(payload) { return request('/api/student/me', { method: 'PUT', body: payload, token: this.getStudentToken() }); },
    getLeaderboard(sort = 'stars') { return request(`/api/leaderboard?sort=${encodeURIComponent(sort)}`, { token: this.getAdminToken() || this.getStudentToken() }); },
    getAdminOverview() { return request('/api/admin/overview', { token: this.getAdminToken() }); },
    getFlags() { return request('/api/admin/flags', { token: this.getAdminToken() }); },
    updateFlags(flags) { return request('/api/admin/flags', { method: 'PUT', body: { flags }, token: this.getAdminToken() }); },
    getStudents(params = {}) { const qs = new URLSearchParams(params).toString(); return request(`/api/admin/students${qs ? '?' + qs : ''}`, { token: this.getAdminToken() }); },
    createStudent(payload) { return request('/api/admin/students', { method: 'POST', body: payload, token: this.getAdminToken() }); },
    bulkImportStudents(students) { return request('/api/admin/students', { method: 'POST', body: { students }, token: this.getAdminToken() }); },
    updateStudent(payload) { return request('/api/admin/students', { method: 'PUT', body: payload, token: this.getAdminToken() }); },
    deleteStudent(id) { return request(`/api/admin/students?id=${encodeURIComponent(id)}`, { method: 'DELETE', token: this.getAdminToken() }); },
    bulkActionStudents(ids, action) { return request('/api/admin/students/bulk-action', { method: 'POST', body: { ids, action }, token: this.getAdminToken() }); },
    getStudentActivity(id) { return request(`/api/admin/students/activity?id=${encodeURIComponent(id)}`, { token: this.getAdminToken() }); },
    getHelpReports(status = 'open') { return request(`/api/admin/help-reports?status=${encodeURIComponent(status)}`, { token: this.getAdminToken() }); },
    resolveHelpReport(id) { return request('/api/admin/help-reports', { method: 'PUT', body: { id }, token: this.getAdminToken() }); },
    updateAdminCredentials(payload) { return request('/api/admin/credentials', { method: 'PUT', body: payload, token: this.getAdminToken() }); },
    getAdminSessions() { return request('/api/admin/sessions', { token: this.getAdminToken() }); },
    revokeAdminSession(sessionId) { return request(`/api/admin/sessions?session_id=${encodeURIComponent(sessionId)}`, { method: 'DELETE', token: this.getAdminToken() }); },
    getAuditLogs(action = 'all', limit = 80) { return request(`/api/admin/audit?action=${encodeURIComponent(action)}&limit=${limit}`, { token: this.getAdminToken() }); },
    dangerResetAll(mode, confirm) { return request('/api/admin/danger/reset-all', { method: 'POST', body: { mode, confirm }, token: this.getAdminToken() }); },
    async downloadBackup(format = 'json') {
      const token = this.getAdminToken();
      const res = await fetch(`/api/admin/backup?format=${encodeURIComponent(format)}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const filename = format === 'attempts_csv' ? 'mathsmania2-attempts.csv' : format === 'csv' ? 'mathsmania2-students.csv' : 'mathsmania2-backup.json';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    },
  };

  window.MM2RestAdapter = restAdapter;
  Object.defineProperty(window, 'MM2Api', {
    get() { return (window.MM2_USE_FIREBASE && window.MM2FirebaseAdapter) ? window.MM2FirebaseAdapter : restAdapter; },
  });
})();
