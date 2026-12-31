/**
 * DailyFlow — Smart Reminder & Notification Engine (FR-08, FR-09, PRD 7.2 & 10)
 *
 * Idempotency: status isSent ditulis & disimpan SEBELUM pengiriman, sehingga
 * pengingat yang sama tidak pernah terkirim dua kali meski tick() berjalan ulang.
 * Perubahan/hapusan jadwal disinkronkan oleh API.syncReminders() / API.deleteSchedule().
 * Untuk pengiriman saat browser ditutup, mendaftarkan Service Worker + Web Push
 * (lihat sw.js); implementasi lokal memakai Notification API + in-app notification.
 */
window.DailyFlow = window.DailyFlow || {};

DailyFlow.Reminders = (() => {
  const DB = DailyFlow.DB;
  const U = DailyFlow.Utils;
  const API = DailyFlow.API;
  let timer = null;
  let onChange = null;
  const dispatched = new Set();

  async function requestPermission() {
    if (!('Notification' in window)) return 'unsupported';
    if (Notification.permission === 'granted') return 'granted';
    try {
      return await Notification.requestPermission();
    } catch (_) {
      return 'denied';
    }
  }

  function permissionStatus() {
    if (!('Notification' in window)) return 'unsupported';
    return Notification.permission;
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('[DailyFlow] Service Worker tidak terdaftar:', err);
      });
    }
  }

  function showBrowserNotification(title, body, tag) {
    const settings = DB.getSettings();
    if (settings.browserNotifications === false) return;
    if (permissionStatus() !== 'granted') return;
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({
          type: 'SHOW_NOTIFICATION', title, body, tag
        });
      } else {
        new Notification(title, { body, tag, icon: './icon.svg' });
      }
    } catch (err) {
      console.warn('[DailyFlow] Browser notification gagal:', err);
    }
  }

  /** Tandai jadwal aktif yang sudah lewat sebagai Missed + batalkan reminder terkait */
  function sweepMissed(db) {
    const now = Date.now();
    let changed = false;
    db.schedules.forEach((s) => {
      if (DailyFlow.Config.ACTIVE_STATUSES.includes(s.status) && new Date(s.endAt).getTime() < now) {
        s.status = 'Missed';
        s.updatedAt = new Date().toISOString();
        changed = true;
      }
    });
    if (changed) {
      db.reminders = db.reminders.filter((r) => {
        const s = db.schedules.find((x) => x.id === r.scheduleId);
        return s && DailyFlow.Config.ACTIVE_STATUSES.includes(s.status);
      });
    }
    return changed;
  }

  function tick() {
    const db = DB.load();
    let changed = sweepMissed(db);
    const now = Date.now();

    db.reminders.forEach((reminder) => {
      if (reminder.isSent) return;
      if (new Date(reminder.remindAt).getTime() > now) return;

      // Tandai terkirim lebih dulu (idempotency)
      reminder.isSent = true;
      changed = true;

      const schedule = db.schedules.find((s) => s.id === reminder.scheduleId);
      if (!schedule || schedule.userId !== reminder.userId) return;
      // BR-06 / BR-09: jangan kirim jika selesai/dibatalkan/terlewat
      if (!DailyFlow.Config.ACTIVE_STATUSES.includes(schedule.status)) return;
      if (new Date(schedule.startAt).getTime() <= now) return;
      if (dispatched.has(reminder.id)) return;
      dispatched.add(reminder.id);

      const minutesLeft = Math.max(1, Math.round((new Date(schedule.startAt).getTime() - now) / 60000));
      const message = `${schedule.title} akan dimulai dalam ${minutesLeft} menit. ` +
        `${U.formatTime(schedule.startAt)}–${U.formatTime(schedule.endAt)} · ${schedule.category}`;

      const note = {
        id: U.uid(),
        userId: reminder.userId,
        scheduleId: schedule.id,
        title: 'Upcoming Activity · Reminder',
        message,
        type: 'reminder',
        isRead: false,
        createdAt: new Date().toISOString()
      };
      db.notifications.push(note);

      showBrowserNotification(
        'Upcoming Activity — DailyFlow',
        message,
        `dailyflow-reminder-${reminder.id}`
      );
    });

    if (changed) DB.save(db);
    if (typeof onChange === 'function') onChange();
  }

  function start(callback) {
    onChange = callback;
    registerServiceWorker();
    tick();
    if (!timer) timer = setInterval(tick, DailyFlow.Config.TICK_INTERVAL_MS);
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
    onChange = null;
  }

  /** Uji pengingat: kirim notifikasi contoh untuk memverifikasi izin browser */
  function sendTestNotification() {
    showBrowserNotification(
      'DailyFlow · Pengingat Aktif',
      'Notifikasi pengingat otomatis sudah berfungsi dengan baik.',
      'dailyflow-test'
    );
    return permissionStatus();
  }

  return {
    start, stop, tick, requestPermission, permissionStatus,
    sendTestNotification, registerServiceWorker
  };
})();
