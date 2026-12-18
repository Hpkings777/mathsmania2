(function () {
  window.MM2Toast = function (message, type = 'success') {
    let stack = document.getElementById('mmToastStack');
    if (!stack) { stack = document.createElement('div'); stack.id = 'mmToastStack'; stack.className = 'mm-toast-stack'; document.body.appendChild(stack); }
    const toast = document.createElement('div');
    toast.className = `mm-toast is-${type}`;
    toast.textContent = message;
    stack.appendChild(toast);
    setTimeout(() => { toast.style.opacity = '0'; toast.style.transform = 'translateY(8px)'; toast.style.transition = 'opacity 180ms ease, transform 180ms ease'; setTimeout(() => toast.remove(), 200); }, 3400);
  };
  function isAdminUrl() {
    const params = new URLSearchParams(window.location.search);
    return params.get('admin') === '1' || params.has('admin') || window.location.hash === '#admin' || window.location.pathname === '/admin';
  }
  async function boot() {
    document.getElementById('signOutBtn')?.addEventListener('click', async () => {
      window.MM2Api.setStudentToken(null);
      window.MM2Game?.clearSession();
      let flags = null;
      try { flags = (await window.MM2Api.health()).flags; } catch {}
      window.MM2LoginUI?.show(flags);
    });
    if (isAdminUrl()) { window.MM2LoginUI?.hide(); window.MM2AdminUI?.open(); return; }
    let flags = null;
    try {
      flags = (await window.MM2Api.health()).flags;
      if (window.MM2Game && flags) {
        window.MM2Game.applyFlags(flags);
        if (flags.default_dark_mode && !localStorage.getItem('mm2_student_token_v2')) window.MM2Game.setTheme(true);
      }
    } catch {}
    const token = window.MM2Api.getStudentToken();
    if (token && !(flags && flags.maintenance_mode)) {
      try {
        const me = await window.MM2Api.getStudentMe();
        window.MM2LoginUI?.hide();
        window.MM2Game?.hydrateStudent(token, me.student, me.flags || flags);
        return;
      } catch { window.MM2Api.setStudentToken(null); }
    }
    window.MM2LoginUI?.show(flags);
  }
  window.addEventListener('hashchange', () => { if (isAdminUrl()) { window.MM2LoginUI?.hide(); window.MM2AdminUI?.open(); } });
  window.addEventListener('DOMContentLoaded', boot);
})();
