(function () {
      // ============================================================
      // 1. BUDDIES & CONTEXTUAL DIALOGUES
      // ============================================================
      const BUDDIES = {
        pip:   { id: "pip",   name: "Pip the Math Fox",    shortName: "Pip",   emoji: "🦊", tagline: "Clever & Speedy", sprite: "assets/sprite_pip.jpg" },
        mochi: { id: "mochi", name: "Mochi the Panda",     shortName: "Mochi", emoji: "🐼", tagline: "Calm & Cheerful", sprite: "assets/sprite_mochi.jpg" },
        bolt:  { id: "bolt",  name: "Bolt the Super Dino", shortName: "Bolt",  emoji: "🦖", tagline: "Brave & Turbo",   sprite: "assets/sprite_bolt.jpg" }
      };

      const DIALOGUES = {
        home_greeting: [
          "Hey {name}! Score 70%+ in Practice to unlock the 2-minute Qualifier Test!",
          "Welcome back, {name}! Which math world are we conquering today?",
          "Ready to earn shiny stars, {name}? Each world climbs on its own!",
          "Hi {name}! Practice at your own pace, then crush the Qualifier to level up!"
        ],
        buddy_tap: [
          "Hehe, high-five {name}! Let's crush some numbers!",
          "Boop! You're on your way to Preparatory Advanced, {name}!",
          "Star power activated! Let's play, {name}!"
        ],
        practice_start: [
          "Practice Test! No time limit—use Options or Keyboard and aim for 70%+!",
          "Relaxed Practice mode, {name}! Score 70%+ to unlock your Level Qualifier!",
          "Warm up your math brain! Get 14+ right to unlock the 2-minute Qualifier!"
        ],
        qualifier_start: [
          "QUALIFIER TIME, {name}! Type your answers—score 80%+ within {limit} to level up! 🏆",
          "Let's go, Champion! {limit} on the clock, keyboard mode—16+ right wins the crown! 🚀"
        ],
        correct_normal: [
          "Spot on, {name}! Smooth thinking!",
          "Boom! Clean answer—keep rolling!",
          "Yes! That brain of yours is sparkling!",
          "Nailed it! Straight to the next one!",
          "Woohoo! You made that look easy!"
        ],
        fast_lightning: [
          "WHOA! {time}s?! Lightning fingers, {name}!! ⚡",
          "Turbo brain mode! {time}s and 100% right! ⚡",
          "ZAP! Faster than a rocket, {name}! ⚡"
        ],
        streak_3: ["3 in a row! You're heating up, {name}! 🔥", "Hat-trick!! 3 straight right answers!"],
        streak_5: ["FIVE IN A ROW!! You're officially ON FIRE, {name}! 🔥🔥", "5x MEGA STREAK! Nobody can stop you!"],
        streak_8_plus: ["LEGENDARY {streak}x STREAK!! Is {name} a math wizard?! ✨🔥", "{streak} IN A ROW!! Unstoppable!! 🚀"],
        comeback: ["WHAT A COMEBACK, {name}! Right back on track! 💪", "Bounce-back champion!"],
        wrong_gentle: [
          "Ooh, so close! Keep going—you've got the next one!",
          "Nice try, {name}! Shake it off and smash the next sum!",
          "Almost had it! Stay sharp, {name}!"
        ],
        idle_nudge: ["Take a calm breath, {name}—break the numbers into smaller pieces!", "You've got this! Start from the ones place!"],
        halfway_q10: ["HALFWAY THERE! 10 down, 10 to go—keep shining, {name}!"],
        final_sprint: ["Final sprint, {name}! Finish strong! ✨"],
        practice_unlocked: ["WOOHOO!! {name}, you scored {acc}%—the 2-Minute Qualifier Test is NOW UNLOCKED! 🏆"],
        practice_keep_going: ["Good training, {name}! Hit 70%+ in Practice next time to unlock the Qualifier! 💪"],
        qualifier_promoted: ["CHAMPION!! {name}, you smashed {acc}% in {time}—WELCOME TO THE NEXT LEVEL!! 🏆🎉"],
        qualifier_failed: ["So close, {name}! Hop back into untimed Practice to sharpen up, then crush the Qualifier! 💛"]
      };

      const recentLines = {};
      function pickDialogue(cat, vars = {}) {
        const list = DIALOGUES[cat] || DIALOGUES.correct_normal;
        let idx = Math.floor(Math.random() * list.length);
        if (list.length > 1 && idx === recentLines[cat]) idx = (idx + 1) % list.length;
        recentLines[cat] = idx;
        let line = list[idx];
        const merged = { name: appData.profile.name, ...vars };
        Object.keys(merged).forEach(k => { line = line.replaceAll(`{${k}}`, String(merged[k])); });
        return line;
      }

      // ============================================================
      // 2. STAGE & LEVEL LADDER
      // ============================================================
      let QUALIFIER_LIMIT_SEC = 120;
      let QUALIFIER_LIMIT_PREP_ADV_SEC = 210;
      let PRACTICE_UNLOCK_PCT = 70;
      let QUALIFIER_PASS_PCT = 80;
      let EARNED_LEVEL_PROTECTION = true;
      let SUMMIT_VIBE_ENABLED = true;
      let ALLOW_SELF_ONBOARDING = true;
      let ENABLED_OPS = ["add", "sub", "mul", "div"];
      let appFlags = {
        leaderboard_enabled: true, leaderboard_default_sort: "stars", leaderboard_allow_user_toggle: true,
        allow_self_onboarding_level: true, allow_student_dark_mode: true,
        default_stage: "foundational", default_level: "beginner",
        standard_qualifier_sec: 120, prep_adv_qualifier_sec: 210,
        practice_unlock_pct: 70, qualifier_pass_pct: 80,
        earned_level_protection: true, summit_vibe_enabled: true,
        default_dark_mode: false, enabled_ops: ["add", "sub", "mul", "div"]
      };
      let currentStudentAuth = { token: null, id: null, admNo: null };
      let pendingNewSession = null;
      let syncDebounceTimer = null;

      function applyFlags(f) {
        if (!f) return;
        appFlags = { ...appFlags, ...f };
        QUALIFIER_LIMIT_SEC = Number(appFlags.standard_qualifier_sec) || 120;
        QUALIFIER_LIMIT_PREP_ADV_SEC = Number(appFlags.prep_adv_qualifier_sec) || 210;
        PRACTICE_UNLOCK_PCT = Number(appFlags.practice_unlock_pct) || 70;
        QUALIFIER_PASS_PCT = Number(appFlags.qualifier_pass_pct) || 80;
        EARNED_LEVEL_PROTECTION = appFlags.earned_level_protection !== false;
        SUMMIT_VIBE_ENABLED = appFlags.summit_vibe_enabled !== false;
        ALLOW_SELF_ONBOARDING = appFlags.allow_self_onboarding_level !== false;
        ENABLED_OPS = Array.isArray(appFlags.enabled_ops) && appFlags.enabled_ops.length > 0 ? appFlags.enabled_ops : ["add", "sub", "mul", "div"];
        const lbBtn = document.getElementById("leaderboardBtn");
        if (lbBtn) {
          if (appFlags.leaderboard_enabled && currentStudentAuth.token) { lbBtn.classList.remove("hidden"); lbBtn.classList.add("flex"); }
          else { lbBtn.classList.add("hidden"); lbBtn.classList.remove("flex"); }
        }
        const themeBtn = document.getElementById("themeToggleBtn");
        if (themeBtn) themeBtn.classList.toggle("hidden", appFlags.allow_student_dark_mode === false);
      }
      function getActiveOperations() { return OPERATIONS.filter(o => ENABLED_OPS.includes(o.id)); }
      function getQualifierLimitSec(stage, level) {
        if (stage === "preparatory" && (level === "intermediate" || level === "advanced")) return QUALIFIER_LIMIT_PREP_ADV_SEC;
        return QUALIFIER_LIMIT_SEC;
      }
      function isSummitVibeSession(stage, level, mode) {
        if (!SUMMIT_VIBE_ENABLED) return false;
        return stage === "preparatory" && (level === "advanced" || (level === "intermediate" && mode === "qualifier"));
      }

      const TIER_LADDER = [
        { stage: "foundational", level: "beginner",     label: "Foundational • Beginner" },
        { stage: "foundational", level: "intermediate", label: "Foundational • Intermediate" },
        { stage: "foundational", level: "advanced",     label: "Foundational • Advanced" },
        { stage: "preparatory",  level: "beginner",     label: "Preparatory • Beginner" },
        { stage: "preparatory",  level: "intermediate", label: "Preparatory • Intermediate" },
        { stage: "preparatory",  level: "advanced",     label: "Preparatory • Advanced" }
      ];

      function getTierIndex(stage, level) {
        const idx = TIER_LADDER.findIndex(t => t.stage === stage && t.level === level);
        return idx >= 0 ? idx : 0;
      }

      const STAGES = {
        foundational: { id: "foundational", name: "Foundational", emoji: "🌱" },
        preparatory:  { id: "preparatory",  name: "Preparatory",  emoji: "🚀" }
      };

      const LEVELS = [
        { id: "beginner", label: "Beginner", stars: "★", count: 1 },
        { id: "intermediate", label: "Intermediate", stars: "★★", count: 2 },
        { id: "advanced", label: "Advanced", stars: "★★★", count: 3 }
      ];

      const OPERATIONS = [
        {
          id: "add", symbol: "+", title: "Addition", tagline: "Put groups together & watch numbers grow!",
          img: "assets/add.jpg",
          imgAlt: "Smiling apples, oranges, and golden stars hopping into a sunny woven basket",
          mascotHover: "Addition time! Let's pile up apples and golden stars!",
          theme: {
            cardBg: "bg-gradient-to-b from-[#FFFDF7] to-[#FFF6E0]", border: "border-amber-300",
            shadow: "shadow-[0_8px_0_#FCD34D,0_16px_28px_-10px_rgba(245,158,11,0.28)]",
            badgeBg: "bg-gradient-to-br from-amber-400 to-orange-500", pillBg: "bg-amber-100 text-amber-900 border-amber-300",
            ctaBg: "bg-gradient-to-r from-amber-400 to-orange-500 border-b-4 border-orange-700 text-white",
            accentText: "text-orange-600", chipBg: "bg-amber-500 text-white"
          },
          tracks: {
            foundational: { beginner: { skill: "Count & Add within 10", sample: "4 + 3 = ?" }, intermediate: { skill: "Make 10 & Add to 20", sample: "8 + 7 = ?" }, advanced: { skill: "2-Digit Number Builders", sample: "34 + 28 = ?" } },
            preparatory:  { beginner: { skill: "3-Digit Carry & Combine", sample: "145 + 128 = ?" }, intermediate: { skill: "Big Number Bridges", sample: "468 + 357 = ?" }, advanced: { skill: "Mega Number Champions", sample: "1,425 + 2,389 = ?" } }
          }
        },
        {
          id: "sub", symbol: "−", title: "Subtraction", tagline: "Find what's left as balloons float away!",
          img: "assets/sub.jpg",
          imgAlt: "Colorful striped hot air balloons and soap bubbles floating over fluffy clouds",
          mascotHover: "Whoosh! Count how many balloons stay after some float away!",
          theme: {
            cardBg: "bg-gradient-to-b from-[#F8FDFF] to-[#E8F6FF]", border: "border-sky-300",
            shadow: "shadow-[0_8px_0_#7DD3FC,0_16px_28px_-10px_rgba(14,165,233,0.25)]",
            badgeBg: "bg-gradient-to-br from-sky-400 to-blue-600", pillBg: "bg-sky-100 text-sky-900 border-sky-300",
            ctaBg: "bg-gradient-to-r from-sky-400 to-blue-600 border-b-4 border-blue-800 text-white",
            accentText: "text-sky-600", chipBg: "bg-sky-500 text-white"
          },
          tracks: {
            foundational: { beginner: { skill: "Take Away within 10", sample: "8 − 3 = ?" }, intermediate: { skill: "Hop Back within 20", sample: "15 − 6 = ?" }, advanced: { skill: "2-Digit Balloon Pop", sample: "62 − 27 = ?" } },
            preparatory:  { beginner: { skill: "3-Digit Cloud Regroup", sample: "240 − 115 = ?" }, intermediate: { skill: "Zero-Borrow Adventures", sample: "805 − 368 = ?" }, advanced: { skill: "Sky-High Differences", sample: "4,200 − 1,645 = ?" } }
          }
        },
        {
          id: "mul", symbol: "×", title: "Multiplication", tagline: "Zoom ahead with equal groups & rocket tables!",
          img: "assets/mul.jpg",
          imgAlt: "Cute chunky toy rockets flying with glowing golden stars and crystal gems",
          mascotHover: "3, 2, 1—blast off! Multiplication is super-fast repeated addition!",
          theme: {
            cardBg: "bg-gradient-to-b from-[#FCF9FF] to-[#F1E8FF]", border: "border-violet-300",
            shadow: "shadow-[0_8px_0_#C4B5FD,0_16px_28px_-10px_rgba(139,92,246,0.26)]",
            badgeBg: "bg-gradient-to-br from-violet-500 to-purple-600", pillBg: "bg-violet-100 text-violet-900 border-violet-300",
            ctaBg: "bg-gradient-to-r from-violet-500 to-purple-600 border-b-4 border-purple-800 text-white",
            accentText: "text-violet-600", chipBg: "bg-violet-500 text-white"
          },
          tracks: {
            foundational: { beginner: { skill: "Equal Groups (2s & 5s)", sample: "2 × 4 = ?" }, intermediate: { skill: "Skip-Count Tables (2–5)", sample: "4 × 5 = ?" }, advanced: { skill: "Star Tables up to 10", sample: "6 × 7 = ?" } },
            preparatory:  { beginner: { skill: "Rocket Tables to 12", sample: "8 × 9 = ?" }, intermediate: { skill: "2-Digit Turbo Boost", sample: "24 × 6 = ?" }, advanced: { skill: "Galaxy Multipliers", sample: "16 × 14 = ?" } }
          }
        },
        {
          id: "div", symbol: "÷", title: "Division", tagline: "Share treats fairly into equal plates!",
          img: "assets/div.jpg",
          imgAlt: "Colorful fruit tart slices and cupcakes neatly shared onto four matching pastel plates",
          mascotHover: "Yum! Division makes sure every friend gets an equal share!",
          theme: {
            cardBg: "bg-gradient-to-b from-[#FFF9FB] to-[#FFEAF1]", border: "border-rose-300",
            shadow: "shadow-[0_8px_0_#FDA4AF,0_16px_28px_-10px_rgba(244,63,94,0.24)]",
            badgeBg: "bg-gradient-to-br from-rose-400 to-pink-600", pillBg: "bg-rose-100 text-rose-900 border-rose-300",
            ctaBg: "bg-gradient-to-r from-rose-400 to-pink-600 border-b-4 border-pink-800 text-white",
            accentText: "text-rose-600", chipBg: "bg-rose-500 text-white"
          },
          tracks: {
            foundational: { beginner: { skill: "Fair Sharing in Pairs", sample: "6 ÷ 2 = ?" }, intermediate: { skill: "Share into Equal Groups", sample: "15 ÷ 3 = ?" }, advanced: { skill: "Clean Slice Facts", sample: "36 ÷ 4 = ?" } },
            preparatory:  { beginner: { skill: "Master Sharing Facts", sample: "72 ÷ 8 = ?" }, intermediate: { skill: "Smart Splitting", sample: "84 ÷ 4 = ?" }, advanced: { skill: "Master Pie Splitter", sample: "144 ÷ 6 = ?" } }
          }
        }
      ];

      // ============================================================
      // 3. LOCAL CACHE (Per-Operation Stage, Level, Cleared Floor & Qualifier State)
      // ============================================================
      const STORAGE_KEY = "maths_mania_cache_v4";

      function makeDefaultOpState(stage = "foundational", level = "beginner") {
        return {
          stage,
          level,
          highestClearedTier: -1, // -1 means none cleared yet (onboarding choice can auto-demote on fail; once cleared, NEVER auto-demote!)
          qualifierUnlocked: false,
          microTier: 0.35,        // Smooth internal pacing, stays steady on earned levels
          bestScorePct: 0,
          setsCompleted: 0,
          bestStreak: 0,
          lastPlayed: null,
          lastDecision: null
        };
      }

      function makeDefaultAppData() {
        return {
          profile: {
            name: "Explorer",
            buddyId: "pip",
            soundOn: true, darkMode: false,
            stars: 0,
            xp: 0,
            dailyStreak: 0,
            lastActiveDay: null,
            inputMode: "choices",
            onboardingDone: false
          },
          ops: {
            add: makeDefaultOpState(),
            sub: makeDefaultOpState(),
            mul: makeDefaultOpState(),
            div: makeDefaultOpState()
          },
          history: []
        };
      }

      let appData = makeDefaultAppData();

      function loadCache() {
        try {
          const raw = localStorage.getItem(STORAGE_KEY);
          if (!raw) return;
          const parsed = JSON.parse(raw);
          const def = makeDefaultAppData();
          appData = {
            ...def,
            ...parsed,
            profile: { ...def.profile, ...(parsed.profile || {}) },
            ops: {
              add: { ...makeDefaultOpState(), ...(parsed.ops?.add || {}) },
              sub: { ...makeDefaultOpState(), ...(parsed.ops?.sub || {}) },
              mul: { ...makeDefaultOpState(), ...(parsed.ops?.mul || {}) },
              div: { ...makeDefaultOpState(), ...(parsed.ops?.div || {}) }
            },
            history: Array.isArray(parsed.history) ? parsed.history.slice(0, 24) : []
          };
          if (!BUDDIES[appData.profile.buddyId]) appData.profile.buddyId = "pip";
        } catch (e) {
          appData = makeDefaultAppData();
        }
      }

      function flushCloudSync() {
        if (!currentStudentAuth.token || !window.MM2Api) return;
        const payload = {
          profile: {
            name: appData.profile.name, buddyId: appData.profile.buddyId, stars: appData.profile.stars,
            dailyStreak: appData.profile.dailyStreak, lastActiveDate: appData.profile.lastActiveDay || null,
            soundOn: appData.profile.soundOn, darkMode: appData.profile.darkMode,
            inputMode: appData.profile.inputMode, onboardingDone: appData.profile.onboardingDone
          },
          ops: appData.ops
        };
        if (pendingNewSession) { payload.newSession = pendingNewSession; pendingNewSession = null; }
        window.MM2Api.saveStudentProgress(payload).then(d => { if (d && d.flags) applyFlags(d.flags); }).catch(() => {});
      }
      function saveCache(immediate = false) {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(appData)); } catch (e) {}
        if (!currentStudentAuth.token) return;
        clearTimeout(syncDebounceTimer);
        if (immediate || pendingNewSession) flushCloudSync();
        else syncDebounceTimer = setTimeout(flushCloudSync, 8000);
      }

      function todayISO() {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      }

      function formatFriendlyDate(isoStr) {
        if (!isoStr) return "Not played yet";
        const d = new Date(isoStr);
        if (Number.isNaN(d.getTime())) return "Recently";
        const itemDay = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        if (itemDay === todayISO()) return "Today, " + d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
        return d.toLocaleDateString([], { month: "short", day: "numeric" });
      }

      function formatClock(secFloat) {
        const s = Math.max(0, Math.ceil(secFloat));
        const m = Math.floor(s / 60);
        const r = s % 60;
        return `${m}:${String(r).padStart(2, "0")}`;
      }

      function touchDailyStreak() {
        const today = todayISO();
        const last = appData.profile.lastActiveDay;
        if (last === today) return;
        if (last) {
          const diffDays = Math.round((new Date(today + "T00:00:00") - new Date(last + "T00:00:00")) / 86400000);
          appData.profile.dailyStreak = diffDays === 1 ? (appData.profile.dailyStreak + 1) : 1;
        } else {
          appData.profile.dailyStreak = 1;
        }
        appData.profile.lastActiveDay = today;
      }

      // ============================================================
      // 4. WEB AUDIO ENGINE
      // ============================================================
      let audioCtx = null;
      function getAudioCtx() {
        if (!audioCtx) {
          const Ctx = window.AudioContext || window.webkitAudioContext;
          if (Ctx) audioCtx = new Ctx();
        }
        if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
        return audioCtx;
      }
      function playTone(freq, duration = 0.11, type = "sine", vol = 0.14, delay = 0) {
        if (!appData.profile.soundOn) return;
        const ctx = getAudioCtx();
        if (!ctx) return;
        const now = ctx.currentTime + delay;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(vol, now + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(now); osc.stop(now + duration + 0.02);
      }
      const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
      function sfxPop() { playTone(520, 0.07, "triangle", 0.11); playTone(700, 0.06, "sine", 0.08, 0.025); }
      function sfxSwitch() { playTone(440, 0.07, "triangle", 0.10); playTone(620, 0.09, "triangle", 0.10, 0.035); }
      function sfxCorrectStreak(streak) {
        const base = PENTATONIC[Math.min(PENTATONIC.length - 1, Math.max(0, streak - 1))];
        playTone(base, 0.12, "triangle", 0.15, 0);
        playTone(base * 1.25, 0.15, "sine", 0.14, 0.06);
        if (streak >= 5) playTone(base * 1.5, 0.19, "triangle", 0.14, 0.12);
      }
      function sfxWrongSoft() { playTone(310, 0.12, "sine", 0.11, 0); playTone(255, 0.16, "sine", 0.11, 0.08); }
      function sfxPromoteFanfare() {
        [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) => playTone(f, 0.19, "triangle", 0.16, i * 0.08));
      }

      // ============================================================
      // 5. SILENT QUESTION GENERATOR (Balanced Horizontal & Column Mix)
      // ============================================================
      function randInt(min, max) {
        const lo = Math.min(min, max), hi = Math.max(min, max);
        return Math.floor(Math.random() * (hi - lo + 1)) + lo;
      }
      function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
      function formatNum(n) { return Number(n).toLocaleString("en-US"); }

      function buildBalancedLayoutDeck(tierIndex, total = 20) {
        const colRatio = tierIndex === 0 ? 0.40 : (tierIndex <= 2 ? 0.50 : 0.55);
        const colCount = Math.round(total * colRatio);
        const rowCount = total - colCount;
        for (let attempt = 0; attempt < 100; attempt++) {
          const deck = [...Array(rowCount).fill("row"), ...Array(colCount).fill("col")];
          for (let i = deck.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [deck[i], deck[j]] = [deck[j], deck[i]];
          }
          let ok = true;
          for (let i = 2; i < deck.length; i++) {
            if (deck[i] === deck[i - 1] && deck[i] === deck[i - 2]) { ok = false; break; }
          }
          if (ok) return deck;
        }
        return Array.from({ length: total }, (_, i) => (i % 2 === 0 ? "row" : "col"));
      }

      function generateQuestion(opId, stage, level, micro, layout, seenKeys) {
        const tier = getTierIndex(stage, level);
        const m = clamp(micro, 0.10, 1.0);
        let a = 2, b = 2, answer = 4, parSec = 6.0;

        for (let tries = 0; tries < 25; tries++) {
          if (opId === "add") {
            if (tier === 0) { const mx = Math.round(6 + m * 5); a = randInt(1, Math.max(2, mx - 2)); b = randInt(1, Math.max(1, mx - a)); parSec = 5.5; }
            else if (tier === 1) { a = randInt(4, Math.round(8 + m * 6)); b = randInt(3, Math.round(6 + m * 5)); parSec = 6.5; }
            else if (tier === 2) { a = randInt(12, Math.round(35 + m * 50)); b = randInt(11, Math.round(25 + m * 45)); parSec = 8.0; }
            else if (tier === 3) { a = randInt(110, Math.round(280 + m * 320)); b = randInt(105, Math.round(210 + m * 290)); parSec = 10.5; }
            else if (tier === 4) { a = randInt(280, Math.round(620 + m * 360)); b = randInt(240, Math.round(480 + m * 420)); parSec = 12.5; }
            else { a = randInt(1050, Math.round(2400 + m * 3200)); b = randInt(1025, Math.round(2100 + m * 2900)); parSec = 15.0; }
            answer = a + b;
          } else if (opId === "sub") {
            if (tier === 0) { a = randInt(Math.round(4 + m * 3), Math.round(7 + m * 4)); b = randInt(1, Math.max(1, a - 1)); parSec = 5.8; }
            else if (tier === 1) { a = randInt(11, Math.round(15 + m * 6)); b = randInt(3, Math.min(a - 2, Math.round(6 + m * 5))); parSec = 6.8; }
            else if (tier === 2) { a = randInt(32, Math.round(58 + m * 38)); b = randInt(12, Math.min(a - 6, Math.round(26 + m * 32))); parSec = 8.5; }
            else if (tier === 3) { a = randInt(210, Math.round(420 + m * 350)); b = randInt(105, Math.min(a - 25, Math.round(220 + m * 240))); parSec = 11.5; }
            else if (tier === 4) {
              a = randInt(480, Math.round(760 + m * 230));
              if (Math.random() < 0.4) a = Math.floor(a / 100) * 100 + randInt(1, 9);
              b = randInt(165, Math.min(a - 35, Math.round(390 + m * 280))); parSec = 13.5;
            } else {
              a = randInt(2200, Math.round(4200 + m * 3200));
              if (Math.random() < 0.4) a = Math.floor(a / 100) * 100;
              b = randInt(1045, Math.min(a - 150, Math.round(2400 + m * 1900))); parSec = 16.0;
            }
            answer = a - b;
          } else if (opId === "mul") {
            if (tier === 0) { const pool = m < 0.5 ? [2, 5] : [2, 3, 5]; a = pool[randInt(0, pool.length - 1)]; b = randInt(1, Math.round(4 + m * 3)); parSec = 6.0; }
            else if (tier === 1) { a = randInt(2, Math.round(4 + m * 2)); b = randInt(2, Math.round(6 + m * 4)); parSec = 6.5; }
            else if (tier === 2) { a = randInt(3, Math.round(7 + m * 3)); b = randInt(3, Math.round(7 + m * 3)); parSec = 7.5; }
            else if (tier === 3) { a = randInt(5, 12); b = randInt(5, 12); parSec = 8.2; }
            else if (tier === 4) { a = randInt(12, Math.round(26 + m * 28)); b = randInt(3, Math.round(6 + m * 3)); parSec = 11.5; }
            else { a = randInt(12, Math.round(18 + m * 14)); b = randInt(11, Math.round(14 + m * 9)); parSec = 15.5; }
            answer = a * b;
          } else {
            let divisor = 2, quotient = 3;
            if (tier === 0) { divisor = m < 0.55 ? 2 : [2, 5][randInt(0, 1)]; quotient = randInt(2, Math.round(4 + m * 3)); parSec = 6.2; }
            else if (tier === 1) { divisor = randInt(2, Math.round(4 + m * 2)); quotient = randInt(2, Math.round(5 + m * 4)); parSec = 7.0; }
            else if (tier === 2) { divisor = randInt(3, Math.round(7 + m * 2)); quotient = randInt(3, Math.round(7 + m * 3)); parSec = 8.0; }
            else if (tier === 3) { divisor = randInt(4, 12); quotient = randInt(4, 11); parSec = 8.8; }
            else if (tier === 4) { divisor = randInt(3, Math.round(6 + m * 3)); quotient = randInt(11, Math.round(18 + m * 14)); parSec = 11.8; }
            else { divisor = randInt(4, 12); quotient = randInt(13, Math.round(24 + m * 20)); parSec = 14.0; }
            a = divisor * quotient; b = divisor; answer = quotient;
          }
          const key = `${opId}:${a}:${b}`;
          if (!seenKeys.has(key) || tries === 24) { seenKeys.add(key); break; }
        }

        const choices = new Set([answer]);
        const candidates = [];
        if (answer >= 12) candidates.push(answer + 10, answer - 10);
        candidates.push(answer + 1, answer - 1, answer + 2, answer - 2);
        if (opId === "mul") candidates.push(answer + b, answer - b, answer + a, answer - a);
        if (opId === "div") candidates.push(answer + 1, answer - 1, answer + 2, answer + 3);
        if (answer >= 100) candidates.push(answer + 100, answer - 100, answer + 20, answer - 20);
        for (const c of candidates.filter(c => c > 0 && c !== answer).sort(() => Math.random() - 0.5)) {
          if (choices.size >= 4) break;
          choices.add(c);
        }
        let guard = 1;
        while (choices.size < 4) { if (answer + guard > 0) choices.add(answer + guard); guard++; }

        const opSymbol = OPERATIONS.find(o => o.id === opId).symbol;
        return { opId, symbol: opSymbol, a, b, answer, layout, parSec, choices: Array.from(choices).sort(() => Math.random() - 0.5) };
      }

      // ============================================================
      // 6. ARENA SESSION & SMART OVERALL TIMER ENGINE
      // ============================================================
      const arena = {
        active: false,
        testMode: "practice", // "practice" (untimed, options or keyboard) | "qualifier" (2:00 countdown, keyboard ONLY!)
        opId: "add",
        stage: "foundational",
        level: "beginner",
        microBase: 0.35,
        sessionOffset: 0,
        layoutDeck: [],
        seenKeys: new Set(),
        qIndex: 0,
        currentQ: null,
        results: [],
        streak: 0,
        lastWasWrong: false,
        xpEarned: 0,
        // Smart Overall + Per-Question Timer
        timerRunning: false,
        manualPaused: false,
        qElapsedMs: 0,
        totalActiveMs: 0,
        qLastTick: 0,
        rafId: null,
        advanceTimeout: null,
        idleNudged: false,
        answered: false,
        keypadVal: "",
        timedOut: false,
        limitSec: QUALIFIER_LIMIT_SEC
      };

      function clearAdvanceTimer() {
        if (arena.advanceTimeout !== null) {
          clearTimeout(arena.advanceTimeout);
          arena.advanceTimeout = null;
        }
      }

      function stopTimerLoop() {
        if (arena.rafId !== null) {
          cancelAnimationFrame(arena.rafId);
          arena.rafId = null;
        }
      }

      function startQuestionTimer() {
        stopTimerLoop();
        arena.qElapsedMs = 0;
        arena.timerRunning = true;
        arena.manualPaused = false;
        arena.idleNudged = false;
        arena.qLastTick = performance.now();
        updateTimerUI("LIVE");
        tickTimer();
      }

      function pauseQuestionTimer(label = "PAUSED") {
        if (arena.timerRunning) {
          const now = performance.now();
          const delta = Math.max(0, now - arena.qLastTick);
          arena.qElapsedMs += delta;
          arena.totalActiveMs += delta;
          arena.timerRunning = false;
        }
        stopTimerLoop();
        updateTimerUI(label);
      }

      function resumeQuestionTimer() {
        if (arena.answered || arena.timerRunning || arena.timedOut) return;
        arena.manualPaused = false;
        arena.timerRunning = true;
        arena.qLastTick = performance.now();
        updateTimerUI("LIVE");
        tickTimer();
      }

      function tickTimer() {
        if (!arena.timerRunning) return;
        const now = performance.now();
        const delta = Math.max(0, now - arena.qLastTick);
        arena.qLastTick = now;
        arena.qElapsedMs += delta;
        arena.totalActiveMs += delta;

        const totalSec = arena.totalActiveMs / 1000;
        if (arena.testMode === "qualifier") {
          const remaining = arena.limitSec - totalSec;
          el.overallTimerText.textContent = formatClock(remaining);
          if (remaining <= 20) {
            el.overallTimerPill.className = "flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-rose-50 border-2 border-rose-400 shadow-[0_3px_0_#FDA4AF] font-display font-bold text-sm sm:text-base text-rose-900 tabular-nums";
          }
          if (remaining <= 0) {
            arena.timedOut = true;
            pauseQuestionTimer("TIME UP");
            clearAdvanceTimer();
            finishSetAndEvaluate();
            return;
          }
        } else {
          el.overallTimerText.textContent = formatClock(totalSec);
        }

        if (!arena.idleNudged && arena.qElapsedMs > 12500) {
          arena.idleNudged = true;
          setArenaBuddy("think", pickDialogue("idle_nudge"));
        }
        arena.rafId = requestAnimationFrame(tickTimer);
      }

      function updateTimerUI(statusText) {
        const totalSec = arena.totalActiveMs / 1000;
        if (arena.testMode === "qualifier") {
          const rem = Math.max(0, arena.limitSec - totalSec);
          el.overallTimerLabel.textContent = "Left";
          el.overallTimerText.textContent = formatClock(rem);
        } else {
          el.overallTimerLabel.textContent = "Time";
          el.overallTimerText.textContent = formatClock(totalSec);
        }
        el.timerStateTag.textContent = statusText;
        if (statusText === "LIVE") {
          const isQual = arena.testMode === "qualifier";
          el.overallTimerPill.className = isQual
            ? "flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-emerald-50 border-2 border-emerald-400 shadow-[0_3px_0_#6EE7B7] font-display font-bold text-sm sm:text-base text-emerald-950 tabular-nums"
            : "flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-white border-2 border-sky-300 shadow-[0_3px_0_#BAE6FD] font-display font-bold text-sm sm:text-base text-sky-900 tabular-nums";
          el.timerStateTag.className = isQual
            ? "text-[10px] font-black uppercase px-1.5 py-0.5 rounded-md bg-emerald-200 text-emerald-900"
            : "text-[10px] font-black uppercase px-1.5 py-0.5 rounded-md bg-sky-100 text-sky-700";
        } else {
          el.overallTimerPill.className = "flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-amber-50 border-2 border-amber-300 shadow-[0_3px_0_#FCD34D] font-display font-bold text-sm sm:text-base text-amber-900 tabular-nums";
          el.timerStateTag.className = "text-[10px] font-black uppercase px-1.5 py-0.5 rounded-md bg-amber-200 text-amber-900";
        }
      }

      // ============================================================
      // 7. DOM REFERENCES
      // ============================================================
      const el = {
        brandHomeBtn: document.getElementById("brandHomeBtn"),
        homeView: document.getElementById("homeView"),
        arenaView: document.getElementById("arenaView"),
        summaryView: document.getElementById("summaryView"),
        headerBuddyEmoji: document.getElementById("headerBuddyEmoji"),
        headerBuddyName: document.getElementById("headerBuddyName"),
        heroBuddyName: document.getElementById("heroBuddyName"),
        starCount: document.getElementById("starCount"),
        themeToggleBtn: document.getElementById("themeToggleBtn"),
        themeIconDark: document.getElementById("themeIconDark"),
        themeIconLight: document.getElementById("themeIconLight"),
        summitVibeChip: document.getElementById("summitVibeChip"),
        summitVibeText: document.getElementById("summitVibeText"),
        soundToggleBtn: document.getElementById("soundToggleBtn"),
        soundIconOn: document.getElementById("soundIconOn"),
        soundIconOff: document.getElementById("soundIconOff"),
        dailyStreakText: document.getElementById("dailyStreakText"),
        overallMasteryTag: document.getElementById("overallMasteryTag"),
        heroOpChips: document.getElementById("heroOpChips"),
        mascotSpeech: document.getElementById("mascotSpeech"),
        homeBuddyStage: document.getElementById("homeBuddyStage"),
        homeBuddySprite: document.getElementById("homeBuddySprite"),
        homeBuddyTag: document.getElementById("homeBuddyTag"),
        cardsGrid: document.getElementById("cardsGrid"),
        journeyFoundational: document.getElementById("journeyFoundational"),
        journeyPreparatory: document.getElementById("journeyPreparatory"),
        // Onboarding
        onboardingModal: document.getElementById("onboardingModal"),
        onboardNameInput: document.getElementById("onboardNameInput"),
        onboardBuddyGrid: document.getElementById("onboardBuddyGrid"),
        obStageFoundational: document.getElementById("obStageFoundational"),
        obStagePreparatory: document.getElementById("obStagePreparatory"),
        obLevelBtns: Array.from(document.querySelectorAll(".ob-level-btn")),
        completeOnboardBtn: document.getElementById("completeOnboardBtn"),
        // Arena
        exitArenaBtn: document.getElementById("exitArenaBtn"),
        arenaOpSymbol: document.getElementById("arenaOpSymbol"),
        arenaOpName: document.getElementById("arenaOpName"),
        arenaStageLevel: document.getElementById("arenaStageLevel"),
        testTypeBadge: document.getElementById("testTypeBadge"),
        testTypeText: document.getElementById("testTypeText"),
        inputModeToggleWrap: document.getElementById("inputModeToggleWrap"),
        modeChoicesBtn: document.getElementById("modeChoicesBtn"),
        modeKeypadBtn: document.getElementById("modeKeypadBtn"),
        overallTimerPill: document.getElementById("overallTimerPill"),
        overallTimerLabel: document.getElementById("overallTimerLabel"),
        overallTimerText: document.getElementById("overallTimerText"),
        timerStateTag: document.getElementById("timerStateTag"),
        manualPauseBtn: document.getElementById("manualPauseBtn"),
        pauseOverlay: document.getElementById("pauseOverlay"),
        resumeArenaBtn: document.getElementById("resumeArenaBtn"),
        qIndexText: document.getElementById("qIndexText"),
        liveScorePill: document.getElementById("liveScorePill"),
        comboBadge: document.getElementById("comboBadge"),
        comboText: document.getElementById("comboText"),
        qDotsBar: document.getElementById("qDotsBar"),
        questionStageBox: document.getElementById("questionStageBox"),
        inlineFeedbackBanner: document.getElementById("inlineFeedbackBanner"),
        arenaChoicesWrap: document.getElementById("arenaChoicesWrap"),
        arenaKeypadWrap: document.getElementById("arenaKeypadWrap"),
        keypadInput: document.getElementById("keypadInput"),
        keypadBackspaceBtn: document.getElementById("keypadBackspaceBtn"),
        keypadSubmitBtn: document.getElementById("keypadSubmitBtn"),
        keypadGrid: document.getElementById("keypadGrid"),
        arenaBuddyTitle: document.getElementById("arenaBuddyTitle"),
        arenaXpPill: document.getElementById("arenaXpPill"),
        arenaBuddySpeech: document.getElementById("arenaBuddySpeech"),
        arenaBuddyBox: document.getElementById("arenaBuddyBox"),
        arenaBuddySprite: document.getElementById("arenaBuddySprite"),
        microFlowLabel: document.getElementById("microFlowLabel"),
        microFlowBar: document.getElementById("microFlowBar"),
        // Summary
        summaryBanner: document.getElementById("summaryBanner"),
        summaryBadge: document.getElementById("summaryBadge"),
        summaryHeadline: document.getElementById("summaryHeadline"),
        summarySubline: document.getElementById("summarySubline"),
        summaryBuddySprite: document.getElementById("summaryBuddySprite"),
        summaryBuddyName: document.getElementById("summaryBuddyName"),
        summaryBuddyQuote: document.getElementById("summaryBuddyQuote"),
        summaryCoachTip: document.getElementById("summaryCoachTip"),
        metricAccuracy: document.getElementById("metricAccuracy"),
        metricRawScore: document.getElementById("metricRawScore"),
        metricTotalTime: document.getElementById("metricTotalTime"),
        metricAvgTime: document.getElementById("metricAvgTime"),
        metricBestStreak: document.getElementById("metricBestStreak"),
        metricStarsEarned: document.getElementById("metricStarsEarned"),
        metricModeLabel: document.getElementById("metricModeLabel"),
        summaryActionsGrid: document.getElementById("summaryActionsGrid"),
        // Modals
        buddyBtn: document.getElementById("buddyBtn"),
        buddyModal: document.getElementById("buddyModal"),
        closeBuddyBtn: document.getElementById("closeBuddyBtn"),
        buddyNameInput: document.getElementById("buddyNameInput"),
        buddyCardsGrid: document.getElementById("buddyCardsGrid"),
        saveBuddyBtn: document.getElementById("saveBuddyBtn"),
        historyBtn: document.getElementById("historyBtn"),
        historyModal: document.getElementById("historyModal"),
        closeHistoryBtn: document.getElementById("closeHistoryBtn"),
        closeHistoryDoneBtn: document.getElementById("closeHistoryDoneBtn"),
        historyOpsGrid: document.getElementById("historyOpsGrid"),
        historyLogList: document.getElementById("historyLogList"),
        resetCacheBtn: document.getElementById("resetCacheBtn")
      };

      // ============================================================
      // 8. SPRITES & FLOATING REWARDS
      // ============================================================
      function applyBuddySprite(node, pose = "wave", anim = "anim-breathe") {
        const buddy = BUDDIES[appData.profile.buddyId] || BUDDIES.pip;
        node.style.backgroundImage = `url('${buddy.sprite}')`;
        node.classList.remove("pose-wave", "pose-cheer", "pose-think", "pose-encourage", "anim-breathe", "anim-cheer", "anim-think", "anim-encourage");
        node.classList.add(`pose-${pose}`, anim);
      }

      function setArenaBuddy(pose, speech) {
        const animMap = { wave: "anim-breathe", cheer: "anim-cheer", think: "anim-think", encourage: "anim-encourage" };
        applyBuddySprite(el.arenaBuddySprite, pose, animMap[pose] || "anim-breathe");
        if (speech) el.arenaBuddySpeech.textContent = speech;
        el.arenaBuddyBox.classList.toggle("aura-fire", arena.streak >= 5);
      }

      function spawnFloatingReward(text, x, y, colorClass = "text-amber-500") {
        const div = document.createElement("div");
        div.className = `floating-reward font-display font-bold text-xl sm:text-2xl drop-shadow ${colorClass}`;
        div.style.left = `${x}px`; div.style.top = `${y}px`; div.textContent = text;
        document.body.appendChild(div);
        setTimeout(() => div.remove(), 1000);
      }

      // ============================================================
      // 9. ONE-TIME ONBOARDING
      // ============================================================
      const obState = { buddyId: "pip", stage: "foundational", level: "beginner" };

      function openOnboarding() {
        obState.buddyId = appData.profile.buddyId || "pip";
        obState.stage = "foundational";
        obState.level = "beginner";
        el.onboardNameInput.value = appData.profile.name === "Explorer" ? "" : appData.profile.name;
        renderOnboardingUI();
        el.onboardingModal.classList.remove("hidden");
        el.onboardingModal.classList.add("flex");
      }

      function renderOnboardingUI() {
        el.onboardBuddyGrid.innerHTML = Object.values(BUDDIES).map(b => {
          const sel = b.id === obState.buddyId;
          return `
            <button type="button" data-ob-buddy="${b.id}"
              class="btn-3d rounded-2xl border-2 p-2 flex flex-col items-center text-center ${
                sel ? "bg-amber-100 border-orange-500 shadow-[0_4px_0_#EA580C]" : "bg-[#FFFBF2] border-amber-200 shadow-[0_3px_0_#FDE68A]"
              }">
              <div class="buddy-sprite ${sel ? "pose-cheer anim-cheer" : "pose-wave"} w-14 h-14 sm:w-16 sm:h-16 rounded-xl mb-1" style="background-image: url('${b.sprite}');"></div>
              <div class="font-display font-bold text-xs sm:text-sm text-[#241E38] leading-tight">${b.shortName}</div>
              <div class="text-[10px] font-extrabold text-[#5C5574]">${b.tagline}</div>
            </button>
          `;
        }).join("");

        el.onboardBuddyGrid.querySelectorAll("[data-ob-buddy]").forEach(btn => {
          btn.addEventListener("click", () => { obState.buddyId = btn.dataset.obBuddy; sfxPop(); renderOnboardingUI(); });
        });

        const isFound = obState.stage === "foundational";
        el.obStageFoundational.classList.toggle("is-active", isFound);
        el.obStageFoundational.classList.toggle("stage-tab-inactive", !isFound);
        el.obStagePreparatory.classList.toggle("is-active", !isFound);
        el.obStagePreparatory.classList.toggle("stage-tab-inactive", isFound);

        el.obLevelBtns.forEach(btn => {
          const sel = btn.dataset.obLevel === obState.level;
          btn.classList.remove("is-active-foundational", "is-active-preparatory", "level-pill-inactive");
          if (sel) btn.classList.add(isFound ? "is-active-foundational" : "is-active-preparatory");
          else btn.classList.add("level-pill-inactive");
        });
      }

      // ============================================================
      // 10. VIEW SWITCHING & HOMEPAGE RENDERING
      // ============================================================
      function showView(viewName) {
        el.homeView.classList.toggle("hidden", viewName !== "home");
        el.arenaView.classList.toggle("hidden", viewName !== "arena");
        el.summaryView.classList.toggle("hidden", viewName !== "summary");
        if (viewName !== "arena") {
          clearAdvanceTimer();
          pauseQuestionTimer("PAUSED");
          arena.active = false;
        }
        window.scrollTo({ top: 0, behavior: "smooth" });
        if (window.lucide) window.lucide.createIcons();
              const summitOn = (viewName === "arena" || viewName === "summary") && isSummitVibeSession(arena.stage, arena.level, arena.testMode);
        document.body.classList.toggle("summit-vibe", summitOn);
      }

      function applyTheme() {
        const isDark = Boolean(appData.profile.darkMode);
        document.documentElement.classList.toggle("dark", isDark);
        const iconDark = document.getElementById("themeIconDark");
        const iconLight = document.getElementById("themeIconLight");
        if (iconDark) iconDark.classList.toggle("hidden", isDark);
        if (iconLight) iconLight.classList.toggle("hidden", !isDark);
        if (el.themeToggleBtn) el.themeToggleBtn.title = isDark ? "Dark Mode: On" : "Dark Mode: Off";
      }

      function renderHeader() {
        const buddy = BUDDIES[appData.profile.buddyId] || BUDDIES.pip;
        el.headerBuddyEmoji.textContent = buddy.emoji;
        el.headerBuddyName.textContent = appData.profile.name;
        el.heroBuddyName.textContent = appData.profile.name;
        el.starCount.textContent = String(appData.profile.stars);
        el.homeBuddyTag.textContent = `${buddy.name} ✨`;
        applyBuddySprite(el.homeBuddySprite, "wave", "anim-breathe");

        el.soundIconOn.classList.toggle("hidden", !appData.profile.soundOn);
        el.soundIconOff.classList.toggle("hidden", appData.profile.soundOn);
        el.soundToggleBtn.title = appData.profile.soundOn ? "Sound Effects: On" : "Sound Effects: Off";
        applyTheme();

        el.dailyStreakText.textContent = appData.profile.dailyStreak > 0
          ? `${appData.profile.dailyStreak}-Day Streak!`
          : "Ready for today's set!";
      }

      function renderHeroStatusBoard() {
        let totalTiers = 0;
        el.heroOpChips.innerHTML = getActiveOperations().map(op => {
          const st = appData.ops[op.id];
          const tierNum = getTierIndex(st.stage, st.level) + 1;
          totalTiers += tierNum;
          const stageObj = STAGES[st.stage];
          const lvlObj = LEVELS.find(l => l.id === st.level);
          const qualDot = st.qualifierUnlocked
            ? `<span class="text-[10px] font-black text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded-md">🏆 Ready</span>`
            : `<span class="text-[11px] font-black text-amber-500">${lvlObj.stars}</span>`;
          return `
            <button type="button" data-quick-op="${op.id}" class="btn-3d text-left rounded-2xl bg-white border-2 ${op.theme.border} p-2.5 sm:p-3 flex flex-col gap-1 shadow-sm">
              <div class="flex items-center justify-between gap-1">
                <span class="w-7 h-7 rounded-lg ${op.theme.badgeBg} text-white font-display font-bold text-lg flex items-center justify-center leading-none">${op.symbol}</span>
                ${qualDot}
              </div>
              <div class="font-display font-bold text-xs sm:text-sm text-[#241E38] leading-tight mt-0.5 truncate">${stageObj.name}</div>
              <div class="text-[11px] font-extrabold ${op.theme.accentText} leading-none truncate">${lvlObj.label}</div>
            </button>
          `;
        }).join("");

        el.overallMasteryTag.textContent = `${totalTiers} / 24 Milestones Reached`;
        el.heroOpChips.querySelectorAll("[data-quick-op]").forEach(btn => {
          btn.addEventListener("click", () => {
            const id = btn.dataset.quickOp;
            const mode = appData.ops[id].qualifierUnlocked ? "qualifier" : "practice";
            startArenaSession(id, mode);
          });
        });
      }

      function renderCards() {
        el.cardsGrid.innerHTML = getActiveOperations().map(op => {
          const saved = appData.ops[op.id];
          const stageObj = STAGES[saved.stage];
          const levelObj = LEVELS.find(l => l.id === saved.level);
          const track = op.tracks[saved.stage][saved.level];
          const filledStars = "★".repeat(levelObj.count);
          const emptyStars = "☆".repeat(3 - levelObj.count);
          const pct = saved.setsCompleted > 0 ? Math.max(12, saved.bestScorePct) : 15;
          const isMaxTier = getTierIndex(saved.stage, saved.level) === TIER_LADDER.length - 1;
          const limitSec = getQualifierLimitSec(saved.stage, saved.level);
          const limitClock = formatClock(limitSec);
          const isSummitQual = isSummitVibeSession(saved.stage, saved.level, "qualifier");
          const qualReady = Boolean(saved.qualifierUnlocked);

          const statusBanner = qualReady
            ? `<div class="rounded-2xl ${isSummitQual ? "bg-violet-50 border border-violet-300 text-violet-900" : "bg-emerald-50 border border-emerald-300 text-emerald-900"} px-3 py-2 flex items-center justify-between gap-2 text-xs font-extrabold">
                 <span>${isMaxTier ? "👑 Grandmaster Qualifier Ready!" : (isSummitQual ? "✨ Championship Qualifier Unlocked!" : "🏆 Stage Qualifier Unlocked!")}</span>
                 <span class="${isSummitQual ? "text-violet-700" : "text-emerald-700"}">80%+ in ${limitClock}</span>
               </div>`
            : `<div class="rounded-2xl bg-white/90 border border-black/5 px-3 py-2">
                 <div class="flex items-center justify-between text-[11px] font-extrabold text-[#5C5574] mb-1">
                   <span>${isMaxTier ? "👑 Grandmaster Summit • Score 70%+ for 3:30 Qualifier" : (saved.setsCompleted > 0 ? `Best: ${saved.bestScorePct}% • Score 70%+ to unlock ${limitClock} Qualifier` : `Score 70%+ in Practice to unlock ${limitClock} Qualifier`)}</span>
                 </div>
                 <div class="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                   <div class="h-full rounded-full ${op.theme.badgeBg} transition-all duration-500" style="width: ${pct}%;"></div>
                 </div>
               </div>`;

          const actionButtons = qualReady
            ? `<div class="grid grid-cols-1 sm:grid-cols-5 gap-2">
                 <button type="button" data-start-op="${op.id}" data-start-mode="qualifier"
                   class="btn-3d sm:col-span-3 py-3 px-3 rounded-2xl ${isSummitQual ? "bg-gradient-to-r from-violet-500 via-indigo-500 to-amber-500 border-b-4 border-indigo-800" : "bg-gradient-to-r from-emerald-400 to-teal-500 border-b-4 border-teal-700"} text-white font-display font-bold text-sm sm:text-base flex items-center justify-center gap-1.5 shadow-sm">
                   <span>${isMaxTier ? "👑" : "🏆"} Qualifier (${limitClock})</span>
                 </button>
                 <button type="button" data-start-op="${op.id}" data-start-mode="practice"
                   class="btn-3d sm:col-span-2 py-3 px-3 rounded-2xl bg-white border-2 border-amber-300 shadow-[0_3px_0_#FCD34D] text-[#241E38] font-display font-bold text-sm sm:text-base flex items-center justify-center gap-1">
                   <span>Practice</span>
                 </button>
               </div>`
            : `<button type="button" data-start-op="${op.id}" data-start-mode="practice"
                 class="btn-3d w-full py-3 px-4 rounded-2xl ${op.theme.ctaBg} font-display font-bold text-base sm:text-lg flex items-center justify-center gap-2 shadow-sm">
                 <span>Practice Test (20 Qs)</span>
                 <span aria-hidden="true">→</span>
               </button>`;

          return `
            <article data-op="${op.id}" class="op-card rounded-[1.75rem] sm:rounded-[2rem] border-2 ${op.theme.border} ${op.theme.cardBg} ${op.theme.shadow} overflow-hidden flex flex-col">
              <div class="relative h-40 sm:h-48 overflow-hidden cursor-pointer" data-start-op="${op.id}" data-start-mode="${qualReady ? "qualifier" : "practice"}">
                <img src="${op.img}" alt="${op.imgAlt}" class="card-art w-full h-full object-cover" />
                <div class="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent"></div>

                <div class="absolute top-3 left-3 w-12 h-12 sm:w-16 sm:h-16 rounded-2xl ${op.theme.badgeBg} border-[3px] border-white shadow-lg flex items-center justify-center font-display font-bold text-3xl sm:text-[2.6rem] text-white leading-none">
                  ${op.symbol}
                </div>

                <div class="absolute top-3 right-3 px-3 py-1 rounded-full bg-white/95 backdrop-blur-sm border border-white shadow-md text-xs font-extrabold text-[#241E38] flex items-center gap-1">
                  <span>${stageObj.emoji}</span>
                  <span>${stageObj.name}</span>
                </div>

                <div class="absolute bottom-3 right-3 px-3 py-1 rounded-2xl bg-white/95 backdrop-blur-sm border-2 border-white shadow-md font-display font-bold text-sm sm:text-base text-[#241E38]">
                  ${track.sample}
                </div>
              </div>

              <div class="p-4 sm:p-6 flex-1 flex flex-col justify-between gap-3.5">
                <div class="flex flex-col gap-2.5">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <h3 class="font-display font-bold text-xl sm:text-[1.7rem] text-[#241E38] leading-tight">${op.title}</h3>
                    <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-extrabold border ${op.theme.pillBg}">
                      <span class="text-amber-500">${filledStars}</span><span class="opacity-35">${emptyStars}</span>
                      <span>${levelObj.label}</span>
                    </span>
                  </div>

                  <p class="text-xs sm:text-sm font-bold text-[#5C5574] leading-snug">
                    ${track.skill} — <span class="text-slate-400">${formatFriendlyDate(saved.lastPlayed)}</span>
                  </p>

                  ${statusBanner}
                </div>

                ${actionButtons}
              </div>
            </article>
          `;
        }).join("");

        el.cardsGrid.querySelectorAll("[data-op]").forEach(card => {
          const opObj = OPERATIONS.find(o => o.id === card.dataset.op);
          card.addEventListener("mouseenter", () => {
            el.mascotSpeech.textContent = opObj.mascotHover;
            applyBuddySprite(el.homeBuddySprite, "cheer", "anim-breathe");
          });
          card.addEventListener("mouseleave", () => applyBuddySprite(el.homeBuddySprite, "wave", "anim-breathe"));
        });

        el.cardsGrid.querySelectorAll("[data-start-op]").forEach(btn => {
          btn.addEventListener("click", (e) => {
            e.stopPropagation();
            startArenaSession(btn.dataset.startOp, btn.dataset.startMode);
          });
        });
      }

      function renderTrophyRoadmap() {
        const makeTrack = (stageKey, cardClass) =>
          LEVELS.map(lvl => {
            const parkedOps = OPERATIONS.filter(op => {
              const st = appData.ops[op.id];
              return st.stage === stageKey && st.level === lvl.id;
            });
            const badgesHtml = parkedOps.length > 0
              ? parkedOps.map(op => `<span class="w-6 h-6 rounded-lg ${op.theme.chipBg} font-display font-bold text-sm inline-flex items-center justify-center shadow-sm">${op.symbol}</span>`).join("")
              : `<span class="text-[10px] font-bold opacity-45">—</span>`;
            return `
              <div class="rounded-2xl border-2 px-2 py-2.5 text-center ${parkedOps.length > 0 ? cardClass : "bg-white/80 border-black/5 text-[#5C5574]"}">
                <div class="text-amber-500 text-xs leading-none mb-1">${lvl.stars}</div>
                <div class="font-display font-bold text-xs sm:text-sm leading-tight mb-1.5">${lvl.label}</div>
                <div class="flex items-center justify-center gap-1 min-h-[24px] flex-wrap">${badgesHtml}</div>
              </div>
            `;
          }).join("");

        el.journeyFoundational.innerHTML = makeTrack("foundational", "bg-white border-amber-400 shadow-[0_3px_0_#F59E0B] text-amber-950");
        el.journeyPreparatory.innerHTML = makeTrack("preparatory", "bg-white border-indigo-400 shadow-[0_3px_0_#4F46E5] text-indigo-950");
      }

      function renderHome() {
        renderHeader();
        renderHeroStatusBoard();
        renderCards();
        renderTrophyRoadmap();
        if (window.lucide) window.lucide.createIcons();
      }

      // ============================================================
      // 11. FULL 20-QUESTION ARENA (PRACTICE vs QUALIFIER, AUTO-ADVANCE!)
      // ============================================================
      function startArenaSession(opId, mode = "practice") {
        sfxPop();
        clearAdvanceTimer();
        const op = OPERATIONS.find(o => o.id === opId);
        const opState = appData.ops[opId];
        const tierIdx = getTierIndex(opState.stage, opState.level);

        arena.active = true;
        arena.testMode = mode; // "practice" or "qualifier"
        arena.opId = opId;
        arena.stage = opState.stage;
        arena.level = opState.level;
        arena.microBase = opState.microTier;
        arena.sessionOffset = 0;
        arena.layoutDeck = buildBalancedLayoutDeck(tierIdx, 20);
        arena.seenKeys = new Set();
        arena.qIndex = 0;
        arena.results = [];
        arena.streak = 0;
        arena.lastWasWrong = false;
        arena.xpEarned = 0;
        arena.totalActiveMs = 0;
        arena.answered = false;
        arena.keypadVal = "";
        arena.timedOut = false;
        arena.limitSec = getQualifierLimitSec(arena.stage, arena.level);
        const limitClock = formatClock(arena.limitSec);
        const summitSession = isSummitVibeSession(arena.stage, arena.level, mode);

        const buddy = BUDDIES[appData.profile.buddyId] || BUDDIES.pip;
        el.arenaOpSymbol.textContent = op.symbol;
        el.arenaOpName.textContent = op.title;
        el.arenaStageLevel.textContent = `${STAGES[arena.stage].name} • ${LEVELS.find(l => l.id === arena.level).label}`;
        el.arenaBuddyTitle.textContent = buddy.name;
        el.arenaXpPill.textContent = "+0 XP";
        el.liveScorePill.textContent = "✓ 0 Right";
        el.comboText.textContent = "Streak: 0";
        el.pauseOverlay.classList.add("hidden");
        el.pauseOverlay.classList.remove("flex");

        if (el.summitVibeChip && el.summitVibeText) {
          el.summitVibeChip.classList.toggle("hidden", !summitSession);
          el.summitVibeText.textContent = mode === "qualifier"
            ? (arena.level === "advanced" ? "Grandmaster Qualifier • 3:30" : "Championship Qualifier • 3:30")
            : "Grandmaster Summit";
        }

        if (mode === "qualifier") {
          el.testTypeBadge.className = summitSession
            ? "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl font-display font-bold text-xs sm:text-sm bg-violet-100 text-violet-900 border-2 border-violet-400"
            : "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl font-display font-bold text-xs sm:text-sm bg-emerald-100 text-emerald-950 border-2 border-emerald-400";
          el.testTypeBadge.firstElementChild.textContent = summitSession ? "👑" : "🏆";
          el.testTypeText.textContent = `Qualifier Test (${limitClock}) • Keyboard Only`;
          el.inputModeToggleWrap.classList.add("hidden");
        } else {
          el.testTypeBadge.className = summitSession
            ? "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl font-display font-bold text-xs sm:text-sm bg-indigo-100 text-indigo-900 border-2 border-indigo-400"
            : "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl font-display font-bold text-xs sm:text-sm bg-sky-100 text-sky-950 border-2 border-sky-300";
          el.testTypeBadge.firstElementChild.textContent = summitSession ? "✨" : "📘";
          el.testTypeText.textContent = "Practice Test • Untimed";
          el.inputModeToggleWrap.classList.remove("hidden");
        }

        updateInputModeUI();
        renderQDots();
        showView("arena");
        setArenaBuddy("wave", pickDialogue(mode === "qualifier" ? "qualifier_start" : "practice_start", { limit: limitClock }));
        loadCurrentQuestion();
      }

      function renderQDots() {
        el.qDotsBar.innerHTML = Array.from({ length: 20 }, (_, i) => {
          let cls = "h-2 sm:h-2.5 rounded-full bg-amber-100 transition-all";
          if (i < arena.results.length) {
            cls = arena.results[i].correct ? "h-2 sm:h-2.5 rounded-full bg-emerald-400" : "h-2 sm:h-2.5 rounded-full bg-rose-400";
          } else if (i === arena.qIndex) {
            cls = "h-2 sm:h-2.5 rounded-full bg-orange-500 ring-2 ring-orange-200 scale-y-125";
          }
          return `<div class="${cls}"></div>`;
        }).join("");
      }

      function renderQuestionMarkup(q) {
        if (q.layout === "row") {
          return `
            <div class="animate-pop font-display font-bold text-3xl sm:text-5xl md:text-[3.3rem] text-[#241E38] tracking-wide flex flex-wrap items-center justify-center gap-2.5 sm:gap-4">
              <span>${formatNum(q.a)}</span>
              <span class="text-orange-500">${q.symbol}</span>
              <span>${formatNum(q.b)}</span>
              <span class="text-slate-400">=</span>
              <span id="answerSlot" class="inline-flex items-center justify-center min-w-[60px] sm:min-w-[74px] px-2.5 py-0.5 rounded-2xl bg-white border-2 border-dashed border-amber-400 text-amber-500">?</span>
            </div>
          `;
        }
        if (q.opId === "div") {
          return `
            <div class="animate-pop flex flex-col items-center">
              <div id="answerSlot" class="font-display font-bold text-2xl sm:text-4xl text-amber-500 mb-1 ml-10 px-2.5 py-0.5 rounded-xl bg-white border-2 border-dashed border-amber-400 min-w-[54px] text-center">?</div>
              <div class="flex items-center font-display font-bold text-3xl sm:text-5xl text-[#241E38] col-math-grid">
                <span class="text-rose-500 mr-2.5">${formatNum(q.b)}</span>
                <span class="long-div-dividend">${formatNum(q.a)}</span>
              </div>
            </div>
          `;
        }
        return `
          <div class="animate-pop inline-flex flex-col items-end font-display font-bold text-3xl sm:text-5xl text-[#241E38] col-math-grid min-w-[145px] sm:min-w-[175px]">
            <div class="pr-2 tracking-widest">${formatNum(q.a)}</div>
            <div class="w-full flex items-center justify-between gap-4 pr-2 pb-1.5 border-b-4 border-[#241E38]">
              <span class="text-orange-500 text-2xl sm:text-4xl">${q.symbol}</span>
              <span class="tracking-widest">${formatNum(q.b)}</span>
            </div>
            <div id="answerSlot" class="mt-2 pr-2 text-amber-500 tracking-widest">?</div>
          </div>
        `;
      }

      function loadCurrentQuestion() {
        clearAdvanceTimer();
        arena.answered = false;
        arena.keypadVal = "";
        el.keypadInput.value = "";
        el.inlineFeedbackBanner.classList.add("hidden");

        const effectiveMicro = clamp(arena.microBase + arena.sessionOffset, 0.10, 1.0);
        const layout = arena.layoutDeck[arena.qIndex] || "row";
        const q = generateQuestion(arena.opId, arena.stage, arena.level, effectiveMicro, layout, arena.seenKeys);
        arena.currentQ = q;

        el.qIndexText.textContent = String(arena.qIndex + 1);
        const flowPct = Math.round(effectiveMicro * 100);
        el.microFlowBar.style.width = `${Math.max(15, flowPct)}%`;
        el.microFlowLabel.textContent = flowPct >= 75 ? "Supercharged 🔥" : (flowPct >= 45 ? "Cruising!" : "Warming Up");

        el.questionStageBox.innerHTML = renderQuestionMarkup(q);

        el.arenaChoicesWrap.innerHTML = q.choices.map((val, idx) => `
          <button type="button" data-arena-choice="${val}"
            class="btn-3d relative py-3.5 sm:py-5 px-3 rounded-2xl bg-[#FFFBF2] hover:bg-amber-50 border-2 border-amber-300 shadow-[0_5px_0_#FCD34D] font-display font-bold text-2xl sm:text-3xl text-[#241E38]">
            <span class="hidden sm:inline-block absolute top-2 left-3 text-[11px] font-black text-amber-500/70">${idx + 1}</span>
            ${formatNum(val)}
          </button>
        `).join("");

        el.arenaChoicesWrap.querySelectorAll("[data-arena-choice]").forEach(btn => {
          btn.addEventListener("click", () => {
            const rect = btn.getBoundingClientRect();
            submitAnswer(Number(btn.dataset.arenaChoice), btn, rect.left + rect.width / 2, rect.top);
          });
        });

        renderQDots();
        if (arena.qIndex === 9) setArenaBuddy("cheer", pickDialogue("halfway_q10"));
        else if (arena.qIndex === 17) setArenaBuddy("cheer", pickDialogue("final_sprint"));
        else if (arena.qIndex > 0) setArenaBuddy("think", "Eyes on the numbers—you've got this!");

        startQuestionTimer();
      }

      // IMMEDIATE AUTO-ADVANCE: Pauses timer on answer click, shows crisp feedback, then auto-loads next question!
      function submitAnswer(chosenVal, clickedBtn = null, fxX = window.innerWidth / 2, fxY = window.innerHeight / 2) {
        if (arena.answered || arena.manualPaused || arena.timedOut || !arena.currentQ) return;
        pauseQuestionTimer("PAUSED");
        arena.answered = true;

        const q = arena.currentQ;
        const solveSec = Number((arena.qElapsedMs / 1000).toFixed(2));
        const correct = chosenVal === q.answer;

        const slot = document.getElementById("answerSlot");
        if (slot) {
          slot.textContent = formatNum(q.answer);
          slot.className = correct
            ? "inline-flex items-center justify-center min-w-[60px] sm:min-w-[74px] px-2.5 py-0.5 rounded-2xl bg-emerald-100 border-2 border-emerald-400 text-emerald-800"
            : "inline-flex items-center justify-center min-w-[60px] sm:min-w-[74px] px-2.5 py-0.5 rounded-2xl bg-rose-100 border-2 border-rose-400 text-rose-800";
        }

        el.arenaChoicesWrap.querySelectorAll("[data-arena-choice]").forEach(btn => {
          btn.disabled = true;
          const v = Number(btn.dataset.arenaChoice);
          if (v === q.answer) {
            btn.className = "py-3.5 sm:py-5 px-3 rounded-2xl bg-emerald-500 text-white border-2 border-emerald-600 shadow-[0_5px_0_#047857] font-display font-bold text-2xl sm:text-3xl";
          } else if (btn === clickedBtn && !correct) {
            btn.className = "shake-wrong py-3.5 sm:py-5 px-3 rounded-2xl bg-rose-400 text-white border-2 border-rose-600 shadow-[0_4px_0_#BE123C] font-display font-bold text-2xl sm:text-3xl";
          } else {
            btn.className = "py-3.5 sm:py-5 px-3 rounded-2xl bg-slate-50 text-slate-400 border-2 border-slate-200 font-display font-bold text-2xl sm:text-3xl opacity-55";
          }
        });

        arena.results.push({ correct, solveSec });
        const rightSoFar = arena.results.filter(r => r.correct).length;
        el.liveScorePill.textContent = `✓ ${rightSoFar} Right`;

        if (correct) {
          const wasComeback = arena.lastWasWrong;
          arena.lastWasWrong = false;
          arena.streak += 1;
          const fast = solveSec <= q.parSec * 0.78;
          const xpGain = 10 + Math.min(15, arena.streak * 2) + (fast ? 5 : 0);
          arena.xpEarned += xpGain;
          appData.profile.xp += xpGain;
          appData.profile.stars += 1;
          if (arena.streak >= 3) arena.sessionOffset = clamp(arena.sessionOffset + 0.05, 0, 0.25);

          sfxCorrectStreak(arena.streak);
          spawnFloatingReward(fast ? `⚡ +${xpGain} XP!` : `+${xpGain} XP ★`, fxX, fxY, fast ? "text-sky-500" : "text-emerald-500");
          if (typeof window.confetti === "function") {
            window.confetti({ particleCount: arena.streak >= 5 ? 55 : (arena.streak >= 3 ? 28 : 14), spread: 58, origin: { y: 0.68 } });
          }

          let line;
          if (arena.streak >= 8) line = pickDialogue("streak_8_plus", { streak: arena.streak });
          else if (arena.streak === 5) line = pickDialogue("streak_5");
          else if (arena.streak === 3) line = pickDialogue("streak_3");
          else if (wasComeback) line = pickDialogue("comeback");
          else if (fast) line = pickDialogue("fast_lightning", { time: solveSec.toFixed(1) });
          else line = pickDialogue("correct_normal");
          setArenaBuddy("cheer", line);

          el.inlineFeedbackBanner.className = "mb-3.5 rounded-2xl px-3.5 py-2 text-center font-display font-bold text-sm sm:text-base bg-emerald-100 text-emerald-900 border border-emerald-300 animate-pop";
          el.inlineFeedbackBanner.textContent = fast ? `⚡ Awesome! ${formatNum(q.answer)} in ${solveSec.toFixed(1)}s!` : `★ Correct! ${formatNum(q.answer)}`;
        } else {
          arena.lastWasWrong = true;
          arena.streak = 0;
          sfxWrongSoft();
          setArenaBuddy("encourage", pickDialogue("wrong_gentle"));
          el.inlineFeedbackBanner.className = "mb-3.5 rounded-2xl px-3.5 py-2 text-center font-display font-bold text-sm sm:text-base bg-rose-100 text-rose-900 border border-rose-300 animate-pop";
          el.inlineFeedbackBanner.textContent = `Oops! Right answer is ${formatNum(q.answer)}`;
        }

        el.inlineFeedbackBanner.classList.remove("hidden");
        el.comboText.textContent = arena.streak >= 5 ? `ON FIRE: ${arena.streak}x!` : `Streak: ${arena.streak}`;
        el.comboBadge.className = arena.streak >= 5
          ? "inline-flex items-center gap-1 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full bg-gradient-to-r from-amber-400 to-rose-500 text-white font-display font-bold text-xs sm:text-sm shadow-sm"
          : "inline-flex items-center gap-1 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full bg-orange-50 border border-orange-200 font-display font-bold text-xs sm:text-sm text-orange-700";
        el.arenaXpPill.textContent = `+${arena.xpEarned} XP`;
        el.starCount.textContent = String(appData.profile.stars);
        renderQDots();
        saveCache();

        // Automatically advance immediately after snappy visual highlight!
        const delayMs = correct ? 520 : 950;
        arena.advanceTimeout = setTimeout(() => {
          if (!arena.active) return;
          if (arena.qIndex >= 19) finishSetAndEvaluate();
          else { arena.qIndex += 1; loadCurrentQuestion(); }
        }, delayMs);
      }

      // ============================================================
      // 12. END-OF-SET EVALUATION (PRACTICE 70%+ -> QUALIFIER 80%+ IN 2:00 + NO AUTO-DEMOTION!)
      // ============================================================
      function finishSetAndEvaluate() {
        clearAdvanceTimer();
        pauseQuestionTimer("DONE");

        const op = OPERATIONS.find(o => o.id === arena.opId);
        const opState = appData.ops[arena.opId];
        const tierIdx = getTierIndex(opState.stage, opState.level);
        const canPromote = tierIdx < TIER_LADDER.length - 1;
        const canGoPrev = tierIdx > 0;
        const hasClearedPrev = EARNED_LEVEL_PROTECTION && (opState.highestClearedTier >= tierIdx - 1);

        const rawCorrect = arena.results.filter(r => r.correct).length;
        const accuracyPct = Math.round((rawCorrect / 20) * 100);
        const totalSolveSec = Number((arena.totalActiveMs / 1000).toFixed(1));
        const answeredCount = Math.max(1, arena.results.length);
        const avgSec = Number((totalSolveSec / answeredCount).toFixed(1));

        let bestStreak = 0, cur = 0;
        arena.results.forEach(r => { if (r.correct) { cur++; if (cur > bestStreak) bestStreak = cur; } else cur = 0; });

        const nowISO = new Date().toISOString();
        touchDailyStreak();
        opState.setsCompleted += 1;
        opState.bestScorePct = Math.max(opState.bestScorePct, accuracyPct);
        opState.bestStreak = Math.max(opState.bestStreak, bestStreak);
        opState.lastPlayed = nowISO;

        let outcome = "steady";
        let bonusStars = 8;
        let headline = "";
        let subline = "";
        let coachTip = "";
        let buddyPose = "cheer";
        let buddyQuote = "";
        let bannerClass = "p-5 sm:p-8 text-center text-white bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500";
        let showOptionalPrevBtn = false;

        const activeLimitSec = arena.limitSec || getQualifierLimitSec(arena.stage, arena.level);
        const activeLimitClock = formatClock(activeLimitSec);
        const nextLimitClock = formatClock(getQualifierLimitSec(opState.stage, opState.level));

        if (arena.testMode === "qualifier") {
          const withinTime = !arena.timedOut && totalSolveSec <= activeLimitSec;
          const passed = accuracyPct >= QUALIFIER_PASS_PCT && withinTime;

          if (passed && !canPromote) {
            outcome = "grandmaster_champion";
            opState.highestClearedTier = Math.max(opState.highestClearedTier, tierIdx);
            opState.qualifierUnlocked = false;
            opState.lastDecision = "grandmaster_champion";
            bonusStars = 40;
            bannerClass = "p-5 sm:p-8 text-center text-white bg-gradient-to-r from-violet-600 via-indigo-600 to-amber-500";
            headline = "👑 GRANDMASTER CHAMPION! Preparatory • Advanced Mastered!";
            subline = `Unbelievable ${accuracyPct}% in ${formatClock(totalSolveSec)} (within ${activeLimitClock})!`;
            coachTip = "You conquered the highest summit in Maths Mania! Keep sharpening your speed anytime.";
            buddyPose = "cheer";
            buddyQuote = pickDialogue("qualifier_promoted", { acc: accuracyPct, time: formatClock(totalSolveSec) });
            sfxPromoteFanfare();
            if (typeof window.confetti === "function") {
              window.confetti({ particleCount: 130, spread: 95, origin: { y: 0.55 } });
              setTimeout(() => window.confetti({ particleCount: 90, spread: 110, origin: { y: 0.45 } }), 300);
            }
          } else if (passed && canPromote) {
            outcome = "promoted";
            const nextTier = TIER_LADDER[tierIdx + 1];
            opState.highestClearedTier = Math.max(opState.highestClearedTier, tierIdx);
            opState.stage = nextTier.stage;
            opState.level = nextTier.level;
            opState.qualifierUnlocked = false;
            opState.microTier = 0.35;
            opState.bestScorePct = 0;
            opState.lastDecision = "promoted";
            bonusStars = 30;

            bannerClass = "p-5 sm:p-8 text-center text-white bg-gradient-to-r from-emerald-400 via-teal-500 to-sky-500";
            headline = `LEVEL UP! Promoted to ${STAGES[nextTier.stage].name} • ${LEVELS.find(l => l.id === nextTier.level).label}!`;
            subline = `You crushed the Qualifier with ${accuracyPct}% in ${formatClock(totalSolveSec)}!`;
            coachTip = `Your previous level is now permanently cleared—you'll never be auto-demoted!`;
            buddyPose = "cheer";
            buddyQuote = pickDialogue("qualifier_promoted", { acc: accuracyPct, time: formatClock(totalSolveSec) });
            sfxPromoteFanfare();
            if (typeof window.confetti === "function") {
              window.confetti({ particleCount: 110, spread: 85, origin: { y: 0.55 } });
              setTimeout(() => window.confetti({ particleCount: 80, spread: 100, origin: { y: 0.45 } }), 320);
            }
          } else {
            // Failed Qualifier -> Back to untimed Practice Test! NEVER auto-demote if previous level was cleared!
            outcome = "qualifier_failed";
            opState.qualifierUnlocked = false;
            opState.lastDecision = "practice_again";
            bonusStars = 6;

            if (!hasClearedPrev && canGoPrev && accuracyPct < 50) {
              // User initially selected a higher level at onboarding and struggled -> gently step down
              const prevTier = TIER_LADDER[tierIdx - 1];
              opState.stage = prevTier.stage;
              opState.level = prevTier.level;
              opState.microTier = 0.35;
              headline = `Let's Warm Up in ${STAGES[prevTier.stage].name} • ${LEVELS.find(l => l.id === prevTier.level).label}`;
              subline = `Since you started higher at setup, stepping down one notch will make you super fast!`;
              coachTip = `Score 70%+ in untimed Practice to unlock the Qualifier again!`;
            } else {
              // Earned level -> Keep SAME level & SAME difficulty! Give user optional button to step down if they wish.
              headline = arena.timedOut ? "Time's Up! Back to Practice!" : "Qualifier Not Passed Yet!";
              subline = arena.timedOut
                ? `You solved ${rawCorrect}/20 before ${activeLimitClock} ran out. You stayed right on ${STAGES[opState.stage].name} • ${LEVELS.find(l => l.id === opState.level).label}!`
                : `You scored ${accuracyPct}% in ${formatClock(totalSolveSec)} (need 80%+ within ${activeLimitClock}). Stay right here and practice without a timer!`;
              coachTip = `Score 70%+ in an untimed Practice Test to re-activate the Qualifier Test.`;
              if (canGoPrev) showOptionalPrevBtn = true;
            }
            bannerClass = "p-5 sm:p-8 text-center text-white bg-gradient-to-r from-amber-400 via-orange-400 to-rose-400";
            buddyPose = "encourage";
            buddyQuote = pickDialogue("qualifier_failed");
          }
        } else {
          // PRACTICE TEST (Untimed, Options or Keyboard)
          if (accuracyPct >= PRACTICE_UNLOCK_PCT) {
            outcome = "qualifier_unlocked";
            opState.qualifierUnlocked = true;
            opState.lastDecision = "qualifier_unlocked";
            bonusStars = 15;
            const isSummitNext = isSummitVibeSession(opState.stage, opState.level, "qualifier");
            bannerClass = isSummitNext
              ? "p-5 sm:p-8 text-center text-white bg-gradient-to-r from-violet-600 via-indigo-600 to-amber-500"
              : "p-5 sm:p-8 text-center text-white bg-gradient-to-r from-sky-400 via-indigo-500 to-violet-500";
            headline = canPromote
              ? (isSummitNext ? "✨ Championship Qualifier Unlocked!" : "🏆 Stage Qualifier Test Unlocked!")
              : "👑 Grandmaster Qualifier Unlocked!";
            subline = canPromote
              ? `Awesome ${accuracyPct}% in Practice! Ready for the ${nextLimitClock} Keyboard Qualifier Test?`
              : `Incredible ${accuracyPct}% at Preparatory • Advanced! Ready for the ${nextLimitClock} Grandmaster Qualifier?`;
            coachTip = `In the Qualifier Test, type your answers (no options) and score 80%+ within ${nextLimitClock}!`;
            buddyPose = "cheer";
            buddyQuote = pickDialogue("practice_unlocked", { acc: accuracyPct });
            sfxPromoteFanfare();
            if (typeof window.confetti === "function") window.confetti({ particleCount: 75, spread: 70, origin: { y: 0.6 } });
          } else {
            outcome = "practice_steady";
            bonusStars = 6;
            if (!hasClearedPrev && canGoPrev && accuracyPct < 50) {
              const prevTier = TIER_LADDER[tierIdx - 1];
              opState.stage = prevTier.stage;
              opState.level = prevTier.level;
              opState.qualifierUnlocked = false;
              headline = `Stepping to ${STAGES[prevTier.stage].name} • ${LEVELS.find(l => l.id === prevTier.level).label}`;
              subline = `Let's build rock-solid confidence at this level first, then climb straight back up!`;
              coachTip = `Score 70%+ in untimed Practice to unlock the Qualifier Test.`;
            } else {
              headline = "Great Practice Session!";
              subline = `You scored ${accuracyPct}% (${rawCorrect}/20). Hit 70%+ to unlock the Level Qualifier Test!`;
              coachTip = `You stayed on the same level (${STAGES[opState.stage].name} • ${LEVELS.find(l => l.id === opState.level).label}) with no time pressure.`;
              if (canGoPrev) showOptionalPrevBtn = true;
            }
            buddyPose = "encourage";
            buddyQuote = pickDialogue("practice_keep_going");
          }
        }

        appData.profile.stars += bonusStars;
        const newSessRec = { date: nowISO, opId: arena.opId, mode: arena.testMode, stage: arena.stage, level: arena.level, rawCorrect, accuracy: accuracyPct, totalSec: totalSolveSec, outcome };
        appData.history.unshift(newSessRec);
        appData.history = appData.history.slice(0, 24);
        pendingNewSession = newSessRec;
        saveCache(true);

        // Populate Summary UI
        const buddy = BUDDIES[appData.profile.buddyId] || BUDDIES.pip;
        el.summaryBanner.className = bannerClass;
        el.summaryBadge.textContent = `${op.title} (${op.symbol}) • ${arena.testMode === "qualifier" ? "Qualifier Test" : "Practice Test"}`;
        el.summaryHeadline.textContent = headline;
        el.summarySubline.textContent = subline;
        el.summaryBuddyName.textContent = `${buddy.shortName} says:`;
        applyBuddySprite(el.summaryBuddySprite, buddyPose, buddyPose === "cheer" ? "anim-cheer" : "anim-encourage");
        el.summaryBuddyQuote.textContent = buddyQuote;
        el.summaryCoachTip.textContent = coachTip;

        el.metricAccuracy.textContent = `${accuracyPct}%`;
        el.metricRawScore.textContent = `${rawCorrect} / 20 right`;
        el.metricTotalTime.textContent = formatClock(totalSolveSec);
        el.metricAvgTime.textContent = `Avg ${avgSec}s / Q`;
        el.metricBestStreak.textContent = String(bestStreak);
        el.metricStarsEarned.textContent = `+${bonusStars + rawCorrect} ★`;
        el.metricModeLabel.textContent = arena.testMode === "qualifier" ? `Qualifier (${activeLimitClock})` : "Practice (Untimed)";

        // Build Action Buttons dynamically
        const btns = [];
        if (opState.qualifierUnlocked) {
          const sumLimitClock = formatClock(getQualifierLimitSec(opState.stage, opState.level));
          const isSumSummit = isSummitVibeSession(opState.stage, opState.level, "qualifier");
          btns.push(`
            <button type="button" data-sum-action="qualifier" class="btn-3d py-3.5 px-5 rounded-2xl ${isSumSummit ? "bg-gradient-to-r from-violet-600 via-indigo-600 to-amber-500 border-b-4 border-indigo-900" : "bg-gradient-to-r from-emerald-400 to-teal-500 border-b-4 border-teal-700"} text-white font-display font-bold text-base sm:text-lg shadow-md flex items-center justify-center gap-2">
              <span>${isSumSummit ? "👑" : "🏆"} Start ${sumLimitClock} Qualifier Test</span>
            </button>
          `);
        } else {
          btns.push(`
            <button type="button" data-sum-action="practice" class="btn-3d py-3.5 px-5 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-white font-display font-bold text-base sm:text-lg border-b-4 border-orange-700 shadow-md flex items-center justify-center gap-2">
              <span>Continue Same Level (Practice)</span>
            </button>
          `);
        }

        btns.push(`
          <button type="button" data-sum-action="home" class="btn-3d py-3.5 px-5 rounded-2xl bg-white text-[#241E38] font-display font-bold text-base sm:text-lg border-2 border-amber-300 shadow-[0_4px_0_#FCD34D] flex items-center justify-center gap-2">
            <span>Back to Homepage</span>
          </button>
        `);

        if (showOptionalPrevBtn) {
          const prevTier = TIER_LADDER[getTierIndex(opState.stage, opState.level) - 1];
          btns.push(`
            <button type="button" data-sum-action="prev_level" class="btn-3d sm:col-span-2 py-2.5 px-4 rounded-2xl bg-slate-50 text-[#5C5574] hover:text-[#241E38] font-display font-bold text-sm border-2 border-slate-200 flex items-center justify-center gap-2">
              <span>Optional: Move to Previous Level (${STAGES[prevTier.stage].name} • ${LEVELS.find(l => l.id === prevTier.level).label})</span>
            </button>
          `);
        }

        el.summaryActionsGrid.innerHTML = btns.join("");
        el.summaryActionsGrid.querySelectorAll("[data-sum-action]").forEach(btn => {
          btn.addEventListener("click", () => {
            const act = btn.dataset.sumAction;
            if (act === "qualifier") startArenaSession(arena.opId, "qualifier");
            else if (act === "practice") startArenaSession(arena.opId, "practice");
            else if (act === "prev_level") {
              const curIdx = getTierIndex(opState.stage, opState.level);
              if (curIdx > 0) {
                const prev = TIER_LADDER[curIdx - 1];
                opState.stage = prev.stage;
                opState.level = prev.level;
                opState.qualifierUnlocked = false;
                saveCache();
                startArenaSession(arena.opId, "practice");
              }
            } else {
              sfxPop(); renderHome(); showView("home");
            }
          });
        });

        renderHeader();
        showView("summary");
      }

      // ============================================================
      // 13. PHONE-PERFECT 3x4 KEYPAD + FULL KEYBOARD SUPPORT
      // ============================================================
      function updateInputModeUI() {
        const useKeypad = arena.testMode === "qualifier" || appData.profile.inputMode === "keypad";
        el.arenaChoicesWrap.classList.toggle("hidden", useKeypad);
        el.arenaKeypadWrap.classList.toggle("hidden", !useKeypad);
        el.arenaKeypadWrap.classList.toggle("flex", useKeypad);

        el.modeChoicesBtn.className = !useKeypad
          ? "px-3 py-1.5 rounded-xl bg-amber-400 text-white transition-colors"
          : "px-3 py-1.5 rounded-xl text-[#5C5574] transition-colors";
        el.modeKeypadBtn.className = useKeypad
          ? "px-3 py-1.5 rounded-xl bg-amber-400 text-white transition-colors"
          : "px-3 py-1.5 rounded-xl text-[#5C5574] transition-colors";
      }

      function initKeypad() {
        // Clean 3x4 phone-friendly calculator layout: 1-9, C, 0, 00/Clear
        const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "⌫"];
        el.keypadGrid.innerHTML = keys.map(k => {
          const isSpecial = k === "C" || k === "⌫";
          const cls = isSpecial
            ? "btn-3d py-3 sm:py-3.5 rounded-2xl bg-amber-50 border-2 border-amber-200 shadow-[0_3px_0_#FDE68A] font-display font-bold text-xl sm:text-2xl text-amber-900"
            : "btn-3d py-3 sm:py-3.5 rounded-2xl bg-white border-2 border-amber-200 shadow-[0_3px_0_#FDE68A] font-display font-bold text-2xl sm:text-3xl text-[#241E38]";
          return `<button type="button" data-key="${k}" class="${cls}">${k}</button>`;
        }).join("");

        el.keypadGrid.querySelectorAll("[data-key]").forEach(btn => {
          btn.addEventListener("click", () => handleKeypadInput(btn.dataset.key));
        });

        el.keypadBackspaceBtn.addEventListener("click", () => handleKeypadInput("⌫"));
        el.keypadSubmitBtn.addEventListener("click", submitKeypadAnswer);
      }

      function handleKeypadInput(k) {
        if (arena.answered || arena.manualPaused || arena.timedOut) return;
        sfxPop();
        if (k === "C") arena.keypadVal = "";
        else if (k === "⌫") arena.keypadVal = arena.keypadVal.slice(0, -1);
        else if (arena.keypadVal.length < 6) arena.keypadVal += k;
        el.keypadInput.value = arena.keypadVal;
      }

      function submitKeypadAnswer() {
        if (arena.answered || arena.manualPaused || arena.timedOut || arena.keypadVal === "") return;
        const rect = el.keypadSubmitBtn.getBoundingClientRect();
        submitAnswer(Number(arena.keypadVal), null, rect.left + rect.width / 2, rect.top);
      }

      // ============================================================
      // 14. BUDDY & PROGRESS MODALS
      // ============================================================
      let pendingBuddyId = "pip";
      function openBuddyModal() {
        sfxPop(); pendingBuddyId = appData.profile.buddyId;
        el.buddyNameInput.value = appData.profile.name;
        renderBuddyPickerCards();
        el.buddyModal.classList.remove("hidden"); el.buddyModal.classList.add("flex");
      }
      function closeBuddyModal() { el.buddyModal.classList.add("hidden"); el.buddyModal.classList.remove("flex"); }
      function renderBuddyPickerCards() {
        el.buddyCardsGrid.innerHTML = Object.values(BUDDIES).map(b => {
          const sel = b.id === pendingBuddyId;
          return `
            <button type="button" data-pick-buddy="${b.id}"
              class="btn-3d rounded-2xl border-2 p-2 flex flex-col items-center text-center ${
                sel ? "bg-amber-100 border-orange-500 shadow-[0_4px_0_#EA580C]" : "bg-white border-amber-200 shadow-[0_3px_0_#FDE68A]"
              }">
              <div class="buddy-sprite ${sel ? "pose-cheer anim-cheer" : "pose-wave"} w-16 h-16 sm:w-20 sm:h-20 rounded-xl mb-1" style="background-image: url('${b.sprite}');"></div>
              <div class="font-display font-bold text-xs sm:text-sm text-[#241E38] leading-tight">${b.shortName}</div>
              <div class="text-[10px] font-extrabold text-[#5C5574]">${b.tagline}</div>
            </button>
          `;
        }).join("");
        el.buddyCardsGrid.querySelectorAll("[data-pick-buddy]").forEach(btn => {
          btn.addEventListener("click", () => { pendingBuddyId = btn.dataset.pickBuddy; sfxPop(); renderBuddyPickerCards(); });
        });
      }

      let resetArmed = false;
      function openHistoryModal() {
        sfxPop(); resetArmed = false;
        el.resetCacheBtn.textContent = "Reset All & Re-run Onboarding";
        el.historyOpsGrid.innerHTML = OPERATIONS.map(op => {
          const st = appData.ops[op.id];
          return `
            <div class="rounded-2xl bg-white border-2 ${op.theme.border} p-3 flex items-center justify-between gap-2">
              <div class="flex items-center gap-2.5 min-w-0">
                <div class="w-10 h-10 rounded-xl ${op.theme.badgeBg} text-white font-display font-bold text-xl flex items-center justify-center shrink-0">${op.symbol}</div>
                <div class="min-w-0">
                  <div class="font-display font-bold text-sm sm:text-base text-[#241E38] leading-tight">${op.title}</div>
                  <div class="text-xs font-extrabold ${op.theme.accentText} truncate">${STAGES[st.stage].name} • ${LEVELS.find(l => l.id === st.level).label}</div>
                  <div class="text-[10px] font-bold text-slate-400">Last: ${formatFriendlyDate(st.lastPlayed)}</div>
                </div>
              </div>
              <div class="text-right shrink-0">
                <div class="font-display font-bold text-sm sm:text-base text-[#241E38]">${st.qualifierUnlocked ? "🏆 Ready" : `${st.bestScorePct}%`}</div>
                <div class="text-[10px] font-extrabold text-[#5C5574]">${st.setsCompleted} tests</div>
              </div>
            </div>
          `;
        }).join("");

        el.historyLogList.innerHTML = appData.history.length === 0
          ? `<div class="rounded-2xl bg-white border border-amber-200 p-4 text-center text-xs font-bold text-[#5C5574]">No tests completed yet. Pick +, −, ×, or ÷ to start!</div>`
          : appData.history.map(item => {
              const op = OPERATIONS.find(o => o.id === item.opId) || OPERATIONS[0];
              const badge = item.outcome === "promoted"
                ? `<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black">PROMOTED</span>`
                : item.outcome === "qualifier_unlocked"
                  ? `<span class="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[10px] font-black">QUALIFIER READY</span>`
                  : `<span class="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-black">${item.mode === "qualifier" ? "QUALIFIER" : "PRACTICE"}</span>`;
              return `
                <div class="rounded-2xl bg-white border border-amber-200/80 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div class="flex items-center gap-1.5">
                    <span class="font-display font-bold text-base ${op.theme.accentText}">${op.symbol}</span>
                    <span class="font-extrabold text-[#241E38]">${STAGES[item.stage].name} ${LEVELS.find(l => l.id === item.level).label}</span>
                    ${badge}
                  </div>
                  <div class="flex items-center gap-2.5 font-bold text-[#5C5574]">
                    <span>${item.rawCorrect}/20 (${item.accuracy}%)</span>
                    <span>${formatClock(item.totalSec)}</span>
                    <span class="text-slate-400">${formatFriendlyDate(item.date)}</span>
                  </div>
                </div>
              `;
            }).join("");

        el.historyModal.classList.remove("hidden"); el.historyModal.classList.add("flex");
      }
      function closeHistoryModal() { el.historyModal.classList.add("hidden"); el.historyModal.classList.remove("flex"); }

      // ============================================================
      // 15. EVENT WIRING (Including Full Physical Keyboard Support!)
      // ============================================================
      el.obStageFoundational.addEventListener("click", () => { obState.stage = "foundational"; sfxSwitch(); renderOnboardingUI(); });
      el.obStagePreparatory.addEventListener("click", () => { obState.stage = "preparatory"; sfxSwitch(); renderOnboardingUI(); });
      el.obLevelBtns.forEach(btn => btn.addEventListener("click", () => { obState.level = btn.dataset.obLevel; sfxSwitch(); renderOnboardingUI(); }));
      el.completeOnboardBtn.addEventListener("click", () => {
        const cleaned = el.onboardNameInput.value.trim().slice(0, 16);
        appData.profile.name = cleaned || "Explorer";
        appData.profile.buddyId = obState.buddyId;
        appData.profile.onboardingDone = true;
        const chosenStage = ALLOW_SELF_ONBOARDING ? obState.stage : appFlags.default_stage;
        const chosenLevel = ALLOW_SELF_ONBOARDING ? obState.level : appFlags.default_level;
        OPERATIONS.forEach(op => { appData.ops[op.id] = makeDefaultOpState(chosenStage, chosenLevel); });
        saveCache(true);
        sfxPromoteFanfare();
        if (typeof window.confetti === "function") window.confetti({ particleCount: 70, spread: 70, origin: { y: 0.6 } });
        el.onboardingModal.classList.add("hidden"); el.onboardingModal.classList.remove("flex");
        renderHome();
        el.mascotSpeech.textContent = `Welcome, ${appData.profile.name}! Score 70%+ in Practice to unlock your first 2-minute Qualifier!`;
      });

      el.brandHomeBtn.addEventListener("click", () => { sfxPop(); renderHome(); showView("home"); });
      el.homeBuddyStage.addEventListener("click", () => {
        sfxPop();
        applyBuddySprite(el.homeBuddySprite, "cheer", "anim-cheer");
        el.mascotSpeech.textContent = pickDialogue("buddy_tap");
        setTimeout(() => applyBuddySprite(el.homeBuddySprite, "wave", "anim-breathe"), 1400);
      });
      el.arenaBuddyBox.addEventListener("click", () => { sfxPop(); setArenaBuddy("cheer", pickDialogue("buddy_tap")); });
      el.themeToggleBtn.addEventListener("click", () => {
        appData.profile.darkMode = !appData.profile.darkMode; saveCache(); applyTheme(); sfxPop();
      });
      el.soundToggleBtn.addEventListener("click", () => {
        appData.profile.soundOn = !appData.profile.soundOn; saveCache(); renderHeader(); if (appData.profile.soundOn) sfxPop();
      });

      el.exitArenaBtn.addEventListener("click", () => { sfxPop(); renderHome(); showView("home"); });
      el.manualPauseBtn.addEventListener("click", () => {
        if (!arena.active || arena.answered || arena.timedOut) return;
        sfxPop(); arena.manualPaused = true; pauseQuestionTimer("PAUSED");
        el.pauseOverlay.classList.remove("hidden"); el.pauseOverlay.classList.add("flex");
      });
      el.resumeArenaBtn.addEventListener("click", () => {
        sfxPop(); el.pauseOverlay.classList.add("hidden"); el.pauseOverlay.classList.remove("flex"); resumeQuestionTimer();
      });
      el.modeChoicesBtn.addEventListener("click", () => {
        if (arena.testMode === "qualifier") return;
        appData.profile.inputMode = "choices"; sfxPop(); saveCache(); updateInputModeUI();
      });
      el.modeKeypadBtn.addEventListener("click", () => {
        appData.profile.inputMode = "keypad"; sfxPop(); saveCache(); updateInputModeUI();
      });

      el.buddyBtn.addEventListener("click", openBuddyModal);
      el.closeBuddyBtn.addEventListener("click", closeBuddyModal);
      el.buddyModal.addEventListener("click", (e) => { if (e.target === el.buddyModal) closeBuddyModal(); });
      el.saveBuddyBtn.addEventListener("click", () => {
        appData.profile.name = el.buddyNameInput.value.trim().slice(0, 16) || "Explorer";
        appData.profile.buddyId = pendingBuddyId;
        sfxCorrectStreak(4); saveCache(); renderHeader();
        if (arena.active) {
          el.arenaBuddyTitle.textContent = BUDDIES[appData.profile.buddyId].name;
          setArenaBuddy("cheer", `Hi ${appData.profile.name}! Let's crush this!`);
        }
        closeBuddyModal();
      });

      el.historyBtn.addEventListener("click", openHistoryModal);
      el.closeHistoryBtn.addEventListener("click", closeHistoryModal);
      el.closeHistoryDoneBtn.addEventListener("click", closeHistoryModal);
      el.historyModal.addEventListener("click", (e) => { if (e.target === el.historyModal) closeHistoryModal(); });
      el.resetCacheBtn.addEventListener("click", () => {
        if (!resetArmed) { resetArmed = true; el.resetCacheBtn.textContent = "Click Again to Confirm Reset"; return; }
        appData = makeDefaultAppData(); saveCache(); closeHistoryModal(); renderHome(); showView("home"); openOnboarding();
      });

      // Full Physical Keyboard Support (Works reliably in Practice Keyboard AND Qualifier Test!)
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") { closeBuddyModal(); closeHistoryModal(); return; }
        if (!arena.active || arena.manualPaused || arena.answered || arena.timedOut) return;
        if (!el.buddyModal.classList.contains("hidden") || !el.historyModal.classList.contains("hidden") || !el.onboardingModal.classList.contains("hidden")) return;

        const useKeypad = arena.testMode === "qualifier" || appData.profile.inputMode === "keypad";
        if (!useKeypad && ["1", "2", "3", "4"].includes(e.key)) {
          e.preventDefault();
          const target = el.arenaChoicesWrap.querySelectorAll("[data-arena-choice]")[Number(e.key) - 1];
          if (target) target.click();
        } else if (useKeypad) {
          if (/^[0-9]$/.test(e.key)) {
            e.preventDefault();
            handleKeypadInput(e.key);
          } else if (e.key === "Backspace") {
            e.preventDefault();
            handleKeypadInput("⌫");
          } else if (e.key === "Delete" || e.key === "c" || e.key === "C") {
            e.preventDefault();
            handleKeypadInput("C");
          } else if (e.key === "Enter") {
            e.preventDefault();
            submitKeypadAnswer();
          }
        }
      });

      initKeypad();
      window.MM2Game = {
        applyFlags(flags) { applyFlags(flags); },
        getFlags() { return { ...appFlags }; },
        getCurrentStudent() { return { ...currentStudentAuth }; },
        toggleTheme() { appData.profile.darkMode = !appData.profile.darkMode; applyTheme(); saveCache(false); return appData.profile.darkMode; },
        setTheme(isDark) { appData.profile.darkMode = Boolean(isDark); applyTheme(); },
        hydrateStudent(token, student, flags) {
          const def = makeDefaultAppData();
          appData = {
            ...def,
            profile: {
              ...def.profile, name: student.profile?.name || student.name || "Explorer",
              buddyId: BUDDIES[student.profile?.buddyId] ? student.profile.buddyId : "pip",
              stars: Number(student.profile?.stars ?? student.totalStars ?? 0),
              dailyStreak: Number(student.profile?.dailyStreak || 0),
              lastActiveDay: student.profile?.lastActiveDate || null,
              soundOn: student.profile?.soundOn !== false,
              darkMode: Boolean(student.profile?.darkMode ?? flags?.default_dark_mode),
              inputMode: student.profile?.inputMode || "choices",
              onboardingDone: Boolean(student.profile?.onboardingDone)
            },
            ops: {
              add: { ...makeDefaultOpState(), ...(student.ops?.add || {}) },
              sub: { ...makeDefaultOpState(), ...(student.ops?.sub || {}) },
              mul: { ...makeDefaultOpState(), ...(student.ops?.mul || {}) },
              div: { ...makeDefaultOpState(), ...(student.ops?.div || {}) }
            },
            history: Array.isArray(student.history) ? student.history.slice(0, 24) : []
          };
          currentStudentAuth = { token, id: student.id, admNo: student.adm_no || student.admNo || "" };
          const admPill = document.getElementById("headerAdmPill");
          if (admPill) admPill.textContent = "#" + currentStudentAuth.admNo;
          const signOutBtn = document.getElementById("signOutBtn");
          if (signOutBtn) { signOutBtn.classList.remove("hidden"); signOutBtn.classList.add("flex"); }
          applyFlags(flags); applyTheme(); renderHome(); showView("home");
          if (el.mascotSpeech) el.mascotSpeech.textContent = pickDialogue("home_greeting");
          if (!appData.profile.onboardingDone) openOnboarding();
          if (window.lucide) lucide.createIcons();
        },
        clearSession() {
          clearTimeout(syncDebounceTimer);
          currentStudentAuth = { token: null, id: null, admNo: null };
          const signOutBtn = document.getElementById("signOutBtn");
          if (signOutBtn) { signOutBtn.classList.add("hidden"); signOutBtn.classList.remove("flex"); }
          const lbBtn = document.getElementById("leaderboardBtn");
          if (lbBtn) { lbBtn.classList.add("hidden"); lbBtn.classList.remove("flex"); }
        }
      };
    })();
