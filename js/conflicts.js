/**
 * DailyFlow — Schedule Conflict Detection (FR-07, BR-03, BR-04, BR-05)
 *
 * Aturan bentrok (PRD 3.5):
 *   Start_A < End_B  &&  End_A > Start_B
 *   Jadwal yang berakhir tepat saat jadwal lain mulai TIDAK dianggap bentrok.
 */
window.DailyFlow = window.DailyFlow || {};

DailyFlow.Conflicts = (() => {
  const DB = DailyFlow.DB;
  const U = DailyFlow.Utils;

  function overlaps(startA, endA, startB, endB) {
    const a0 = new Date(startA).getTime();
    const a1 = new Date(endA).getTime();
    const b0 = new Date(startB).getTime();
    const b1 = new Date(endB).getTime();
    return a0 < b1 && a1 > b0;
  }

  /**
   * Kembalikan daftar konflik untuk kandidat jadwal terhadap daftar jadwal lain.
   * Jadwal Cancelled tidak ikut memblokir waktu.
   */
  function detectAgainst(candidate, schedules, excludeId) {
    if (!candidate || !candidate.startAt || !candidate.endAt) return [];
    if (candidate.status === 'Cancelled') return [];

    const cStart = new Date(candidate.startAt).getTime();
    const cEnd = new Date(candidate.endAt).getTime();

    return schedules
      .filter((s) => s.id !== excludeId && s.status !== 'Cancelled')
      .filter((s) => overlaps(cStart, cEnd, s.startAt, s.endAt))
      .map((s) => {
        const sStart = new Date(s.startAt).getTime();
        const sEnd = new Date(s.endAt).getTime();
        const overlapStart = new Date(Math.max(cStart, sStart)).toISOString();
        const overlapEnd = new Date(Math.min(cEnd, sEnd)).toISOString();
        return {
          schedule: s,
          overlapStart,
          overlapEnd,
          overlapMinutes: U.minutesBetween(overlapStart, overlapEnd)
        };
      })
      .sort((a, b) => a.overlapMinutes - b.overlapMinutes);
  }

  /**Deteksi konflik terhadap seluruh jadwal milik pengguna (BR-02) */
  function detectForUser(userId, candidate, excludeId) {
    const db = DB.load();
    const mine = db.schedules.filter((s) => s.userId === userId);
    return detectAgainst(candidate, mine, excludeId);
  }

  /**
   * Rekomendasi slot kosong pada tanggal tertentu.
   * Mengembalikan slot terdekat dengan waktu yang diinginkan.
   */
  function suggestFreeSlots({
    userId,
    date,
    durationMinutes,
    preferredTime,
    excludeId,
    startHour,
    endHour,
    limit
  }) {
    const db = DB.load();
    const dayStart = U.startOfDay(date);
    const dayEnd = U.endOfDay(date);
    const fromHour = startHour == null ? DailyFlow.Config.CALENDAR_START_HOUR : startHour;
    const toHour = endHour == null ? DailyFlow.Config.CALENDAR_END_HOUR + 1 : endHour;

    const busy = db.schedules
      .filter((s) => s.userId === userId && s.id !== excludeId && s.status !== 'Cancelled')
      .map((s) => ({ start: new Date(s.startAt).getTime(), end: new Date(s.endAt).getTime() }))
      .filter((b) => b.end > dayStart.getTime() && b.start < dayEnd.getTime())
      .sort((a, b) => a.start - b.start);

    const windowStart = new Date(dayStart);
    windowStart.setHours(fromHour, 0, 0, 0);
    const windowEnd = new Date(dayStart);
    windowEnd.setHours(toHour, 0, 0, 0);

    const step = 15;
    const durationMs = Math.max(15, durationMinutes) * 60000;
    const preferredMs = preferredTime
      ? new Date(preferredTime).getTime()
      : windowStart.getTime();

    const isFree = (startMs, endMs) => !busy.some((b) => startMs < b.end && endMs > b.start);

    const candidates = [];
    for (let ms = windowStart.getTime(); ms + durationMs <= windowEnd.getTime(); ms += step * 60000) {
      if (isFree(ms, ms + durationMs)) {
        candidates.push({
          distance: Math.abs(ms - preferredMs),
          startAt: new Date(ms).toISOString(),
          endAt: new Date(ms + durationMs).toISOString()
        });
      }
    }

    candidates.sort((a, b) => a.distance - b.distance);
    return candidates.slice(0, limit || 3).map((c) => ({
      startAt: c.startAt,
      endAt: c.endAt,
      date: U.toDateInput(c.startAt),
      startTime: U.toTimeInput(c.startAt),
      endTime: U.toTimeInput(c.endAt)
    }));
  }

  /** Ringkasan teks peringatan sesuai contoh PRD 3.5 */
  function formatWarning(conflicts) {
    if (!conflicts.length) return '';
    const first = conflicts[0];
    const s = first.schedule;
    const extra = conflicts.length > 1 ? ` (+${conflicts.length - 1} konflik lainnya)` : '';
    return `Jadwal "${s.title}" bertabrakan pada pukul ${U.formatTime(first.overlapStart)}–${U.formatTime(first.overlapEnd)}. ` +
      `Konflik selama ${U.formatDuration(first.overlapMinutes)}${extra}.`;
  }

  return { overlaps, detectAgainst, detectForUser, suggestFreeSlots, formatWarning };
})();
