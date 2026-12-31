/**
 * DailyFlow — Konfigurasi konstan aplikasi
 * Selaras dengan PRD 3.2 (Kategori, Prioritas, Status) & 3.4 (Pilihan Pengingat)
 */
window.DailyFlow = window.DailyFlow || {};

DailyFlow.Config = Object.freeze({
  APP_NAME: 'DailyFlow',
  STORAGE_KEY: 'dailyflow_db_v1',
  SESSION_KEY: 'dailyflow_session_v1',
  SETTINGS_KEY: 'dailyflow_settings_v1',

  CATEGORIES: [
    { key: 'Work',     label: 'Work',     color: '#4F46E5' },
    { key: 'Study',    label: 'Study',    color: '#0EA5E9' },
    { key: 'Personal', label: 'Personal', color: '#10B981' },
    { key: 'Meeting',  label: 'Meeting',  color: '#F59E0B' },
    { key: 'Exercise', label: 'Exercise', color: '#EF4444' },
    { key: 'Worship',  label: 'Worship',  color: '#8B5CF6' },
    { key: 'Other',    label: 'Other',    color: '#64748B' }
  ],

  PRIORITIES: [
    { key: 'Low',    label: 'Low',    color: '#64748B', weight: 1 },
    { key: 'Medium', label: 'Medium', color: '#0EA5E9', weight: 2 },
    { key: 'High',   label: 'High',   color: '#F59E0B', weight: 3 },
    { key: 'Urgent', label: 'Urgent', color: '#EF4444', weight: 4 }
  ],

  STATUSES: [
    { key: 'Upcoming',   label: 'Upcoming',   color: '#64748B' },
    { key: 'In Progress',label: 'In Progress',color: '#0EA5E9' },
    { key: 'Completed',  label: 'Completed',  color: '#10B981' },
    { key: 'Cancelled',  label: 'Cancelled',  color: '#94A3B8' },
    { key: 'Missed',     label: 'Missed',     color: '#EF4444' }
  ],

  /** Nilai dalam menit; null = tanpa pengingat, 'custom' ditangani di form */
  REMINDER_OPTIONS: [5, 10, 15, 30, 60],

  DEFAULT_REMINDER: 15,

  /** Interval pengecekan reminder & status terlewat (ms) — NFR-01 ringan */
  TICK_INTERVAL_MS: 10000,

  /** Jam tampilan kalender harian/mingguan */
  CALENDAR_START_HOUR: 6,
  CALENDAR_END_HOUR: 23,

  ACTIVE_STATUSES: ['Upcoming', 'In Progress']
});
