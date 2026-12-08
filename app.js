(() => {
  'use strict';

  const STORAGE_KEY = 'habit.v1';
  const DAYS_SHOWN = 5;
  const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  // "Ocean Sunset" palette
  const COLORS = [
    ['Midnight', '#041117'], ['Deep Sea', '#265d71'], ['Teal', '#429094'], ['Seafoam', '#a1d0be'],
    ['Sand', '#e6d8ab'], ['Marigold', '#e29f37'], ['Amber', '#bc6c27'], ['Rust', '#ad481e'],
    ['Brick', '#9f301f'], ['Wine', '#8f2d2c'],
  ];
  const DEFAULT_COLOR = COLORS[0][1];
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  // Any color not in the palette (e.g. from an older version) snaps to the closest palette color.
  const validColor = (c) => {
    if (typeof c !== 'string' || !/^#[0-9a-f]{6}$/i.test(c)) return DEFAULT_COLOR;
    c = c.toLowerCase();
    if (COLORS.some(([, p]) => p === c)) return c;
    const [r, g, b] = rgb(c);
    let best = DEFAULT_COLOR, bestD = Infinity;
    for (const [, p] of COLORS) {
      const [pr, pg, pb] = rgb(p);
      const d = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  };
  // Light colors are darkened when drawn as lines/rings on white so they stay visible.
  const accent = (hex) => {
    if (checkInk(hex) === '#ffffff') return hex;
    return '#' + rgb(hex).map((v) => Math.round(v * 0.62).toString(16).padStart(2, '0')).join('');
  };
  // Light colors get a dark check mark so it stays visible.
  const checkInk = (hex) => {
    const [r, g, b] = rgb(hex);
    return (0.299 * r + 0.587 * g + 0.114 * b) > 170 ? '#041117' : '#ffffff';
  };
  const CHECK_SVG = '<svg viewBox="0 0 16 16"><polyline points="3.5 8.5 6.5 11.5 12.5 4.5"/></svg>';

  const $ = (id) => document.getElementById(id);
  const els = {
    title: $('title'),
    days: $('days'),
    habits: $('habits'),
    empty: $('empty'),
    addBtn: $('addBtn'),
    menuBtn: $('menuBtn'),
    backdrop: $('backdrop'),
    sheet: $('sheet'),
    sheetBody: $('sheetBody'),
    importFile: $('importFile'),
  };

  // ---------- State ----------

  let state = load();
  let offset = 0; // how many days back the right-most column is from today

  function load() {
    try {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (data && Array.isArray(data.habits)) return data;
    } catch (_) { /* ignore */ }
    return { habits: [] };
  }

  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  // ---------- Dates ----------

  function startOfDay(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  function addDays(d, n) {
    const r = new Date(d);
    r.setDate(r.getDate() + n);
    return r;
  }

  function key(d) {
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
  }

  function visibleDates() {
    const end = addDays(startOfDay(new Date()), -offset);
    const out = [];
    for (let i = DAYS_SHOWN - 1; i >= 0; i--) out.push(addDays(end, -i));
    return out;
  }

  function streak(habit) {
    let d = startOfDay(new Date());
    // A streak isn't broken just because today isn't ticked yet.
    if (!habit.done[key(d)]) d = addDays(d, -1);
    let n = 0;
    while (habit.done[key(d)]) { n++; d = addDays(d, -1); }
    return n;
  }

  // ---------- Rendering ----------

  function escapeHtml(s) {
    return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function render() {
    const dates = visibleDates();
    const todayKey = key(new Date());

    els.days.innerHTML = dates.map((d) => `
      <div class="day${key(d) === todayKey ? ' today' : ''}">
        <span>${d.getDate()}</span><span>${WEEKDAYS[d.getDay()]}</span>
      </div>`).join('');

    els.habits.innerHTML = state.habits.map((h) => `
      <li class="habit" data-id="${h.id}" style="--c:${validColor(h.color)};--ck:${checkInk(validColor(h.color))}">
        <button class="habit-name" data-action="edit">${escapeHtml(h.name)}</button>
        <div class="checks">
          ${dates.map((d) => {
            const k = key(d);
            const on = !!h.done[k];
            return `<button class="check${on ? ' on' : ''}" data-action="toggle" data-day="${k}"
                      aria-label="${escapeHtml(h.name)} on ${k}" aria-pressed="${on}"><i>${CHECK_SVG}</i></button>`;
          }).join('')}
        </div>
      </li>`).join('');

    els.empty.hidden = state.habits.length > 0;
    if (currentTab === 'stats') renderStats();
  }

  // ---------- Sheet ----------

  let sheetCloseTimer = null;

  function openSheet(html, onMount) {
    clearTimeout(sheetCloseTimer);
    els.sheetBody.innerHTML = html;
    els.backdrop.hidden = false;
    els.sheet.hidden = false;
    // force layout so the transition runs
    void els.sheet.offsetHeight;
    els.backdrop.classList.add('show');
    els.sheet.classList.add('show');
    if (onMount) onMount(els.sheetBody);
  }

  function closeSheet() {
    els.backdrop.classList.remove('show');
    els.sheet.classList.remove('show');
    if (document.activeElement) document.activeElement.blur();
    sheetCloseTimer = setTimeout(() => {
      els.backdrop.hidden = true;
      els.sheet.hidden = true;
      els.sheetBody.innerHTML = '';
    }, 300);
  }

  els.backdrop.addEventListener('click', closeSheet);

  function nameSheet({ title, initial = '', color = DEFAULT_COLOR, confirm, onSave }) {
    let picked = validColor(color);
    openSheet(`
      <form id="nameForm" autocomplete="off">
        <div class="sheet-head">
          <button type="button" class="text-btn" data-close>Cancel</button>
          <h2>${title}</h2>
          <button type="submit" class="text-btn bold" id="saveBtn">${confirm}</button>
        </div>
        <input class="field" id="nameInput" maxlength="60" placeholder="e.g. Read 10 pages"
               enterkeyhint="done" autocapitalize="sentences">
        <p class="label">Color</p>
        <div class="swatches" role="radiogroup" aria-label="Color">
          ${COLORS.map(([n, c]) => `<button type="button" class="swatch${c === picked ? ' on' : ''}" role="radio"
              aria-checked="${c === picked}" aria-label="${n}" data-color="${c}" style="--c:${c}"></button>`).join('')}
        </div>
      </form>`, (root) => {
      const input = root.querySelector('#nameInput');
      const saveBtn = root.querySelector('#saveBtn');
      input.value = initial;
      const sync = () => { saveBtn.disabled = !input.value.trim(); };
      sync();
      input.addEventListener('input', sync);
      root.querySelector('[data-close]').addEventListener('click', closeSheet);
      root.querySelector('.swatches').addEventListener('click', (e) => {
        const sw = e.target.closest('.swatch');
        if (!sw) return;
        picked = sw.dataset.color;
        root.querySelectorAll('.swatch').forEach((b) => {
          const on = b === sw;
          b.classList.toggle('on', on);
          b.setAttribute('aria-checked', on);
        });
      });
      root.querySelector('#nameForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const name = input.value.trim();
        if (!name) return;
        onSave(name, picked);
        closeSheet();
      });
      input.focus();
    });
  }

  function addHabit() {
    nameSheet({
      title: 'New Habit',
      confirm: 'Add',
      onSave(name, color) {
        state.habits.push({ id: uid(), name, color, created: key(new Date()), done: {} });
        save();
        render();
      },
    });
  }

  function editHabit(id) {
    const habit = state.habits.find((h) => h.id === id);
    if (!habit) return;
    const idx = state.habits.indexOf(habit);
    const total = Object.keys(habit.done).length;
    const s = streak(habit);

    openSheet(`
      <h2>${escapeHtml(habit.name)}</h2>
      <button class="list-btn" data-do="stats">View analytics <small>›</small></button>
      <button class="list-btn" data-do="rename">Name &amp; color <span class="dot" style="--c:${validColor(habit.color)}"></span></button>
      <div class="row-actions">
        <button class="list-btn" data-do="up" ${idx === 0 ? 'disabled style="opacity:.4"' : ''}>Move up</button>
        <button class="list-btn" data-do="down" ${idx === state.habits.length - 1 ? 'disabled style="opacity:.4"' : ''}>Move down</button>
      </div>
      <p class="stats">Current streak: ${s} day${s === 1 ? '' : 's'}<br>Completed ${total} time${total === 1 ? '' : 's'} in total</p>
      <button class="list-btn danger" data-do="delete" style="margin-top:12px">Delete habit</button>
      <button class="list-btn" data-do="close" style="justify-content:center;font-weight:600">Done</button>
    `, (root) => {
      root.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-do]');
        if (!btn || btn.disabled) return;
        const action = btn.dataset.do;
        if (action === 'close') return closeSheet();
        if (action === 'stats') { closeSheet(); return showTab('stats', id); }
        if (action === 'rename') {
          return nameSheet({
            title: 'Edit Habit',
            initial: habit.name,
            color: habit.color,
            confirm: 'Save',
            onSave(name, color) { habit.name = name; habit.color = color; save(); render(); },
          });
        }
        if (action === 'up' || action === 'down') {
          const to = action === 'up' ? idx - 1 : idx + 1;
          state.habits.splice(idx, 1);
          state.habits.splice(to, 0, habit);
          save();
          render();
          return editHabit(id);
        }
        if (action === 'delete') {
          if (confirm(`Delete "${habit.name}" and all of its history?`)) {
            state.habits = state.habits.filter((h) => h.id !== id);
            save();
            render();
            closeSheet();
          }
        }
      });
    });
  }

  function openMenu() {
    openSheet(`
      <h2>Habit</h2>
      ${offset > 0 ? '<button class="list-btn" data-do="today">Jump to today</button>' : ''}
      <button class="list-btn" data-do="export">Export backup <small>.json</small></button>
      <button class="list-btn" data-do="import">Import backup</button>
      <button class="list-btn danger" data-do="reset">Delete all data</button>
      <p class="stats">Tip: swipe right on the list to look at earlier days. Tap a habit's name to rename, reorder or delete it.<br><br>Version 6</p>
      <button class="list-btn" data-do="close" style="justify-content:center;font-weight:600;margin-top:12px">Done</button>
    `, (root) => {
      root.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-do]');
        if (!btn) return;
        switch (btn.dataset.do) {
          case 'close': closeSheet(); break;
          case 'today': offset = 0; render(); closeSheet(); break;
          case 'export': exportData(); break;
          case 'import': els.importFile.click(); break;
          case 'reset':
            if (confirm('Delete all habits and history? This cannot be undone.')) {
              state = { habits: [] };
              save();
              render();
              closeSheet();
            }
            break;
        }
      });
    });
  }

  // ---------- Backup ----------

  async function exportData() {
    const json = JSON.stringify(state, null, 2);
    const filename = `habit-backup-${key(new Date())}.json`;
    const file = new File([json], filename, { type: 'application/json' });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Habit backup' });
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  els.importFile.addEventListener('change', async () => {
    const file = els.importFile.files[0];
    els.importFile.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!data || !Array.isArray(data.habits)) throw new Error('bad file');
      data.habits = data.habits
        .filter((h) => h && typeof h.name === 'string')
        .map((h) => ({ id: h.id || uid(), name: h.name, color: validColor(h.color), created: h.created, done: h.done && typeof h.done === 'object' ? h.done : {} }));
      if (!confirm(`Replace your current habits with ${data.habits.length} habit(s) from this backup?`)) return;
      state = data;
      save();
      render();
      closeSheet();
    } catch (_) {
      alert("That file doesn't look like a Habit backup.");
    }
  });

  // ---------- Analytics ----------

  const statsEls = { view: $('statsView'), habitsView: $('habitsView'), body: $('stats') };
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const CAL_DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
  // Habit strength: an exponentially weighted average of completions with a 14-day half-life.
  const DECAY = Math.pow(0.5, 1 / 14);
  const DAY_MS = 86400000;

  let currentTab = 'habits';
  let statsHabitId = null;
  let statsRange = 'month';
  let calMonth = null; // first day of the month shown in the history calendar

  const parseKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
  const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAY_MS);

  function habitStart(habit) {
    const keys = Object.keys(habit.done).sort();
    let start = habit.created ? parseKey(habit.created) : null;
    if (keys.length && (!start || keys[0] < key(start))) start = parseKey(keys[0]);
    return start || startOfDay(new Date());
  }

  // Returns { start, scores } where scores[i] is the strength (0..1) at start + i days, up to today.
  function strengthSeries(habit) {
    const start = habitStart(habit);
    const today = startOfDay(new Date());
    const n = daysBetween(start, today);
    const scores = [];
    let s = 0;
    for (let i = 0; i <= n; i++) {
      const d = addDays(start, i);
      const done = !!habit.done[key(d)];
      // An unticked "today" isn't a miss yet.
      if (i === n && !done) { scores.push(s); break; }
      s = s * DECAY + (done ? 1 - DECAY : 0);
      scores.push(s);
    }
    return { start, scores };
  }

  function scoreAt(series, daysAgo) {
    const i = series.scores.length - 1 - daysAgo;
    return i >= 0 ? series.scores[i] : 0;
  }

  function bestStreak(habit) {
    const keys = Object.keys(habit.done).sort();
    let best = 0, run = 0, prev = null;
    for (const k of keys) {
      const d = parseKey(k);
      run = prev && daysBetween(prev, d) === 1 ? run + 1 : 1;
      best = Math.max(best, run);
      prev = d;
    }
    return best;
  }

  const pct = (x) => Math.round(x * 100);
  const signed = (x) => (x > 0 ? '+' : x < 0 ? '−' : '±') + Math.abs(x) + '%';
  const ddmm = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;

  function chartSvg(habit, series) {
    const color = validColor(habit.color);
    const W = 340, H = 190, L = 30, R = 12, T = 12, B = 28;
    const today = startOfDay(new Date());
    const range = statsRange === 'month' ? 30 : 360;
    const count = statsRange === 'month' ? 11 : 13;
    // Don't plot the time before the habit existed (but always show at least a week).
    const span = Math.max(6, Math.min(range, series.scores.length - 1));
    const pts = [];
    for (let i = count - 1; i >= 0; i--) {
      const ago = Math.round((span * i) / (count - 1));
      if (pts.length && pts[pts.length - 1].ago === ago) continue;
      pts.push({ ago, v: scoreAt(series, ago) });
    }
    const maxAgo = pts[0].ago || 1;
    const x = (ago) => L + (W - L - R) * (1 - ago / maxAgo);
    const y = (v) => T + (H - T - B) * (1 - v);

    let g = '';
    for (const v of [0, 0.2, 0.4, 0.6, 0.8, 1]) {
      g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/>`;
      g += `<text x="${L - 6}" y="${y(v) + 3.5}" text-anchor="end" class="axis">${pct(v)}</text>`;
    }
    const labelIdx = [0, Math.round((pts.length - 1) / 3), Math.round(2 * (pts.length - 1) / 3), pts.length - 1];
    for (const i of new Set(labelIdx)) {
      const p = pts[i];
      g += `<text x="${x(p.ago)}" y="${H - 8}" text-anchor="middle" class="axis">${ddmm(addDays(today, -p.ago))}</text>`;
    }
    const line = pts.map((p) => `${x(p.ago).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
    const dots = pts.map((p) => `<circle cx="${x(p.ago).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="4"/>`).join('');
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" style="--c:${accent(color)}">${g}
      <polyline points="${line}" class="line"/><g class="pts">${dots}</g></svg>`;
  }

  function calendarHtml(habit) {
    const color = validColor(habit.color);
    const today = startOfDay(new Date());
    const first = calMonth;
    const lead = (first.getDay() + 6) % 7; // Monday-first
    const daysIn = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    let cells = '';
    for (let i = 0; i < lead; i++) cells += '<span></span>';
    for (let d = 1; d <= daysIn; d++) {
      const date = new Date(first.getFullYear(), first.getMonth(), d);
      const k = key(date);
      const cls = ['cal-day'];
      if (habit.done[k]) cls.push('on');
      if (date > today) cls.push('future');
      if (k === key(today)) cls.push('today');
      cells += `<button class="${cls.join(' ')}" data-day="${k}" ${date > today ? 'disabled' : ''}>${d}</button>`;
    }
    const atCurrent = first.getFullYear() === today.getFullYear() && first.getMonth() === today.getMonth();
    return `
      <div class="cal" style="--c:${accent(color)}">
        <div class="cal-head">
          <button class="cal-nav" data-cal="-1" aria-label="Previous month">‹</button>
          <span>${MONTHS[first.getMonth()]} ${first.getFullYear()}</span>
          <button class="cal-nav" data-cal="1" aria-label="Next month" ${atCurrent ? 'disabled' : ''}>›</button>
        </div>
        <div class="cal-grid">
          ${CAL_DAYS.map((d) => `<span class="cal-wd">${d}</span>`).join('')}
          ${cells}
        </div>
      </div>`;
  }

  function renderStats() {
    if (!state.habits.length) {
      statsEls.body.innerHTML = '<div class="empty"><p>No analytics yet.<br>Add a habit to start tracking</p></div>';
      return;
    }
    let habit = state.habits.find((h) => h.id === statsHabitId) || state.habits[0];
    statsHabitId = habit.id;
    if (!calMonth) { const t = new Date(); calMonth = new Date(t.getFullYear(), t.getMonth(), 1); }

    const color = validColor(habit.color);
    const series = strengthSeries(habit);
    const now = scoreAt(series, 0);
    const monthDelta = pct(now) - pct(scoreAt(series, 30));
    const yearDelta = pct(now) - pct(scoreAt(series, 365));
    const total = Object.keys(habit.done).length;
    const cur = streak(habit);
    const best = bestStreak(habit);

    statsEls.body.innerHTML = `
      <div class="chips">
        ${state.habits.map((h) => `<button class="chip${h.id === habit.id ? ' on' : ''}" data-habit="${h.id}"
            style="--c:${validColor(h.color)}"><i></i>${escapeHtml(h.name)}</button>`).join('')}
      </div>

      <section class="hero" style="--c:${color};--ck:${checkInk(color)}">
        <h2>${escapeHtml(habit.name)}</h2>
        <div class="hero-stats">
          <div><small>STREAK</small><b>${cur}</b></div>
          <div><small>BEST</small><b>${best}</b></div>
          <div><small>TOTAL</small><b>${total}</b></div>
        </div>
      </section>

      <section class="block">
        <p class="eyebrow">OVERVIEW</p>
        <div class="overview">
          <div class="big">${pct(now)}%</div>
          <div class="deltas"><span>Month ${signed(monthDelta)}</span><span>Year ${signed(yearDelta)}</span></div>
        </div>
      </section>

      <section class="block">
        <div class="block-head">
          <p class="eyebrow">HABIT STRENGTH</p>
          <div class="seg" style="--c:${color};--a:${accent(color)};--ck:${checkInk(color)}">
            <button data-range="month" class="${statsRange === 'month' ? 'on' : ''}">Month</button>
            <button data-range="year" class="${statsRange === 'year' ? 'on' : ''}">Year</button>
          </div>
        </div>
        ${chartSvg(habit, series)}
      </section>

      <section class="block">
        <p class="eyebrow">HISTORY</p>
        ${calendarHtml(habit)}
      </section>`;

    const chip = statsEls.body.querySelector('.chip.on');
    if (chip) chip.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  statsEls.body.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t || t.disabled) return;
    if (t.dataset.habit) { statsHabitId = t.dataset.habit; return renderStats(); }
    if (t.dataset.range) { statsRange = t.dataset.range; return renderStats(); }
    if (t.dataset.cal) {
      calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + Number(t.dataset.cal), 1);
      return renderStats();
    }
    if (t.dataset.day) {
      const habit = state.habits.find((h) => h.id === statsHabitId);
      if (!habit) return;
      if (habit.done[t.dataset.day]) delete habit.done[t.dataset.day];
      else habit.done[t.dataset.day] = true;
      save();
      render();
    }
  });

  function showTab(tab, habitId) {
    currentTab = tab;
    if (habitId) { statsHabitId = habitId; calMonth = null; }
    statsEls.habitsView.hidden = tab !== 'habits';
    statsEls.view.hidden = tab !== 'stats';
    document.querySelectorAll('.tab').forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on);
    });
    window.scrollTo(0, 0);
    render();
  }

  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));

  // ---------- Interaction ----------

  els.addBtn.addEventListener('click', addHabit);
  els.menuBtn.addEventListener('click', openMenu);
  els.title.addEventListener('click', () => { if (offset) { offset = 0; render(); } });

  els.habits.addEventListener('click', (e) => {
    if (swiped) return;
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const id = btn.closest('.habit').dataset.id;
    if (btn.dataset.action === 'edit') return editHabit(id);
    if (btn.dataset.action === 'toggle') {
      const habit = state.habits.find((h) => h.id === id);
      const day = btn.dataset.day;
      if (habit.done[day]) delete habit.done[day];
      else habit.done[day] = true;
      save();
      const on = !!habit.done[day];
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', on);
    }
  });

  // Horizontal swipe to move through past days (right = earlier, left = later).
  let touchStart = null;
  let swiped = false;
  const main = document.querySelector('.content');

  main.addEventListener('touchstart', (e) => {
    const t = e.touches[0];
    touchStart = { x: t.clientX, y: t.clientY };
    swiped = false;
  }, { passive: true });

  main.addEventListener('touchend', (e) => {
    if (!touchStart) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStart.x;
    const dy = t.clientY - touchStart.y;
    touchStart = null;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    swiped = true;
    setTimeout(() => { swiped = false; }, 350);
    if (dx > 0) offset += DAYS_SHOWN;
    else offset = Math.max(0, offset - DAYS_SHOWN);
    render();
  }, { passive: true });

  // Keep "today" correct when the app is reopened or left open past midnight.
  let lastDay = key(new Date());
  function checkDayChange() {
    const now = key(new Date());
    if (now !== lastDay) { lastDay = now; offset = 0; render(); }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkDayChange(); });
  setInterval(checkDayChange, 60 * 1000);

  render();

  // Offline support
  // Always pick up new versions: check on launch and whenever the app comes back to the
  // foreground, and reload once a new version has taken over.
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      reloading = true;
      location.reload();
    });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) reg.update().catch(() => {});
      });
    }).catch(() => {});
  }
})();
