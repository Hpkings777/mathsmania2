(function () {
  const REMEMBER_ADM_KEY = 'mm2_remembered_adm_no';
  let cooldownTimer = null;

  function init() {
    const overlay = document.getElementById('studentLoginOverlay');
    const form = document.getElementById('studentLoginForm');
    const admInput = document.getElementById('loginAdmNo');
    const pinInput = document.getElementById('loginPin');
    const togglePinBtn = document.getElementById('toggleLoginPinBtn');
    const rememberBox = document.getElementById('rememberAdmCheckbox');
    const submitBtn = document.getElementById('studentLoginSubmitBtn');
    const errorBox = document.getElementById('studentLoginError');
    const errorText = document.getElementById('studentLoginErrorText');
    const helpBtn = document.getElementById('notifyTeacherBtn');
    const helpFeedback = document.getElementById('notifyTeacherFeedback');
    const maintBox = document.getElementById('loginMaintenanceBox');
    const maintText = document.getElementById('loginMaintenanceText');
    const themeBtn = document.getElementById('loginThemeToggleBtn');
    if (!overlay || !form) return;

    try {
      const savedAdm = localStorage.getItem(REMEMBER_ADM_KEY);
      if (savedAdm) { admInput.value = savedAdm; if (rememberBox) rememberBox.checked = true; }
    } catch {}

    function showError(msg, shake = true) {
      errorText.textContent = msg;
      errorBox.classList.remove('hidden');
      if (shake) { errorBox.classList.remove('mm-shake'); void errorBox.offsetWidth; errorBox.classList.add('mm-shake'); }
    }
    function hideError() { errorBox.classList.add('hidden'); errorText.textContent = ''; }
    function startCooldown(seconds) {
      clearInterval(cooldownTimer);
      let left = Math.max(1, Math.ceil(Number(seconds) || 60));
      submitBtn.disabled = true;
      const tick = () => {
        if (left <= 0) {
          clearInterval(cooldownTimer);
          submitBtn.disabled = false;
          submitBtn.innerHTML = '<span>Start Exploring</span><i data-lucide="arrow-right" class="w-5 h-5"></i>';
          if (window.lucide) lucide.createIcons();
          return;
        }
        submitBtn.textContent = `Please wait ${left}s...`;
        left -= 1;
      };
      tick();
      cooldownTimer = setInterval(tick, 1000);
    }

    togglePinBtn?.addEventListener('click', () => {
      const show = pinInput.type === 'password';
      pinInput.type = show ? 'text' : 'password';
      togglePinBtn.setAttribute('aria-label', show ? 'Hide PIN' : 'Show PIN');
      togglePinBtn.innerHTML = show ? '<i data-lucide="eye-off" class="w-5 h-5"></i>' : '<i data-lucide="eye" class="w-5 h-5"></i>';
      if (window.lucide) lucide.createIcons();
    });

    themeBtn?.addEventListener('click', () => {
      if (window.MM2Game) window.MM2Game.toggleTheme();
      else document.documentElement.classList.toggle('dark');
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideError();
      helpFeedback?.classList.add('hidden');
      const admNo = admInput.value.trim();
      const pin = pinInput.value.trim();
      if (!admNo || !pin) return showError('Please enter both your Admission Number and PIN.');

      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span class="mm-spinner"></span><span>Signing in...</span>';
      try {
        const data = await window.MM2Api.studentLogin(admNo, pin);
        try {
          if (rememberBox && rememberBox.checked) localStorage.setItem(REMEMBER_ADM_KEY, admNo);
          else localStorage.removeItem(REMEMBER_ADM_KEY);
        } catch {}
        window.MM2Api.setStudentToken(data.token);
        overlay.classList.add('hidden');
        window.MM2Game?.hydrateStudent(data.token, data.student, data.flags);
      } catch (err) {
        showError(err.message || 'Could not sign in. Please check your Admission No. and PIN.');
        if (err.status === 429 && err.data?.retryAfterSec) startCooldown(err.data.retryAfterSec);
        else {
          submitBtn.disabled = false;
          submitBtn.innerHTML = '<span>Start Exploring</span><i data-lucide="arrow-right" class="w-5 h-5"></i>';
          if (window.lucide) lucide.createIcons();
        }
        helpBtn?.classList.add('ring-2', 'ring-amber-400/60');
      }
    });

    helpBtn?.addEventListener('click', async () => {
      hideError();
      const admNo = admInput.value.trim();
      if (!admNo) {
        showError('Type your Admission Number first, then tap "Notify Teacher" so they know it’s you.');
        admInput.focus();
        return;
      }
      helpBtn.disabled = true;
      const originalHtml = helpBtn.innerHTML;
      helpBtn.textContent = 'Sending to teacher...';
      try {
        const note = errorText.textContent ? `Unable to sign in (${errorText.textContent.slice(0, 120)})` : 'Unable to sign in from student login screen';
        const res = await window.MM2Api.reportLoginHelp(admNo, note);
        if (helpFeedback) {
          helpFeedback.textContent = res.message || `Sent! Your teacher can now see that Admission No. #${admNo} needs help signing in.`;
          helpFeedback.classList.remove('hidden');
        }
        helpBtn.classList.remove('ring-2', 'ring-amber-400/60');
      } catch (err) {
        showError(err.message || 'Could not send report right now.');
      } finally {
        helpBtn.disabled = false;
        helpBtn.innerHTML = originalHtml;
        if (window.lucide) lucide.createIcons();
      }
    });

    window.MM2LoginUI = {
      show(flags = null) {
        clearInterval(cooldownTimer);
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<span>Start Exploring</span><i data-lucide="arrow-right" class="w-5 h-5"></i>';
        hideError();
        helpFeedback?.classList.add('hidden');
        pinInput.value = '';
        if (flags && flags.maintenance_mode) {
          maintBox?.classList.remove('hidden');
          if (maintText) maintText.textContent = flags.maintenance_message || 'Maths Mania 2 is undergoing quick maintenance.';
          form.classList.add('hidden');
        } else {
          maintBox?.classList.add('hidden');
          form.classList.remove('hidden');
        }
        overlay.classList.remove('hidden');
        if (window.lucide) lucide.createIcons();
        setTimeout(() => { if (admInput.value) pinInput.focus(); else admInput.focus(); }, 60);
      },
      hide() { overlay.classList.add('hidden'); },
    };
  }
  window.addEventListener('DOMContentLoaded', init);
})();
