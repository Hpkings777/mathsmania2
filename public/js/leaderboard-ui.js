(function () {
  let currentSort = 'stars';
  function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function init() {
    const modal = document.getElementById('leaderboardModal');
    const closeBtn = document.getElementById('closeLeaderboardBtn');
    const openBtn = document.getElementById('leaderboardBtn');
    const sortWrap = document.getElementById('lbSortWrap');
    const sortStarsBtn = document.getElementById('lbSortStarsBtn');
    const sortRankBtn = document.getElementById('lbSortRankBtn');
    const countLabel = document.getElementById('lbCountLabel');
    const body = document.getElementById('leaderboardBody');
    if (!modal || !body) return;

    function updateSortButtons(allowToggle) {
      sortWrap?.classList.toggle('hidden', !allowToggle);
      sortStarsBtn?.classList.toggle('is-active', currentSort === 'stars');
      sortRankBtn?.classList.toggle('is-active', currentSort === 'rank');
    }
    async function load(sort) {
      if (sort) currentSort = sort;
      body.innerHTML = '<div class="mm-empty-state"><p class="font-bold">Loading Champions...</p></div>';
      try {
        const data = await window.MM2Api.getLeaderboard(currentSort);
        currentSort = data.sort || currentSort;
        updateSortButtons(data.allow_toggle !== false);
        if (!data.enabled) {
          if (countLabel) countLabel.textContent = 'Paused';
          body.innerHTML = '<div class="mm-empty-state"><div class="mm-empty-icon"><i data-lucide="trophy" class="w-7 h-7"></i></div><h3 class="font-extrabold text-base text-slate-800 dark:text-white">Leaderboard is paused</h3><p class="text-sm mt-1">Your teacher has temporarily turned off the leaderboard. Keep earning stars!</p></div>';
          if (window.lucide) lucide.createIcons();
          return;
        }
        const entries = Array.isArray(data.entries) ? data.entries : [];
        if (countLabel) countLabel.textContent = entries.length === 1 ? '1 Explorer' : `${entries.length} Explorers`;
        if (entries.length === 0) {
          body.innerHTML = '<div class="mm-empty-state"><div class="mm-empty-icon"><i data-lucide="sparkles" class="w-7 h-7"></i></div><h3 class="font-extrabold text-base text-slate-800 dark:text-white">No champions yet</h3><p class="text-sm mt-1">Complete a practice or qualifier round to claim the #1 spot!</p></div>';
          if (window.lucide) lucide.createIcons();
          return;
        }
        let html = '';
        if (entries.length >= 2) {
          const top3 = [entries[1], entries[0], entries[2]].filter(Boolean);
          const medals = { 1: '🥇', 2: '🥈', 3: '🥉' };
          html += '<div class="mm-podium-grid">' + top3.map((e) => `<div class="mm-podium-slot rank-${e.position}"><div class="text-2xl leading-none mb-1.5">${medals[e.position] || '#' + e.position}</div><div class="font-extrabold text-sm truncate">${esc(e.name)}</div><div class="text-xs font-bold text-slate-500 dark:text-slate-400 truncate mt-0.5">${esc(e.highest_stage)}</div><div class="mt-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 text-xs font-extrabold mm-tabular">★ ${e.total_stars}</div></div>`).join('') + '</div>';
        }
        html += '<div>' + entries.map((e) => {
          const admTag = data.show_adm_no && e.adm_no ? `<span class="text-xs font-bold text-slate-400 ml-1.5 mm-tabular">#${esc(e.adm_no)}</span>` : '';
          const youTag = e.isCurrentUser ? '<span class="ml-1.5 px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-indigo-600 text-white">You</span>' : '';
          return `<div class="mm-lb-row ${e.isCurrentUser ? 'is-me' : ''}"><div class="flex items-center gap-3 min-w-0"><div class="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center font-extrabold text-xs mm-tabular shrink-0">#${e.position}</div><div class="min-w-0"><div class="font-extrabold text-sm truncate flex items-center flex-wrap"><span>${esc(e.name)}</span>${admTag}${youTag}</div><div class="text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">${esc(e.highest_stage)}</div></div></div><div class="text-right shrink-0 mm-tabular"><div class="font-extrabold text-sm text-amber-600 dark:text-amber-400">★ ${e.total_stars}</div><div class="text-[11px] font-bold text-slate-400">${e.total_sessions} ${e.total_sessions === 1 ? 'round' : 'rounds'}</div></div></div>`;
        }).join('') + '</div>';
        body.innerHTML = html;
        if (window.lucide) lucide.createIcons();
      } catch (err) {
        body.innerHTML = `<div class="mm-empty-state text-rose-500 font-bold">${esc(err.message || 'Failed to load leaderboard.')}</div>`;
      }
    }
    function open() { currentSort = (window.MM2Game ? window.MM2Game.getFlags().leaderboard_default_sort : 'stars') || 'stars'; modal.classList.remove('hidden'); load(currentSort); }
    function close() { modal.classList.add('hidden'); }
    openBtn?.addEventListener('click', open);
    closeBtn?.addEventListener('click', close);
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    sortStarsBtn?.addEventListener('click', () => load('stars'));
    sortRankBtn?.addEventListener('click', () => load('rank'));
    window.MM2LeaderboardUI = { open, close, reload: () => load(currentSort) };
  }
  window.addEventListener('DOMContentLoaded', init);
})();
