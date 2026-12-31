/**
 * DailyFlow — Presentation Layer / UI Controller (PRD Bagian 9 & 11)
 * Semua perubahan data tetap melewati DailyFlow.API agar Business Rules berlaku.
 */
(() => {
  const C = DailyFlow.Config;
  const U = DailyFlow.Utils;
  const DB = DailyFlow.DB;
  const Auth = DailyFlow.Auth;
  const API = DailyFlow.API;
  const Conflicts = DailyFlow.Conflicts;
  const Reminders = DailyFlow.Reminders;
  const Analytics = DailyFlow.Analytics;
  const Calendar = DailyFlow.Calendar;

  const state = {
    user: null,
    authMode: 'login',
    page: 'dashboard',
    calendarView: 'daily',
    calendarAnchor: new Date(),
    filters: { query: '', status: 'all', priority: 'all', category: 'all', date: '' },
    modal: null
  };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const esc = U.escapeHtml;

  /* ============================================================
     TOAST & UTILITIES
     ============================================================ */
  function toast(message, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    $('#toast-root').appendChild(el);
    setTimeout(() => el.remove(), 3800);
  }

  function closeModal() {
    state.modal = null;
    $('#modal-root').classList.add('hidden');
    $('#modal-root').innerHTML = '';
  }

  function openModal(html) {
    $('#modal-root').innerHTML = html;
    $('#modal-root').classList.remove('hidden');
  }

  function setAuthError(message) {
    const el = $('#auth-error');
    if (!message) { el.classList.add('hidden'); el.textContent = ''; }
    else { el.classList.remove('hidden'); el.textContent = message; }
  }

  function setAuthMode(mode) {
    state.authMode = mode;
    $$('.auth-tab').forEach((t) => t.classList.toggle('active', t.dataset.authTab === mode));
    $('#auth-name-group').classList.toggle('hidden', mode !== 'register');
    $('#auth-title').textContent = mode === 'login' ? 'Selamat datang kembali' : 'Buat akun baru';
    $('#auth-subtitle').textContent = mode === 'login'
      ? 'Masuk untuk mengelola jadwal harian Anda.'
      : 'Mulai atur aktivitas harian secara terstruktur.';
    $('#auth-submit').textContent = mode === 'login' ? 'Masuk ke DailyFlow' : 'Daftar & Mulai';
    $('#auth-password').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
    setAuthError('');
  }

  /* ============================================================
     DEMO DATA (untuk evaluasi cepat sesuai PRD)
     ============================================================ */
  async function loginDemo() {
    const email = 'demo@dailyflow.app';
    const db = DB.load();
    if (!db.users.some((u) => u.email === email)) {
      await Auth.register({ name: 'Daily Planner User', email, password: 'demo1234' });
    } else {
      await Auth.login({ email, password: 'demo1234' });
    }
    const user = Auth.currentUser();
    const existing = API.listSchedules(user.id);
    if (!existing.length) seedDemoSchedules(user.id);
    enterApp();
    toast('Akun demo siap digunakan. Contoh jadwal & konflik sudah tersedia.', 'success');
  }

  function seedDemoSchedules(userId) {
    const now = new Date();
    const at = (offsetMin, durationMin) => ({
      startAt: U.addMinutes(now, offsetMin).toISOString(),
      endAt: U.addMinutes(now, offsetMin + durationMin).toISOString()
    });
    const yesterday = U.addDays(U.startOfDay(now), -1);
    const dayAt = (date, h, m, durationMin) => {
      const start = new Date(date);
      start.setHours(h, m, 0, 0);
      return { startAt: start.toISOString(), endAt: U.addMinutes(start, durationMin).toISOString() };
    };
    const tomorrow = U.addDays(U.startOfDay(now), 1);

    const demo = [
      { title: 'Meeting with Team', description: 'Sinkronisasi progres sprint mingguan', ...at(60, 60),
        category: 'Meeting', priority: 'High', status: 'Upcoming', location: 'Ruang Meeting A', reminderMinutes: 15 },
      { title: 'Belajar Sistem Terdistribusi', description: 'Bab 3: Konsistensi & replikasi', ...at(90, 90),
        category: 'Study', priority: 'Medium', status: 'Upcoming', location: 'Perpustakaan', reminderMinutes: 10 },
      { title: 'Olahraga Pagi / Sore', description: 'Lari 5 km', ...at(200, 60),
        category: 'Exercise', priority: 'Medium', status: 'Upcoming', location: 'Taman Kota', reminderMinutes: 30 },
      { title: 'Review Proyek DailyFlow', description: 'Cek konflik & prioritas tugas', ...at(290, 60),
        category: 'Work', priority: 'Urgent', status: 'Upcoming', location: 'Remote', reminderMinutes: 15 },
      { title: 'Kuliah Arsitektur Perangkat Lunak', ...dayAt(tomorrow, 9, 0, 120),
        category: 'Study', priority: 'High', status: 'Upcoming', location: 'Gedung B', reminderMinutes: 30 },
      { title: 'Konsultasi Klien', ...dayAt(tomorrow, 14, 0, 60),
        category: 'Meeting', priority: 'High', status: 'Upcoming', location: 'Online', reminderMinutes: 15 },
      { title: 'Selesaikan Laporan Mingguan', ...dayAt(yesterday, 9, 0, 90),
        category: 'Work', priority: 'High', status: 'Completed', location: 'Kantor', reminderMinutes: null },
      { title: 'Baca Buku Produktivitas', ...dayAt(yesterday, 15, 0, 60),
        category: 'Personal', priority: 'Low', status: 'Completed', location: 'Rumah', reminderMinutes: null },
      { title: 'Ibadah & Refleksi', ...dayAt(yesterday, 17, 0, 45),
        category: 'Worship', priority: 'Low', status: 'Missed', location: 'Rumah', reminderMinutes: null }
    ];
    demo.forEach((item) => API.saveSchedule(userId, item, { allowConflict: true }));
  }

  /* ============================================================
     APP BOOTSTRAP
     ============================================================ */
  function init() {
    bindStaticEvents();
    const user = Auth.currentUser();
    if (user) {
      state.user = user;
      enterApp();
    } else {
      showAuth();
    }
  }

  function showAuth() {
    $('#auth-view').classList.remove('hidden');
    $('#app-view').classList.add('hidden');
    Reminders.stop();
  }

  function enterApp() {
    state.user = Auth.currentUser();
    if (!state.user) return showAuth();
    U.setTimezone(state.user.timezone);
    $('#auth-view').classList.add('hidden');
    $('#app-view').classList.remove('hidden');
    $('#user-name').textContent = state.user.name;
    $('#user-email').textContent = state.user.email;
    $('#user-avatar').textContent = state.user.name.charAt(0).toUpperCase();

    Reminders.start(() => {
      if (state.user) {
        updateNotificationBadges();
        if (state.page === 'dashboard' || state.page === 'notifications' || state.page === 'schedule') {
          renderPage();
        }
      }
    });
    updateNotificationBadges();
    updatePermissionHint();
    render();
    updateClock();
    setInterval(updateClock, 1000);
  }

  function updateClock() {
    const el = $('#live-clock');
    if (!el) return;
    const now = new Date();
    el.textContent = `${U.formatDate(now)} · ${U.formatTime(now, state.user ? state.user.timezone : null)}`;
  }

  function updateNotificationBadges() {
    if (!state.user) return;
    const count = API.getNotifications(state.user.id).filter((n) => !n.isRead).length;
    [$('#nav-notif-badge'), $('#top-notif-badge')].forEach((el) => {
      el.textContent = count > 9 ? '9+' : String(count);
      el.classList.toggle('hidden', count === 0);
    });
  }

  function updatePermissionHint() {
    const btn = $('#btn-request-permission');
    const settings = DB.getSettings();
    if (settings.browserNotifications === false) return btn.classList.add('hidden');
    btn.classList.toggle('hidden', Reminders.permissionStatus() === 'granted' || Reminders.permissionStatus() === 'unsupported');
  }

  function navigate(page) {
    state.page = page;
    closeMobileSidebar();
    render();
  }

  function render() {
    const titles = {
      dashboard: 'Dashboard', schedule: 'My Schedule', calendar: 'Calendar',
      notifications: 'Notifications', analytics: 'Analytics', settings: 'Settings'
    };
    $('#page-title').textContent = titles[state.page] || 'Dashboard';
    $$('.nav-item').forEach((item) => item.classList.toggle('active', item.dataset.page === state.page));
    updateNotificationBadges();
    renderPage();
  }

  function renderPage() {
    const target = $('#page-content');
    const renderers = {
      dashboard: renderDashboard,
      schedule: renderSchedulePage,
      calendar: renderCalendarPage,
      notifications: renderNotificationsPage,
      analytics: renderAnalyticsPage,
      settings: renderSettingsPage
    };
    target.innerHTML = (renderers[state.page] || renderDashboard)();
  }

  /* ============================================================
     SHARED COMPONENTS
     ============================================================ */
  function statusCheckButton(s) {
    const done = s.status === 'Completed';
    return `<button type="button" class="status-check ${done ? 'done' : ''}"
      data-action="toggle-status" data-id="${esc(s.id)}" title="${done ? 'Tandai belum selesai' : 'Tandai selesai'}">✓</button>`;
  }

  function scheduleItemHtml(s, opts = {}) {
    const cat = U.category(s.category);
    const pri = U.priority(s.priority);
    const st = U.status(s.status);
    return `
      <div class="schedule-item ${s.status === 'Completed' ? 'is-completed' : ''} ${opts.conflict ? 'conflict-mark' : ''}">
        <span class="schedule-stripe" style="--event-color:${cat.color}"></span>
        ${opts.showCheck === false ? '' : statusCheckButton(s)}
        <div class="schedule-time">
          <strong>${U.formatTime(s.startAt)} – ${U.formatTime(s.endAt)}</strong>
          <small>${U.formatShortDate(s.startAt)} · ${U.formatDuration(U.minutesBetween(s.startAt, s.endAt))}</small>
        </div>
        <div class="schedule-main">
          <div class="schedule-title" title="${esc(s.title)}">${esc(s.title)}</div>
          <div class="schedule-meta">
            <span class="chip"><span class="chip-dot" style="--chip-color:${cat.color}"></span>${esc(s.category)}</span>
            <span class="chip chip-priority" style="--chip-color:${pri.color}">${pri.label}</span>
            <span class="chip">${esc(st.label)}</span>
            ${s.reminderMinutes != null ? `<span class="chip">🔔 ${U.formatReminder(s.reminderMinutes)}</span>` : ''}
            ${s.location ? `<span class="chip">📍 ${esc(s.location)}</span>` : ''}
            ${s.allowConflict ? '<span class="chip" style="color:#EF4444;border-color:#FECACA">⚠ Bentrok dikonfirmasi</span>' : ''}
          </div>
          ${s.description ? `<div class="small muted" style="margin-top:5px">${esc(s.description)}</div>` : ''}
        </div>
        <div class="schedule-actions">
          <button type="button" class="icon-btn" data-action="edit-schedule" data-id="${esc(s.id)}" title="Edit">✎</button>
          <button type="button" class="icon-btn" data-action="delete-schedule" data-id="${esc(s.id)}" title="Hapus">🗑</button>
        </div>
      </div>`;
  }

  /* ============================================================
     HALAMAN: DASHBOARD (FR-02)
     ============================================================ */
  function renderDashboard() {
    const now = new Date();
    const daily = Analytics.daily(state.user.id, now);
    const next = Analytics.nextSchedule(state.user.id, now);
    const upcoming = Analytics.upcoming(state.user.id, 5, now);
    const week = Analytics.weekly(state.user.id, now);
    const trend = Analytics.trend(state.user.id, 7, now);

    const nextHtml = next ? `
      <div class="card" style="border-left:4px solid ${U.category(next.category).color}">
        <div class="card-head"><h3>Jadwal Berikutnya</h3><span class="chip">${esc(next.category)}</span></div>
        <h3 style="margin:0 0 6px;font-size:18px">${esc(next.title)}</h3>
        <p class="muted" style="margin:0 0 14px;font-size:13px">
          ${U.formatDate(next.startAt, { weekday: 'long', day: 'numeric', month: 'long' })} ·
          <strong>${U.formatTime(next.startAt)} – ${U.formatTime(next.endAt)}</strong>
          ${next.location ? ` · 📍 ${esc(next.location)}` : ''}
        </p>
        <div style="display:flex;gap:8px;align-items:center">
          <button type="button" class="btn btn-soft btn-sm" data-action="toggle-status" data-id="${esc(next.id)}">✓ Tandai Selesai</button>
          <button type="button" class="btn btn-outline btn-sm" data-action="edit-schedule" data-id="${esc(next.id)}">Edit</button>
          <span class="small muted" style="margin-left:auto">${next.reminderMinutes != null ? '🔔 ' + U.formatReminder(next.reminderMinutes) : ''}</span>
        </div>
      </div>` : `
      <div class="card"><div class="card-head"><h3>Jadwal Berikutnya</h3></div>
        <div class="empty-state" style="padding:24px"><span class="empty-icon">✨</span>Tidak ada jadwal mendatang.<br>Buat jadwal baru untuk memulai hari.</div>
      </div>`;

    return `
      <div class="greeting-banner">
        <div>
          <h2>${U.greeting()} , ${esc(state.user.name.split(' ')[0])}</h2>
          <p>${U.formatDate(now)} · ${daily.completed} dari ${daily.total} aktivitas hari ini selesai</p>
        </div>
        <div class="greeting-actions">
          <button type="button" class="btn btn-outline" data-action="nav-page" data-page="calendar">Lihat Kalender</button>
          <button type="button" class="btn btn-outline" style="background:#fff;color:var(--primary);border-color:#fff" data-action="open-add">+ Add Schedule</button>
        </div>
      </div>

      <div class="stats-grid">
        <div class="stat-card"><div class="stat-top"><span class="stat-label">Total Aktivitas Hari Ini</span><span class="stat-icon" style="background:#EEF2FF;color:#4F46E5">▦</span></div>
          <div class="stat-value">${daily.total}</div><div class="stat-sub">Terjadwal hari ini</div></div>
        <div class="stat-card"><div class="stat-top"><span class="stat-label">Selesai</span><span class="stat-icon" style="background:#ECFDF5;color:#10B981">✓</span></div>
          <div class="stat-value">${daily.completed}</div><div class="stat-sub">Aktivitas tuntas</div></div>
        <div class="stat-card"><div class="stat-top"><span class="stat-label">Belum Selesai</span><span class="stat-icon" style="background:#E0F2FE;color:#0EA5E9">◷</span></div>
          <div class="stat-value">${daily.pending}</div><div class="stat-sub">Upcoming / In Progress</div></div>
        <div class="stat-card"><div class="stat-top"><span class="stat-label">Terlewat</span><span class="stat-icon" style="background:#FEF2F2;color:#EF4444">!</span></div>
          <div class="stat-value">${daily.missed}</div><div class="stat-sub">Perlu evaluasi</div></div>
      </div>

      <div class="dashboard-grid">
        <div class="stack">
          ${nextHtml}
          <div class="card">
            <div class="card-head"><h3>Kegiatan Mendatang</h3>
              <button type="button" class="btn btn-ghost btn-sm" data-action="nav-page" data-page="schedule">Lihat semua →</button></div>
            <div class="schedule-list">
              ${upcoming.length ? upcoming.map((s) => scheduleItemHtml(s)).join('')
                : '<div class="empty-state"><span class="empty-icon">📅</span>Belum ada kegiatan mendatang.</div>'}
            </div>
          </div>
        </div>

        <div class="stack">
          <div class="card">
            <div class="card-head"><h3>Ringkasan Produktivitas</h3><span class="chip">Hari Ini</span></div>
            <div class="progress-row"><span class="muted small">Completion Rate</span><strong>${daily.completionRate}%</strong></div>
            <div class="progress-track"><div class="progress-fill" style="width:${daily.completionRate}%"></div></div>
            <div class="mini-legend">
              <span><i style="width:8px;height:8px;border-radius:50%;background:#10B981"></i> ${daily.completed} selesai</span>
              <span><i style="width:8px;height:8px;border-radius:50%;background:#0EA5E9"></i> ${daily.pending} belum selesai</span>
              <span><i style="width:8px;height:8px;border-radius:50%;background:#EF4444"></i> ${daily.missed} terlewat</span>
            </div>
            <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border)">
              <div class="small muted">Waktu produktif hari ini</div>
              <strong style="font-size:18px">${U.formatDuration(daily.productiveMinutes)}</strong>
              <div class="small muted">dari ${U.formatDuration(daily.plannedMinutes)} terencana</div>
            </div>
          </div>

          <div class="card">
            <div class="card-head"><h3>Tren 7 Hari</h3><span class="small muted">${week.completionRate}% minggu ini</span></div>
            ${barChartHtml(trend)}
          </div>

          <div class="card">
            <div class="card-head"><h3>Aktivitas Minggu Ini</h3><span class="chip">${week.total} total</span></div>
            ${breakdownHtml(Analytics.categoryBreakdown(week.schedules))}
          </div>
        </div>
      </div>`;
  }

  function barChartHtml(trend) {
    const max = Math.max(1, ...trend.map((t) => t.total));
    return `<div class="bar-chart">${trend.map((t) => {
      const doneH = (t.completed / max) * 100;
      const pendingH = (t.pending / max) * 100;
      const missedH = (t.missed / max) * 100;
      return `<div class="bar-col" title="${U.formatDate(t.date)}: ${t.completed}/${t.total} selesai">
        <div class="bar-value">${t.total || ''}</div>
        <div class="bar-stack">
          <div class="bar-seg" style="height:${missedH}%;background:#EF4444"></div>
          <div class="bar-seg" style="height:${pendingH}%;background:#93C5FD"></div>
          <div class="bar-seg" style="height:${doneH}%;background:#4F46E5"></div>
        </div>
        <div class="bar-label">${esc(t.label)}</div>
      </div>`;
    }).join('')}</div>
    <div class="mini-legend" style="margin-top:10px">
      <span><i style="background:#4F46E5"></i> Selesai</span>
      <span><i style="background:#93C5FD"></i> Belum</span>
      <span><i style="background:#EF4444"></i> Terlewat</span>
    </div>`;
  }

  function breakdownHtml(rows) {
    if (!rows.length) return '<p class="muted small" style="margin:0">Belum ada data kategori.</p>';
    const max = Math.max(1, ...rows.map((r) => r.minutes));
    return rows.map((r) => `
      <div class="breakdown-row">
        <span>${esc(r.category)}</span>
        <div class="track"><div class="fill" style="width:${(r.minutes / max) * 100}%;background:${r.color}"></div></div>
        <span class="muted" style="text-align:right">${U.formatDuration(r.minutes)}</span>
      </div>`).join('');
  }

  /* ============================================================
     HALAMAN: MY SCHEDULE (FR-03/04/05/10/11/12/15)
     ============================================================ */
  function renderSchedulePage() {
    const f = state.filters;
    const items = API.listSchedules(state.user.id, f);
    const categories = API.getCategories(state.user.id);

    return `
      <div class="toolbar">
        <div class="field-inline"><input id="filter-query" type="search" placeholder="Cari judul, lokasi, deskripsi..." value="${esc(f.query)}"></div>
        <div class="field-inline"><select id="filter-status">
          <option value="all">Semua Status</option>
          ${C.STATUSES.map((s) => `<option value="${s.key}" ${f.status === s.key ? 'selected' : ''}>${s.label}</option>`).join('')}
        </select></div>
        <div class="field-inline"><select id="filter-priority">
          <option value="all">Semua Prioritas</option>
          ${C.PRIORITIES.map((p) => `<option value="${p.key}" ${f.priority === p.key ? 'selected' : ''}>${p.label}</option>`).join('')}
        </select></div>
        <div class="field-inline"><select id="filter-category">
          <option value="all">Semua Kategori</option>
          ${categories.map((c) => `<option value="${esc(c.name)}" ${f.category === c.name ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select></div>
        <div class="field-inline"><input id="filter-date" type="date" value="${esc(f.date)}" title="Filter tanggal"></div>
        <div class="toolbar-spacer"></div>
        <button type="button" class="btn btn-outline btn-sm" data-action="clear-filters">Reset</button>
        <button type="button" class="btn btn-outline btn-sm" data-action="export-json">Export JSON</button>
        <button type="button" class="btn btn-outline btn-sm" data-action="export-ics">Export .ICS</button>
      </div>

      <div class="card">
        <div class="card-head">
          <h2>Daftar Aktivitas <span class="chip" style="margin-left:6px">${items.length}</span></h2>
          <button type="button" class="btn btn-primary btn-sm" data-action="open-add">+ Add Schedule</button>
        </div>
        <div class="schedule-list">
          ${items.length ? items.map((s) => scheduleItemHtml(s)).join('')
            : '<div class="empty-state"><span class="empty-icon">🔍</span>Tidak ada aktivitas yang cocok dengan filter.</div>'}
        </div>
      </div>`;
  }

  /* ============================================================
     HALAMAN: CALENDAR (FR-06)
     ============================================================ */
  function renderCalendarPage() {
    const view = state.calendarView;
    const rendered = Calendar.render(state.user.id, view, state.calendarAnchor);
    return `
      <div class="cal-toolbar">
        <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">
          <div class="segmented">
            <button type="button" class="${view === 'daily' ? 'active' : ''}" data-action="cal-view" data-view="daily">Daily</button>
            <button type="button" class="${view === 'weekly' ? 'active' : ''}" data-action="cal-view" data-view="weekly">Weekly</button>
            <button type="button" class="${view === 'monthly' ? 'active' : ''}" data-action="cal-view" data-view="monthly">Monthly</button>
          </div>
          <div class="cal-title">${esc(rendered.title)}</div>
        </div>
        <div class="cal-nav">
          <button type="button" class="btn btn-outline btn-sm" data-action="cal-today">Today</button>
          <button type="button" class="icon-btn" data-action="cal-prev" title="Sebelumnya">‹</button>
          <button type="button" class="icon-btn" data-action="cal-next" title="Berikutnya">›</button>
        </div>
      </div>
      <div class="card calendar-card">${rendered.body}</div>
      <div class="cal-legend">
        ${C.CATEGORIES.map((c) => `<span><i style="background:${c.color}"></i>${c.label}</span>`).join('')}
        <span style="margin-left:auto">💡 Klik slot waktu kosong untuk membuat jadwal</span>
      </div>`;
  }

  /* ============================================================
     HALAMAN: NOTIFICATIONS (FR-09)
     ============================================================ */
  function renderNotificationsPage() {
    const notes = API.getNotifications(state.user.id);
    return `
      <div class="card">
        <div class="card-head">
          <h2>Notification Center <span class="chip" style="margin-left:6px">${notes.filter((n) => !n.isRead).length} baru</span></h2>
          <div style="display:flex;gap:8px">
            <button type="button" class="btn btn-outline btn-sm" data-action="test-notification">Uji Pengingat</button>
            <button type="button" class="btn btn-outline btn-sm" data-action="mark-all-read">Tandai Semua Dibaca</button>
            <button type="button" class="btn btn-ghost btn-sm" data-action="clear-notifications">Bersihkan</button>
          </div>
        </div>
        <div class="notif-list">
          ${notes.length ? notes.map((n) => `
            <div class="notif-item ${n.isRead ? '' : 'unread'}">
              <div class="notif-icon">${n.type === 'reminder' ? '🔔' : '✉'}</div>
              <div class="notif-body">
                <strong>${esc(n.title)}</strong>
                <p>${esc(n.message)}</p>
                <small>${U.formatDateTime(n.createdAt)}${n.scheduleId ? ` · <a href="#" data-action="edit-schedule" data-id="${esc(n.scheduleId)}">Lihat jadwal</a>` : ''}</small>
              </div>
              ${n.isRead ? '' : '<span class="notif-dot"></span>'}
              <button type="button" class="btn btn-ghost btn-sm" data-action="mark-read" data-id="${esc(n.id)}">${n.isRead ? '✓' : 'Tandai dibaca'}</button>
            </div>`).join('')
            : '<div class="empty-state"><span class="empty-icon">🔔</span>Belum ada notifikasi. Pengingat akan muncul di sini sebelum aktivitas dimulai.</div>'}
        </div>
      </div>`;
  }

  /* ============================================================
     HALAMAN: ANALYTICS (FR-13)
     ============================================================ */
  function renderAnalyticsPage() {
    const now = new Date();
    const daily = Analytics.daily(state.user.id, now);
    const weekly = Analytics.weekly(state.user.id, now);
    const trend = Analytics.trend(state.user.id, 7, now);
    const breakdown = Analytics.categoryBreakdown(weekly.schedules);

    const metric = (label, value, sub, color) => `
      <div class="stat-card"><div class="stat-top"><span class="stat-label">${label}</span></div>
        <div class="stat-value" style="color:${color || 'var(--text)'}">${value}</div><div class="stat-sub">${sub}</div></div>`;

    return `
      <div class="stats-grid" style="margin-bottom:22px">
        ${metric('Total Aktivitas (Minggu)', weekly.total, 'Termasuk hari ini')}
        ${metric('Selesai', weekly.completed, 'Tuntas dikerjakan', 'var(--success)')}
        ${metric('Belum Selesai', weekly.pending, 'Masih terjadwal', 'var(--info)')}
        ${metric('Terlewat', weekly.missed, 'Perlu penjadwalan ulang', 'var(--danger)')}
      </div>

      <div class="dashboard-grid">
        <div class="stack">
          <div class="card">
            <div class="card-head"><h3>Completion Rate</h3>
              <div class="segmented">
                <button type="button" class="active">Daily &amp; Weekly</button>
              </div></div>
            <div class="small muted">Hari ini: ${daily.completionRate}% · Minggu ini: ${weekly.completionRate}%</div>
            <div class="progress-track" style="margin:12px 0 6px"><div class="progress-fill" style="width:${weekly.completionRate}%"></div></div>
            <div class="small muted">Total waktu produktif minggu ini: <strong>${U.formatDuration(weekly.productiveMinutes)}</strong> dari ${U.formatDuration(weekly.plannedMinutes)} terencana</div>
          </div>
          <div class="card">
            <div class="card-head"><h3>Tren Aktivitas 7 Hari Terakhir</h3></div>
            ${barChartHtml(trend)}
          </div>
        </div>
        <div class="stack">
          <div class="card"><div class="card-head"><h3>Distribusi Kategori (Mingguan)</h3></div>${breakdownHtml(breakdown)}</div>
          <div class="card"><div class="card-head"><h3>Ringkasan Hari Ini</h3><span class="chip">${U.formatShortDate(now)}</span></div>
            ${breakdownHtml(Analytics.categoryBreakdown(daily.schedules))}
          </div>
        </div>
      </div>`;
  }

  /* ============================================================
     HALAMAN: SETTINGS
     ============================================================ */
  function renderSettingsPage() {
    const settings = DB.getSettings();
    const permission = Reminders.permissionStatus();
    const timezones = ['UTC', 'Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura', 'Asia/Singapore', 'Europe/London', 'America/New_York'];
    if (!timezones.includes(state.user.timezone)) timezones.push(state.user.timezone);

    return `
      <div class="settings-grid">
        <div class="stack">
          <div class="card">
            <div class="card-head"><h3>Profil &amp; Zona Waktu</h3></div>
            <form id="settings-profile-form" class="form-stack">
              <div class="field"><label for="set-name">Nama</label><input id="set-name" value="${esc(state.user.name)}" required></div>
              <div class="field"><label for="set-email">Email</label><input id="set-email" value="${esc(state.user.email)}" disabled></div>
              <div class="field"><label for="set-timezone">Zona Waktu (BR-10)</label>
                <select id="set-timezone">${timezones.map((tz) => `<option value="${tz}" ${state.user.timezone === tz ? 'selected' : ''}>${tz}</option>`).join('')}</select>
                <span class="field-hint">Deteksi otomatis: ${esc(U.getTimezone())}</span>
              </div>
              <button type="submit" class="btn btn-primary">Simpan Profil</button>
            </form>
          </div>

          <div class="card">
            <div class="card-head"><h3>Pengaturan Pengingat</h3></div>
            <div class="form-stack">
              <div class="field"><label for="set-default-reminder">Default Pengingat</label>
                <select id="set-default-reminder">
                  <option value="">Tanpa pengingat</option>
                  ${C.REMINDER_OPTIONS.map((m) => `<option value="${m}" ${Number(settings.defaultReminder) === m ? 'selected' : ''}>${U.formatReminder(m)}</option>`).join('')}
                </select>
              </div>
              <label style="display:flex;align-items:center;gap:9px;font-size:13px">
                <input id="set-browser-notif" type="checkbox" ${settings.browserNotifications !== false ? 'checked' : ''}>
                Aktifkan notifikasi browser
              </label>
              <div class="small muted">Status izin browser: <strong>${permission}</strong></div>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <button type="button" class="btn btn-outline btn-sm" data-action="request-permission">Minta Izin Browser</button>
                <button type="button" class="btn btn-outline btn-sm" data-action="test-notification">Kirim Notifikasi Uji</button>
              </div>
            </div>
          </div>
        </div>

        <div class="stack">
          <div class="card">
            <div class="card-head"><h3>Warna Kategori</h3><span class="small muted">Digunakan di kalender</span></div>
            ${API.getCategories(state.user.id).map((c) => `
              <div class="category-color-row">
                <span><span class="chip-dot" style="--chip-color:${c.color};margin-right:7px"></span>${esc(c.name)}</span>
                <input type="color" data-action="update-category-color" data-name="${esc(c.name)}" value="${esc(c.color)}">
              </div>`).join('')}
          </div>

          <div class="card">
            <div class="card-head"><h3>Data &amp; Privasi</h3></div>
            <div class="form-stack">
              <p class="small muted" style="margin:0">Seluruh data jadwal hanya dapat diakses oleh akun Anda (BR-02, NFR-10). Cadangkan secara berkala.</p>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <button type="button" class="btn btn-outline btn-sm" data-action="export-json">Export JSON</button>
                <button type="button" class="btn btn-outline btn-sm" data-action="export-ics">Export .ICS</button>
                <button type="button" class="btn btn-outline btn-sm" data-action="import-json">Import JSON</button>
                <input id="import-file" type="file" accept="application/json,.json" class="hidden">
              </div>
              <hr style="border:none;border-top:1px solid var(--border);width:100%">
              <button type="button" class="btn btn-danger btn-sm" style="width:fit-content" data-action="reset-demo">Reset ke Data Demo</button>
            </div>
          </div>
        </div>
      </div>`;
  }

  /* ============================================================
     MODAL: ADD / EDIT SCHEDULE + LIVE CONFLICT DETECTION
     ============================================================ */
  function formValues() {
    const f = $('#schedule-form');
    if (!f) return null;
    const reminderSelect = $('#s-reminder').value;
    const customMin = Number($('#s-reminder-custom').value);
    const reminderMinutes = reminderSelect === 'custom'
      ? (Number.isFinite(customMin) && customMin >= 0 ? customMin : null)
      : (reminderSelect === '' ? null : Number(reminderSelect));
    const startAt = U.fromLocalInputs($('#s-date').value, $('#s-start').value);
    const endAt = U.fromLocalInputs($('#s-date').value, $('#s-end').value);
    return {
      title: $('#s-title').value,
      description: $('#s-description').value,
      startAt, endAt,
      category: $('#s-category').value,
      priority: $('#s-priority').value,
      location: $('#s-location').value,
      status: $('#s-status').value,
      reminderMinutes
    };
  }

  function openScheduleModal(scheduleId, prefill = {}) {
    const existing = scheduleId ? API.getSchedule(state.user.id, scheduleId) : null;
    const settings = DB.getSettings();
    const defaultReminder = existing
      ? (existing.reminderMinutes == null ? '' : existing.reminderMinutes)
      : (settings.defaultReminder == null ? C.DEFAULT_REMINDER : settings.defaultReminder);
    const isCustom = defaultReminder !== '' && !C.REMINDER_OPTIONS.includes(Number(defaultReminder));

    const date = prefill.date || (existing ? U.toDateInput(existing.startAt) : U.toDateInput(new Date()));
    const start = prefill.startTime || (existing ? U.toTimeInput(existing.startAt) : '09:00');
    const end = prefill.endTime || (existing ? U.toTimeInput(existing.endAt) : '10:00');
    const categories = API.getCategories(state.user.id);

    state.modal = { type: 'schedule', id: existing ? existing.id : null };

    openModal(`
      <div class="modal">
        <div class="modal-head"><h2>${existing ? 'Edit Jadwal' : 'Buat Jadwal Baru'}</h2>
          <button type="button" class="icon-btn" data-action="close-modal" aria-label="Tutup">✕</button></div>
        <form id="schedule-form" novalidate>
          <div class="modal-body">
            <div class="field"><label for="s-title">Nama Aktivitas *</label>
              <input id="s-title" value="${esc(existing ? existing.title : (prefill.title || ''))}" placeholder="Contoh: Meeting with Team" required></div>
            <div class="field"><label for="s-description">Deskripsi</label>
              <textarea id="s-description" placeholder="Detail kegiatan...">${esc(existing ? existing.description : '')}</textarea></div>
            <div class="form-row">
              <div class="field"><label for="s-date">Tanggal *</label><input id="s-date" type="date" value="${esc(date)}" required></div>
              <div class="field"><label for="s-start">Waktu Mulai *</label><input id="s-start" type="time" value="${esc(start)}" required></div>
            </div>
            <div class="form-row">
              <div class="field"><label for="s-end">Waktu Selesai *</label><input id="s-end" type="time" value="${esc(end)}" required></div>
              <div class="field"><label for="s-status">Status</label>
                <select id="s-status">${C.STATUSES.map((s) => `<option value="${s.key}" ${(existing ? existing.status : 'Upcoming') === s.key ? 'selected' : ''}>${s.label}</option>`).join('')}</select></div>
            </div>
            <div class="form-row">
              <div class="field"><label for="s-category">Kategori</label>
                <select id="s-category">${categories.map((c) => `<option value="${esc(c.name)}" ${(existing ? existing.category : 'Work') === c.name ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
              <div class="field"><label for="s-priority">Prioritas</label>
                <select id="s-priority">${C.PRIORITIES.map((p) => `<option value="${p.key}" ${(existing ? existing.priority : 'Medium') === p.key ? 'selected' : ''}>${p.label}</option>`).join('')}</select></div>
            </div>
            <div class="form-row">
              <div class="field"><label for="s-location">Lokasi (opsional)</label>
                <input id="s-location" value="${esc(existing ? existing.location : '')}" placeholder="Ruang / Link / Kota"></div>
              <div class="field"><label for="s-reminder">Pengingat</label>
                <select id="s-reminder">
                  <option value="" ${defaultReminder === '' ? 'selected' : ''}>Tanpa pengingat</option>
                  ${C.REMINDER_OPTIONS.map((m) => `<option value="${m}" ${Number(defaultReminder) === m ? 'selected' : ''}>${U.formatReminder(m)}</option>`).join('')}
                  <option value="custom" ${isCustom ? 'selected' : ''}>Custom...</option>
                </select></div>
            </div>
            <div id="s-custom-wrap" class="field ${isCustom ? '' : 'hidden'}">
              <label for="s-reminder-custom">Custom pengingat (menit sebelum)</label>
              <input id="s-reminder-custom" type="number" min="0" max="10080" value="${isCustom ? esc(defaultReminder) : '45'}">
            </div>
            <div id="conflict-preview"></div>
          </div>
          <div class="modal-foot">
            <button type="button" class="btn btn-outline" data-action="close-modal">Batal</button>
            <button type="submit" id="s-submit" class="btn btn-primary">${existing ? 'Simpan Perubahan' : 'Simpan Jadwal'}</button>
          </div>
        </form>
      </div>`);

    $('#s-reminder').addEventListener('change', () => {
      $('#s-custom-wrap').classList.toggle('hidden', $('#s-reminder').value !== 'custom');
    });
    ['#s-date', '#s-start', '#s-end', '#s-status', '#s-reminder', '#s-reminder-custom'].forEach((sel) => {
      $(sel).addEventListener('input', updateConflictPreview);
      $(sel).addEventListener('change', updateConflictPreview);
    });
    $('#schedule-form').addEventListener('submit', handleScheduleSubmit);
    $('#s-title').focus();
    updateConflictPreview();
  }

  function updateConflictPreview() {
    const box = $('#conflict-preview');
    if (!box) return;
    const values = formValues();
    if (!values.startAt || !values.endAt) {
      box.innerHTML = '';
      return;
    }
    if (new Date(values.endAt) <= new Date(values.startAt)) {
      box.innerHTML = `<div class="conflict-box"><strong>Waktu tidak valid</strong><p>Waktu selesai harus lebih besar dari waktu mulai (BR-01).</p></div>`;
      $('#s-submit').disabled = true;
      return;
    }
    $('#s-submit').disabled = false;

    const conflicts = Conflicts.detectForUser(state.user.id, values, state.modal && state.modal.id);
    if (!conflicts.length) {
      box.innerHTML = '<div class="small" style="color:var(--success);font-weight:600">✓ Tidak ada bentrok jadwal</div>';
      return;
    }

    const duration = U.minutesBetween(values.startAt, values.endAt);
    const suggestions = Conflicts.suggestFreeSlots({
      userId: state.user.id,
      date: $('#s-date').value,
      durationMinutes: duration,
      preferredTime: values.startAt,
      excludeId: state.modal && state.modal.id
    });

    box.innerHTML = `
      <div class="conflict-box">
        <strong>⚠ Schedule Conflict Detected!</strong>
        <p>${esc(Conflicts.formatWarning(conflicts))}</p>
        ${conflicts.length > 1 ? `<ul style="margin:0 0 10px;padding-left:18px">${conflicts.map((c) =>
          `<li>${esc(c.schedule.title)} (${U.formatTime(c.overlapStart)}–${U.formatTime(c.overlapEnd)}, ${c.overlapMinutes} menit)</li>`).join('')}</ul>` : ''}
        <div class="small" style="font-weight:700;margin-bottom:6px">Rekomendasi slot kosong:</div>
        <div class="conflict-suggestions">
          ${suggestions.map((s) => `
            <button type="button" class="suggestion-btn" data-action="apply-suggestion"
              data-date="${s.date}" data-start="${s.startTime}" data-end="${s.endTime}">
              <span>${U.formatDate(s.startAt, { weekday: 'short', day: 'numeric', month: 'short' })} · ${s.startTime}–${s.endTime}</span>
              <strong>Gunakan →</strong>
            </button>`).join('') || '<span class="small">Tidak ada slot kosong pada rentang jam tampilan.</span>'}
        </div>
        <label class="confirm-check"><input type="checkbox" id="s-allow-conflict">
          Saya ingin tetap menyimpan jadwal ini meskipun bertabrakan (BR-05)
        </label>
      </div>`;
  }

  function handleScheduleSubmit(event) {
    event.preventDefault();
    const values = formValues();
    if (!values) return;
    const allowConflict = Boolean($('#s-allow-conflict') && $('#s-allow-conflict').checked);
    const wasEdit = Boolean(state.modal && state.modal.id);
    try {
      const result = API.saveSchedule(state.user.id, values, {
        id: state.modal && state.modal.id,
        allowConflict
      });
      if (result.needsConfirmation) {
        updateConflictPreview();
        const box = $('#conflict-preview');
        if (box) box.scrollIntoView({ behavior: 'smooth', block: 'center' });
        toast('Ada bentrok jadwal. Pilih saran waktu atau konfirmasi penyimpanan.', 'warning');
        return;
      }
      const hasConflict = result.conflicts.length > 0;
      closeModal();
      render();
      toast(hasConflict ? 'Jadwal disimpan dengan konfirmasi bentrok.' :
        (wasEdit ? 'Perubahan jadwal berhasil disimpan.' : 'Jadwal berhasil dibuat.'), hasConflict ? 'warning' : 'success');
      if (Reminders.permissionStatus() === 'default' && values.reminderMinutes != null) {
        Reminders.requestPermission().then(updatePermissionHint);
      }
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function openDeleteModal(id) {
    const s = API.getSchedule(state.user.id, id);
    state.modal = { type: 'delete', id };
    openModal(`
      <div class="modal" style="max-width:420px">
        <div class="modal-head"><h2>Hapus Jadwal?</h2>
          <button type="button" class="icon-btn" data-action="close-modal">✕</button></div>
        <div class="modal-body">
          <p style="margin:0">Anda akan menghapus <strong>${esc(s.title)}</strong> (${U.formatDateTime(s.startAt)}).
          Pengingat terkait juga akan dibatalkan secara otomatis (BR-09).</p>
        </div>
        <div class="modal-foot">
          <button type="button" class="btn btn-outline" data-action="close-modal">Batal</button>
          <button type="button" class="btn btn-danger" data-action="confirm-delete" data-id="${esc(id)}">Hapus Jadwal</button>
        </div>
      </div>`);
  }

  /* ============================================================
     EVENT BINDING
     ============================================================ */
  function closeMobileSidebar() {
    $('#sidebar').classList.remove('open');
    $('#sidebar-overlay').classList.add('hidden');
  }

  function bindStaticEvents() {
    $$('.auth-tab').forEach((tab) => tab.addEventListener('click', () => setAuthMode(tab.dataset.authTab)));
    $('#auth-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      setAuthError('');
      const payload = {
        name: $('#auth-name').value,
        email: $('#auth-email').value,
        password: $('#auth-password').value
      };
      try {
        if (state.authMode === 'register') await Auth.register(payload);
        else await Auth.login(payload);
        enterApp();
        toast(state.authMode === 'register' ? 'Akun berhasil dibuat. Selamat datang di DailyFlow!' : 'Berhasil masuk.', 'success');
      } catch (err) {
        setAuthError(err.message);
      }
    });
    $('#auth-demo').addEventListener('click', async () => {
      try { await loginDemo(); } catch (err) { setAuthError(err.message); }
    });

    $('#btn-logout').addEventListener('click', () => {
      Auth.logout();
      state.user = null;
      setAuthMode('login');
      showAuth();
    });
    $$('.nav-item').forEach((item) => item.addEventListener('click', () => navigate(item.dataset.page)));
    $('#btn-add-schedule').addEventListener('click', () => openScheduleModal());
    $('#btn-top-notif').addEventListener('click', () => navigate('notifications'));
    $('#btn-menu').addEventListener('click', () => {
      $('#sidebar').classList.add('open');
      $('#sidebar-overlay').classList.remove('hidden');
    });
    $('#sidebar-overlay').addEventListener('click', closeMobileSidebar);
    $('#btn-request-permission').addEventListener('click', async () => {
      const res = await Reminders.requestPermission();
      updatePermissionHint();
      toast(res === 'granted' ? 'Notifikasi browser aktif.' : `Izin notifikasi: ${res}`, res === 'granted' ? 'success' : 'warning');
    });

    $('#global-search').addEventListener('input', (e) => {
      state.filters.query = e.target.value;
      if (state.page !== 'schedule') navigate('schedule');
      else renderPage();
    });

    $('#modal-root').addEventListener('click', (e) => {
      if (e.target.id === 'modal-root') closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.modal) closeModal();
    });

    // Delegasi seluruh aksi halaman
    document.addEventListener('click', handleActionClick);
    document.addEventListener('change', handleActionChange);
    document.addEventListener('input', (e) => {
      if (e.target.id === 'filter-query') {
        state.filters.query = e.target.value;
        renderPage();
        const el = $('#filter-query');
        if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
      }
    });
  }

  function handleActionClick(e) {
    const trigger = e.target.closest('[data-action]');
    if (!trigger || !state.user) return;
    const action = trigger.dataset.action;
    const id = trigger.dataset.id;

    switch (action) {
      case 'nav-page':
        e.preventDefault(); navigate(trigger.dataset.page); break;
      case 'open-add':
        openScheduleModal(); break;
      case 'edit-schedule':
        e.preventDefault(); openScheduleModal(id); break;
      case 'delete-schedule':
        openDeleteModal(id); break;
      case 'confirm-delete':
        try { API.deleteSchedule(state.user.id, id); closeModal(); render(); toast('Jadwal dihapus & pengingat dibatalkan.', 'success'); }
        catch (err) { toast(err.message, 'error'); }
        break;
      case 'toggle-status': {
        try {
          const s = API.getSchedule(state.user.id, id);
          const nextStatus = s.status === 'Completed' ? 'Upcoming' : 'Completed';
          API.updateStatus(state.user.id, id, nextStatus);
          render();
          toast(nextStatus === 'Completed' ? 'Aktivitas ditandai selesai ✓' : 'Status dikembalikan ke Upcoming');
        } catch (err) { toast(err.message, 'error'); }
        break;
      }
      case 'cal-view':
        state.calendarView = trigger.dataset.view; renderPage(); break;
      case 'cal-prev':
      case 'cal-next':
        state.calendarAnchor = Calendar.navigate(state.calendarView, state.calendarAnchor, action === 'cal-next' ? 1 : -1);
        renderPage(); break;
      case 'cal-today':
        state.calendarAnchor = new Date(); renderPage(); break;
      case 'goto-day':
        if (e.target.closest('[data-action="edit-schedule"]')) return;
        state.calendarView = 'daily';
        state.calendarAnchor = new Date(U.fromLocalInputs(trigger.dataset.date, '12:00'));
        renderPage(); break;
      case 'slot-create': {
        const hour = Number(trigger.dataset.hour);
        const endHour = Math.min(C.CALENDAR_END_HOUR + 1, hour + 1);
        openScheduleModal(null, {
          date: trigger.dataset.date,
          startTime: `${String(hour).padStart(2, '0')}:00`,
          endTime: `${String(endHour).padStart(2, '0')}:00`
        });
        break;
      }
      case 'apply-suggestion':
        $('#s-date').value = trigger.dataset.date;
        $('#s-start').value = trigger.dataset.start;
        $('#s-end').value = trigger.dataset.end;
        updateConflictPreview();
        break;
      case 'close-modal':
        closeModal(); break;
      case 'clear-filters':
        state.filters = { query: '', status: 'all', priority: 'all', category: 'all', date: '' };
        $('#global-search').value = '';
        renderPage(); break;
      case 'export-json':
      case 'export-ics': {
        const isIcs = action === 'export-ics';
        U.downloadFile(
          `dailyflow-${U.toDateInput(new Date())}.${isIcs ? 'ics' : 'json'}`,
          API.exportSchedules(state.user.id, isIcs ? 'ics' : 'json'),
          isIcs ? 'text/calendar;charset=utf-8' : 'application/json;charset=utf-8'
        );
        toast('Jadwal berhasil diekspor.', 'success');
        break;
      }
      case 'import-json':
        $('#import-file').click(); break;
      case 'mark-read':
        API.markNotificationRead(state.user.id, id); render(); break;
      case 'mark-all-read':
        API.markAllNotificationsRead(state.user.id); render(); toast('Semua notifikasi ditandai dibaca.'); break;
      case 'clear-notifications':
        API.clearNotifications(state.user.id); render(); toast('Riwayat notifikasi dibersihkan.'); break;
      case 'request-permission':
        Reminders.requestPermission().then((res) => {
          updatePermissionHint();
          toast(res === 'granted' ? 'Izin notifikasi diberikan.' : `Status izin: ${res}`, res === 'granted' ? 'success' : 'warning');
        });
        break;
      case 'test-notification': {
        API.addNotification(state.user.id, {
          title: 'Upcoming Activity · Reminder (Uji)',
          message: 'Notifikasi uji: sistem pengingat DailyFlow berfungsi dengan baik.',
          type: 'reminder'
        });
        Reminders.sendTestNotification();
        updateNotificationBadges();
        renderPage();
        toast('Notifikasi uji dikirim.', 'success');
        break;
      }
      case 'reset-demo': {
        DB.transaction((db) => {
          db.schedules = db.schedules.filter((s) => s.userId !== state.user.id);
          db.reminders = db.reminders.filter((r) => r.userId !== state.user.id);
          db.notifications = db.notifications.filter((n) => n.userId !== state.user.id);
        });
        seedDemoSchedules(state.user.id);
        render();
        toast('Data demo dipulihkan.', 'success');
        break;
      }
    }
  }

  function handleActionChange(e) {
    if (!state.user) return;
    const target = e.target;
    const action = target.dataset.action;

    if (action === 'update-category-color') {
      API.updateCategoryColor(state.user.id, target.dataset.name, target.value);
      renderPage();
      return;
    }
    if (target.id === 'import-file' && target.files && target.files[0]) {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const count = API.importSchedules(state.user.id, reader.result);
          toast(`${count} jadwal berhasil diimpor.`, 'success');
          render();
        } catch (err) { toast(`Gagal impor: ${err.message}`, 'error'); }
        target.value = '';
      };
      reader.readAsText(target.files[0]);
      return;
    }
    const filterMap = {
      'filter-status': 'status', 'filter-priority': 'priority',
      'filter-category': 'category', 'filter-date': 'date'
    };
    if (filterMap[target.id]) {
      state.filters[filterMap[target.id]] = target.value;
      renderPage();
      return;
    }
    if (target.id === 'set-default-reminder' || target.id === 'set-browser-notif') {
      const settings = DB.getSettings();
      settings.defaultReminder = $('#set-default-reminder').value === '' ? null : Number($('#set-default-reminder').value);
      settings.browserNotifications = $('#set-browser-notif').checked;
      DB.saveSettings(settings);
      updatePermissionHint();
      toast('Pengaturan pengingat disimpan.', 'success');
    }
  }

  // Event submit untuk form settings (didelegasikan karena dirender ulang)
  document.addEventListener('submit', (e) => {
    if (e.target.id !== 'settings-profile-form' || !state.user) return;
    e.preventDefault();
    try {
      state.user = Auth.updateProfile(state.user.id, {
        name: $('#set-name').value,
        timezone: $('#set-timezone').value
      });
      U.setTimezone(state.user.timezone);
      $('#user-name').textContent = state.user.name;
      $('#user-avatar').textContent = state.user.name.charAt(0).toUpperCase();
      render();
      toast('Profil & zona waktu diperbarui.', 'success');
    } catch (err) { toast(err.message, 'error'); }
  });

  document.addEventListener('DOMContentLoaded', init);
})();
