/**
 * DailyFlow — Utilitas waktu, format, dan keamanan tampilan
 * BR-10: Semua data disimpan sebagai UTC ISO 8601 (timezone-aware),
 *        konversi ke zona waktu pengguna dilakukan saat tampilan/input.
 */
window.DailyFlow = window.DailyFlow || {};

DailyFlow.Utils = (() => {
  const pad = (n) => String(n).padStart(2, '0');
  let activeTimezone = null;

  /** Atur zona waktu aktif sesuai profil pengguna (BR-10) */
  function setTimezone(tz) {
    activeTimezone = tz || null;
  }

  function getTimezone() {
    if (activeTimezone) return activeTimezone;
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch (_) {
      return 'UTC';
    }
  }

  /** Komponen wall-clock pada zona waktu tertentu */
  function tzParts(dateLike, tz) {
    const d = new Date(dateLike);
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz || getTimezone(),
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    });
    const parts = {};
    fmt.formatToParts(d).forEach((p) => { parts[p.type] = p.value; });
    return {
      year: Number(parts.year),
      month: Number(parts.month),
      day: Number(parts.day),
      hour: Number(parts.hour) === 24 ? 0 : Number(parts.hour),
      minute: Number(parts.minute),
      second: Number(parts.second)
    };
  }

  function uid() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /** 'YYYY-MM-DD' sesuai zona waktu aktif pengguna */
  function toDateInput(dateLike, tz) {
    const p = tzParts(dateLike || new Date(), tz);
    return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
  }

  /** 'HH:mm' sesuai zona waktu aktif pengguna */
  function toTimeInput(dateLike, tz) {
    const p = tzParts(dateLike || new Date(), tz);
    return `${pad(p.hour)}:${pad(p.minute)}`;
  }

  /** Ubah wall-clock pada zona waktu aktif menjadi ISO UTC */
  function fromLocalInputs(dateStr, timeStr, tz) {
    if (!dateStr || !timeStr) return null;
    const [y, m, d] = dateStr.split('-').map(Number);
    const [hh, mm] = timeStr.split(':').map(Number);
    const desired = Date.UTC(y, m - 1, d, hh, mm, 0, 0);
    let utc = desired;
    // Dua iterasi untuk menangani offset / DST
    for (let i = 0; i < 2; i++) {
      const p = tzParts(new Date(utc), tz);
      const actual = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
      utc += desired - actual;
    }
    return Number.isNaN(utc) ? null : new Date(utc).toISOString();
  }

  function startOfDay(dateLike) {
    return new Date(fromLocalInputs(toDateInput(dateLike || new Date()), '00:00'));
  }

  function endOfDay(dateLike) {
    return new Date(startOfDay(dateLike).getTime() + 86400000);
  }

  function addDays(dateLike, amount) {
    const d = new Date(dateLike);
    const p = tzParts(d);
    const shifted = new Date(Date.UTC(p.year, p.month - 1, p.day + amount));
    const dateStr = `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
    return new Date(fromLocalInputs(dateStr, `${pad(p.hour)}:${pad(p.minute)}`));
  }

  function addMinutes(dateLike, amount) {
    return new Date(new Date(dateLike).getTime() + amount * 60000);
  }

  /** Senin sebagai awal minggu */
  function startOfWeek(dateLike) {
    const d = startOfDay(dateLike);
    const p = tzParts(d);
    const ref = new Date(Date.UTC(p.year, p.month - 1, p.day));
    const day = (ref.getUTCDay() + 6) % 7;
    return addDays(d, -day);
  }

  function startOfMonth(dateLike) {
    const p = tzParts(dateLike || new Date());
    return new Date(fromLocalInputs(`${p.year}-${pad(p.month)}-01`, '00:00'));
  }

  function sameDay(a, b) {
    return toDateInput(a) === toDateInput(b);
  }

  function minutesBetween(startIso, endIso) {
    return Math.round((new Date(endIso).getTime() - new Date(startIso).getTime()) / 60000);
  }

  function formatTime(dateLike, timezone) {
    const d = new Date(dateLike);
    return new Intl.DateTimeFormat('id-ID', {
      hour: '2-digit', minute: '2-digit', hour12: false,
      timeZone: timezone || getTimezone()
    }).format(d).replace('.', ':');
  }

  function formatDate(dateLike, options) {
    const d = new Date(dateLike);
    const opts = Object.assign({
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
    }, options || {});
    opts.timeZone = opts.timeZone || getTimezone();
    return new Intl.DateTimeFormat('id-ID', opts).format(d);
  }

  function formatShortDate(dateLike) {
    return formatDate(dateLike, { day: 'numeric', month: 'short' });
  }

  function formatDateTime(dateLike) {
    return `${formatShortDate(dateLike)} · ${formatTime(dateLike)}`;
  }

  function formatDuration(minutes) {
    const m = Math.max(0, Math.round(minutes));
    const h = Math.floor(m / 60);
    const rest = m % 60;
    if (h && rest) return `${h} jam ${rest} menit`;
    if (h) return `${h} jam`;
    return `${rest} menit`;
  }

  function greeting(hour) {
    const h = hour == null ? new Date().getHours() : hour;
    if (h < 11) return 'Selamat pagi';
    if (h < 15) return 'Selamat siang';
    if (h < 18) return 'Selamat sore';
    return 'Selamat malam';
  }

  function formatReminder(minutes) {
    if (minutes == null) return 'Tanpa pengingat';
    if (minutes === 60) return '1 jam sebelum';
    if (minutes < 60) return `${minutes} menit sebelum`;
    const h = minutes / 60;
    return `${h} jam sebelum`;
  }

  function category(key) {
    return DailyFlow.Config.CATEGORIES.find((c) => c.key === key)
      || DailyFlow.Config.CATEGORIES[DailyFlow.Config.CATEGORIES.length - 1];
  }

  function priority(key) {
    return DailyFlow.Config.PRIORITIES.find((p) => p.key === key)
      || DailyFlow.Config.PRIORITIES[1];
  }

  function status(key) {
    return DailyFlow.Config.STATUSES.find((s) => s.key === key)
      || DailyFlow.Config.STATUSES[0];
  }

  /** Urutan prioritas untuk sorting */
  function compareSchedules(a, b) {
    return new Date(a.startAt) - new Date(b.startAt);
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return {
    uid, escapeHtml, getTimezone, setTimezone, tzParts,
    toDateInput, toTimeInput, fromLocalInputs,
    startOfDay, endOfDay, addDays, addMinutes, startOfWeek, startOfMonth,
    sameDay, minutesBetween,
    formatTime, formatDate, formatShortDate, formatDateTime, formatDuration,
    greeting, formatReminder, category, priority, status, compareSchedules,
    downloadFile
  };
})();
