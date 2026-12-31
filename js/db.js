/**
 * DailyFlow — Database Layer (PRD Bagian 8)
 * Struktur tabel: users, categories, schedules, reminders, notifications.
 * Implementasi lokal memakai localStorage; dapat diganti Prisma/PostgreSQL
 * dengan mengganti modul ini + api.js tanpa mengubah UI.
 */
window.DailyFlow = window.DailyFlow || {};

DailyFlow.DB = (() => {
  const { STORAGE_KEY, SESSION_KEY, SETTINGS_KEY, CATEGORIES } = DailyFlow.Config;
  const U = DailyFlow.Utils;

  function emptyDb() {
    return { users: [], categories: [], schedules: [], reminders: [], notifications: [] };
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return emptyDb();
      const parsed = JSON.parse(raw);
      return {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        categories: Array.isArray(parsed.categories) ? parsed.categories : [],
        schedules: Array.isArray(parsed.schedules) ? parsed.schedules : [],
        reminders: Array.isArray(parsed.reminders) ? parsed.reminders : [],
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : []
      };
    } catch (err) {
      console.error('[DailyFlow] Gagal memuat database:', err);
      return emptyDb();
    }
  }

  function save(db) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
      return true;
    } catch (err) {
      console.error('[DailyFlow] Gagal menyimpan database:', err);
      return false;
    }
  }

  /** Jalankan mutasi secara sinkron dengan satu kali simpan */
  function transaction(fn) {
    const db = load();
    const result = fn(db);
    save(db);
    return result;
  }

  function seedCategories(db, userId) {
    const existing = db.categories.filter((c) => c.userId === userId);
    if (existing.length) return existing;
    const created = CATEGORIES.map((c) => ({
      id: U.uid(),
      userId,
      name: c.key,
      color: c.color
    }));
    db.categories.push(...created);
    return created;
  }

  function getSettings() {
    try {
      return JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    } catch (_) {
      return {};
    }
  }

  function saveSettings(settings) {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }

  function getSession() {
    try {
      return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    } catch (_) {
      return null;
    }
  }

  function setSession(session) {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  }

  function clearAll() {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SETTINGS_KEY);
  }

  return {
    load, save, transaction, seedCategories,
    getSettings, saveSettings, getSession, setSession, clearAll
  };
})();
