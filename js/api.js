/**
 * DailyFlow — Application / Service Layer (PRD Bagian 7 & 10)
 * Seluruh Business Rules (BR-01 s/d BR-10) ditegakkan di sini, bukan di UI.
 * UI hanya memanggil modul ini; penggantian ke REST API masa depan cukup
 * mengganti implementasi fungsi-fungsi di bawah.
 */
window.DailyFlow = window.DailyFlow || {};

DailyFlow.API = (() => {
  const DB = DailyFlow.DB;
  const U = DailyFlow.Utils;
  const C = DailyFlow.Conflicts;

  function requireUser(userId) {
    const db = DB.load();
    const user = db.users.find((u) => u.id === userId);
    if (!user) throw new Error('Sesi tidak valid. Silakan login kembali.');
    return db;
  }

  function normalizePayload(payload, userId) {
    const title = String(payload.title || '').trim();
    if (!title) throw new Error('Nama aktivitas wajib diisi.');
    if (!payload.startAt || !payload.endAt) throw new Error('Waktu mulai dan selesai wajib diisi.');

    const startAt = new Date(payload.startAt);
    const endAt = new Date(payload.endAt);
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
      throw new Error('Format waktu tidak valid.');
    }
    // BR-01: waktu selesai harus lebih besar dari waktu mulai
    if (endAt <= startAt) {
      throw new Error('Waktu selesai harus lebih besar dari waktu mulai.');
    }

    const category = DB.load().categories.find(
      (c) => c.userId === userId && c.name === (payload.category || 'Other')
    );
    const priority = U.priority(payload.priority).key;
    const status = U.status(payload.status).key;
    const reminderMinutes = payload.reminderMinutes === '' || payload.reminderMinutes == null
      ? null
      : Number(payload.reminderMinutes);

    if (reminderMinutes != null && (!Number.isFinite(reminderMinutes) || reminderMinutes < 0)) {
      throw new Error('Waktu pengingat tidak valid.');
    }

    return {
      title,
      description: String(payload.description || '').trim(),
      startAt: startAt.toISOString(),
      endAt: endAt.toISOString(),
      categoryId: category ? category.id : null,
      category: category ? category.name : 'Other',
      priority,
      status,
      location: String(payload.location || '').trim(),
      reminderMinutes
    };
  }

  /**
   * BR-06, BR-08, BR-09: sinkronisasi tabel reminders setiap kali jadwal berubah.
   * Reminder lama dihapus, lalu dibuat ulang jika masih relevan & belum lewat.
   */
  function syncReminders(db, schedule) {
    db.reminders = db.reminders.filter((r) => r.scheduleId !== schedule.id);

    const canRemind = DailyFlow.Config.ACTIVE_STATUSES.includes(schedule.status)
      && schedule.reminderMinutes != null
      && schedule.reminderMinutes >= 0;

    if (!canRemind) return null;

    const remindAt = new Date(
      new Date(schedule.startAt).getTime() - schedule.reminderMinutes * 60000
    ).toISOString();

    // BR-06 / BR-07: tidak menjadwalkan reminder untuk masa lalu
    if (new Date(remindAt).getTime() <= Date.now()) return null;

    const reminder = {
      id: U.uid(),
      scheduleId: schedule.id,
      userId: schedule.userId,
      remindAt,
      channel: 'In-App + Browser',
      isSent: false,
      createdAt: new Date().toISOString()
    };
    db.reminders.push(reminder);
    return reminder;
  }

  function checkConflicts(userId, payload, excludeId) {
    const candidate = {
      startAt: payload.startAt,
      endAt: payload.endAt,
      status: payload.status
    };
    return C.detectForUser(userId, candidate, excludeId);
  }

  /**
   * FR-03 / FR-04 + BR-02..BR-05
   * @param {string} userId
   * @param {object} payload
   * @param {{id?: string, allowConflict?: boolean}} options
   */
  function saveSchedule(userId, payload, options = {}) {
    const db = requireUser(userId);
    const data = normalizePayload(payload, userId);
    const excludeId = options.id || null;

    let existing = null;
    if (excludeId) {
      // BR-02: pengguna hanya dapat mengubah jadwal miliknya
      existing = db.schedules.find((s) => s.id === excludeId);
      if (!existing || existing.userId !== userId) {
        throw new Error('Jadwal tidak ditemukan atau bukan milik Anda.');
      }
    }

    // BR-03 & BR-04: cek konflik setiap create/update
    const conflicts = C.detectForUser(userId, data, excludeId);
    if (conflicts.length && !options.allowConflict) {
      return {
        needsConfirmation: true,
        conflicts,
        message: C.formatWarning(conflicts)
      };
    }

    const now = new Date().toISOString();
    let schedule;

    if (existing) {
      Object.assign(existing, data, {
        allowConflict: Boolean(options.allowConflict && conflicts.length),
        updatedAt: now
      });
      schedule = existing;
    } else {
      schedule = {
        id: U.uid(),
        userId,
        ...data,
        allowConflict: Boolean(options.allowConflict && conflicts.length),
        createdAt: now,
        updatedAt: now
      };
      db.schedules.push(schedule);
    }

    syncReminders(db, schedule);
    DB.save(db);
    return { needsConfirmation: false, schedule, conflicts };
  }

  /** FR-05 + BR-02 + BR-09 */
  function deleteSchedule(userId, scheduleId) {
    return DB.transaction((db) => {
      const schedule = db.schedules.find((s) => s.id === scheduleId);
      if (!schedule || schedule.userId !== userId) {
        throw new Error('Jadwal tidak ditemukan atau bukan milik Anda.');
      }
      db.schedules = db.schedules.filter((s) => s.id !== scheduleId);
      db.reminders = db.reminders.filter((r) => r.scheduleId !== scheduleId);
      return true;
    });
  }

  /** FR-11 + BR-02 + BR-06 + BR-08 */
  function updateStatus(userId, scheduleId, statusKey) {
    const status = U.status(statusKey).key;
    return DB.transaction((db) => {
      const schedule = db.schedules.find((s) => s.id === scheduleId);
      if (!schedule || schedule.userId !== userId) {
        throw new Error('Jadwal tidak ditemukan atau bukan milik Anda.');
      }
      schedule.status = status;
      schedule.updatedAt = new Date().toISOString();
      syncReminders(db, schedule);
      return schedule;
    });
  }

  /** FR-12: pencarian & filter */
  function listSchedules(userId, filters = {}) {
    const db = requireUser(userId);
    let items = db.schedules.filter((s) => s.userId === userId);

    if (filters.date) items = items.filter((s) => U.toDateInput(s.startAt) === filters.date);
    if (filters.from) items = items.filter((s) => new Date(s.endAt) >= new Date(filters.from));
    if (filters.to) items = items.filter((s) => new Date(s.startAt) < U.endOfDay(filters.to));
    if (filters.status && filters.status !== 'all') items = items.filter((s) => s.status === filters.status);
    if (filters.priority && filters.priority !== 'all') items = items.filter((s) => s.priority === filters.priority);
    if (filters.category && filters.category !== 'all') items = items.filter((s) => s.category === filters.category);

    if (filters.query) {
      const q = String(filters.query).toLowerCase().trim();
      items = items.filter((s) =>
        [s.title, s.description, s.location, s.category].join(' ').toLowerCase().includes(q)
      );
    }

    return items.sort(U.compareSchedules);
  }

  function getSchedule(userId, id) {
    const db = requireUser(userId);
    const s = db.schedules.find((x) => x.id === id);
    if (!s || s.userId !== userId) throw new Error('Jadwal tidak ditemukan.');
    return s;
  }

  function getCategories(userId) {
    return DB.load().categories.filter((c) => c.userId === userId);
  }

  function updateCategoryColor(userId, name, color) {
    return DB.transaction((db) => {
      const category = db.categories.find((c) => c.userId === userId && c.name === name);
      if (!category) throw new Error('Kategori tidak ditemukan.');
      category.color = color;
      return category;
    });
  }

  function getNotifications(userId) {
    return DB.load().notifications
      .filter((n) => n.userId === userId)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  function addNotification(userId, { scheduleId, title, message, type }) {
    return DB.transaction((db) => {
      const note = {
        id: U.uid(),
        userId,
        scheduleId: scheduleId || null,
        title,
        message,
        type: type || 'reminder',
        isRead: false,
        createdAt: new Date().toISOString()
      };
      db.notifications.push(note);
      return note;
    });
  }

  function markNotificationRead(userId, id) {
    return DB.transaction((db) => {
      const n = db.notifications.find((x) => x.id === id && x.userId === userId);
      if (n) n.isRead = true;
      return Boolean(n);
    });
  }

  function markAllNotificationsRead(userId) {
    return DB.transaction((db) => {
      db.notifications.forEach((n) => {
        if (n.userId === userId) n.isRead = true;
      });
    });
  }

  function clearNotifications(userId) {
    return DB.transaction((db) => {
      db.notifications = db.notifications.filter((n) => n.userId !== userId);
    });
  }

  /** FR-15: ekspor jadwal ke JSON / ICS (iCalendar) */
  function exportSchedules(userId, format) {
    const items = listSchedules(userId);
    if (format === 'ics') {
      const toIcsDate = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
      const escapeIcs = (v) => String(v || '').replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n');
      const lines = [
        'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DailyFlow//Schedule//ID',
        'CALSCALE:GREGORIAN'
      ];
      items.forEach((s) => {
        lines.push(
          'BEGIN:VEVENT',
          `UID:${s.id}@dailyflow`,
          `DTSTAMP:${toIcsDate(new Date().toISOString())}`,
          `DTSTART:${toIcsDate(s.startAt)}`,
          `DTEND:${toIcsDate(s.endAt)}`,
          `SUMMARY:${escapeIcs(s.title)}`,
          `DESCRIPTION:${escapeIcs(s.description)}`,
          `LOCATION:${escapeIcs(s.location)}`,
          `CATEGORIES:${escapeIcs(s.category)}`,
          'END:VEVENT'
        );
      });
      lines.push('END:VCALENDAR');
      return lines.join('\r\n');
    }
    return JSON.stringify({ exportedAt: new Date().toISOString(), schedules: items }, null, 2);
  }

  /** Impor jadwal dari ekspor JSON DailyFlow */
  function importSchedules(userId, jsonText) {
    const parsed = JSON.parse(jsonText);
    const items = Array.isArray(parsed) ? parsed : parsed.schedules;
    if (!Array.isArray(items)) throw new Error('Format file impor tidak dikenali.');
    let imported = 0;
    items.forEach((item) => {
      try {
        const result = saveSchedule(userId, item, { allowConflict: true });
        if (!result.needsConfirmation) imported++;
      } catch (_) { /* lewati baris tidak valid */ }
    });
    return imported;
  }

  return {
    checkConflicts, saveSchedule, deleteSchedule, updateStatus,
    listSchedules, getSchedule, getCategories, updateCategoryColor,
    getNotifications, addNotification, markNotificationRead,
    markAllNotificationsRead, clearNotifications,
    exportSchedules, importSchedules, syncReminders
  };
})();
