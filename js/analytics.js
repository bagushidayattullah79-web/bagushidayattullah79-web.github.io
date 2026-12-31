/**
 * DailyFlow — Daily & Weekly Productivity Summary (FR-13, PRD 3.7)
 */
window.DailyFlow = window.DailyFlow || {};

DailyFlow.Analytics = (() => {
  const U = DailyFlow.Utils;

  function summarize(schedules) {
    const active = schedules.filter((s) => s.status !== 'Cancelled');
    const completed = active.filter((s) => s.status === 'Completed');
    const pending = active.filter((s) => s.status === 'Upcoming' || s.status === 'In Progress');
    const missed = active.filter((s) => s.status === 'Missed');
    const cancelled = schedules.filter((s) => s.status === 'Cancelled');
    const productiveMinutes = completed.reduce((sum, s) => sum + U.minutesBetween(s.startAt, s.endAt), 0);
    const plannedMinutes = active.reduce((sum, s) => sum + U.minutesBetween(s.startAt, s.endAt), 0);
    const completionRate = active.length ? (completed.length / active.length) * 100 : 0;

    return {
      total: active.length,
      completed: completed.length,
      pending: pending.length,
      missed: missed.length,
      cancelled: cancelled.length,
      productiveMinutes,
      plannedMinutes,
      completionRate: Math.round(completionRate * 10) / 10
    };
  }

  function daily(userId, date) {
    const all = DailyFlow.API.listSchedules(userId, { date: U.toDateInput(date) });
    return { ...summarize(all), schedules: all };
  }

  function weekly(userId, date) {
    const start = U.startOfWeek(date);
    const end = U.addDays(start, 7);
    const all = DailyFlow.API.listSchedules(userId, { from: start.toISOString(), to: U.toDateInput(U.addDays(end, -1)) });
    return { ...summarize(all), schedules: all, start, end };
  }

  function categoryBreakdown(schedules) {
    const map = {};
    schedules.forEach((s) => {
      if (!map[s.category]) map[s.category] = { category: s.category, count: 0, minutes: 0, color: U.category(s.category).color };
      map[s.category].count++;
      map[s.category].minutes += U.minutesBetween(s.startAt, s.endAt);
    });
    return Object.values(map).sort((a, b) => b.minutes - a.minutes);
  }

  function trend(userId, days = 7, endDate = new Date()) {
    const result = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = U.addDays(U.startOfDay(endDate), -i);
      const stats = daily(userId, d);
      result.push({ date: d, label: U.formatDate(d, { weekday: 'short' }), ...stats });
    }
    return result;
  }

  function nextSchedule(userId, now = new Date()) {
    const all = DailyFlow.API.listSchedules(userId);
    return all.find((s) =>
      s.status === 'Upcoming' && new Date(s.endAt).getTime() > now.getTime()
    ) || null;
  }

  function upcoming(userId, limit = 5, now = new Date()) {
    return DailyFlow.API.listSchedules(userId)
      .filter((s) => s.status === 'Upcoming' && new Date(s.startAt) >= new Date(now.getFullYear(), now.getMonth(), now.getDate()))
      .slice(0, limit);
  }

  return { summarize, daily, weekly, categoryBreakdown, trend, nextSchedule, upcoming };
})();
