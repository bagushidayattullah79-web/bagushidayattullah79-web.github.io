/**
 * DailyFlow — Calendar View (FR-06, PRD 3.3)
 * Daily (per jam), Weekly (7 kolom), Monthly (kalender bulan).
 * Klik slot kosong -> membuat jadwal dengan waktu terisi otomatis.
 */
window.DailyFlow = window.DailyFlow || {};

DailyFlow.Calendar = (() => {
  const U = DailyFlow.Utils;
  const C = DailyFlow.Config;
  const HOUR_HEIGHT = 64;

  function eventsOfDay(userId, date) {
    return DailyFlow.API.listSchedules(userId, { date: U.toDateInput(date) });
  }

  function minutesOfDay(iso) {
    const [hh, mm] = U.toTimeInput(iso).split(':').map(Number);
    return hh * 60 + mm;
  }

  function layoutDayEvents(events, startHour, endHour) {
    const minVisible = startHour * 60;
    const maxVisible = (endHour + 1) * 60;
    const items = events
      .map((e) => ({
        event: e,
        s: Math.max(minVisible, minutesOfDay(e.startAt)),
        en: Math.min(maxVisible, minutesOfDay(e.endAt))
      }))
      .filter((x) => x.en > x.s)
      .sort((a, b) => a.s - b.s || a.en - b.en);

    const clusters = [];
    let current = [], clusterEnd = -Infinity;
    items.forEach((item) => {
      if (current.length && item.s >= clusterEnd) {
        clusters.push(current);
        current = [];
        clusterEnd = -Infinity;
      }
      current.push(item);
      clusterEnd = Math.max(clusterEnd, item.en);
    });
    if (current.length) clusters.push(current);

    const positioned = [];
    clusters.forEach((cluster) => {
      const colEnds = [];
      cluster.forEach((item) => {
        let col = colEnds.findIndex((end) => end <= item.s);
        if (col === -1) {
          col = colEnds.length;
          colEnds.push(item.en);
        } else {
          colEnds[col] = item.en;
        }
        item.col = col;
      });
      const totalCols = colEnds.length;
      cluster.forEach((item) => {
        positioned.push({
          event: item.event,
          top: ((item.s / 60) - startHour) * HOUR_HEIGHT,
          height: Math.max(26, ((item.en - item.s) / 60) * HOUR_HEIGHT - 2),
          col: item.col,
          totalCols
        });
      });
    });
    return positioned;
  }

  function eventBlock(p, compact) {
    const e = p.event;
    const color = U.category(e.category).color;
    const widthPct = 100 / p.totalCols;
    const leftPct = p.col * widthPct;
    const isDone = e.status === 'Completed';
    return `
      <button type="button" class="cal-event ${compact ? 'compact' : ''} ${isDone ? 'is-done' : ''}"
        data-action="edit-schedule" data-id="${U.escapeHtml(e.id)}"
        style="top:${p.top}px;height:${p.height}px;left:calc(${leftPct}% + 3px);width:calc(${widthPct}% - 6px);--event-color:${color}"
        title="${U.escapeHtml(e.title)} · ${U.formatTime(e.startAt)}–${U.formatTime(e.endAt)}">
        <span class="cal-event-title">${U.escapeHtml(e.title)}</span>
        <span class="cal-event-time">${U.formatTime(e.startAt)}–${U.formatTime(e.endAt)}</span>
      </button>`;
  }

  function hourLabels(startHour, endHour) {
    let html = '';
    for (let h = startHour; h <= endHour; h++) {
      html += `<div class="cal-hour-label" style="height:${HOUR_HEIGHT}px">${String(h).padStart(2, '0')}:00</div>`;
    }
    return html;
  }

  function gridLines(startHour, endHour, dateStr) {
    let html = '';
    for (let h = startHour; h <= endHour; h++) {
      html += `<div class="cal-hour-cell" style="height:${HOUR_HEIGHT}px" data-action="slot-create" data-date="${dateStr}" data-hour="${h}"></div>`;
    }
    return html;
  }

  function renderDaily(userId, date) {
    const events = eventsOfDay(userId, date);
    const positioned = layoutDayEvents(events, C.CALENDAR_START_HOUR, C.CALENDAR_END_HOUR);
    const dateStr = U.toDateInput(date);
    const totalHeight = (C.CALENDAR_END_HOUR - C.CALENDAR_START_HOUR + 1) * HOUR_HEIGHT;

    return `
      <div class="calendar-daily">
        <div class="cal-time-axis">${hourLabels(C.CALENDAR_START_HOUR, C.CALENDAR_END_HOUR)}</div>
        <div class="cal-day-track" style="height:${totalHeight}px">
          <div class="cal-hour-grid">${gridLines(C.CALENDAR_START_HOUR, C.CALENDAR_END_HOUR, dateStr)}</div>
          ${positioned.map((p) => eventBlock(p, false)).join('')}
        </div>
      </div>`;
  }

  function renderWeekly(userId, anchor) {
    const start = U.startOfWeek(anchor);
    const days = Array.from({ length: 7 }, (_, i) => U.addDays(start, i));
    const dateStr = U.toDateInput(anchor);
    const totalHeight = (C.CALENDAR_END_HOUR - C.CALENDAR_START_HOUR + 1) * HOUR_HEIGHT;
    const todayStr = U.toDateInput(new Date());

    const header = days.map((d) => `
      <div class="cal-week-head ${U.toDateInput(d) === todayStr ? 'today' : ''}">
        <span class="cal-week-day">${U.formatDate(d, { weekday: 'short' })}</span>
        <button type="button" class="cal-week-num" data-action="goto-day" data-date="${U.toDateInput(d)}">${U.tzParts(d).day}</button>
      </div>`).join('');

    const columns = days.map((d) => {
      const positioned = layoutDayEvents(eventsOfDay(userId, d), C.CALENDAR_START_HOUR, C.CALENDAR_END_HOUR);
      const ds = U.toDateInput(d);
      return `
        <div class="cal-week-col ${ds === todayStr ? 'today' : ''}" style="height:${totalHeight}px">
          <div class="cal-hour-grid">${gridLines(C.CALENDAR_START_HOUR, C.CALENDAR_END_HOUR, ds)}</div>
          ${positioned.map((p) => eventBlock(p, true)).join('')}
        </div>`;
    }).join('');

    return `
      <div class="calendar-weekly">
        <div class="cal-week-header">
          <div class="cal-week-corner"></div>${header}
        </div>
        <div class="cal-week-body">
          <div class="cal-time-axis">${hourLabels(C.CALENDAR_START_HOUR, C.CALENDAR_END_HOUR)}</div>
          <div class="cal-week-cols">${columns}</div>
        </div>
      </div>`;
  }

  function renderMonthly(userId, anchor) {
    const first = U.startOfMonth(anchor);
    const gridStart = U.startOfWeek(first);
    const todayStr = U.toDateInput(new Date());
    let html = '<div class="calendar-monthly"><div class="cal-month-weekdays">';
    ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].forEach((d) => {
      html += `<div>${d}</div>`;
    });
    html += '</div><div class="cal-month-grid">';

    for (let i = 0; i < 42; i++) {
      const day = U.addDays(gridStart, i);
      const ds = U.toDateInput(day);
      const inMonth = U.toDateInput(day).slice(0, 7) === U.toDateInput(anchor).slice(0, 7);
      const events = eventsOfDay(userId, day);
      const shown = events.slice(0, 3);
      const more = events.length - shown.length;

      html += `
        <div class="cal-month-cell ${inMonth ? '' : 'outside'} ${ds === todayStr ? 'today' : ''}"
             data-action="goto-day" data-date="${ds}">
          <div class="cal-month-date">${U.tzParts(day).day}</div>
          <div class="cal-month-events">
            ${shown.map((e) => `
              <button type="button" class="cal-month-pill" data-action="edit-schedule" data-id="${U.escapeHtml(e.id)}"
                style="--event-color:${U.category(e.category).color}" title="${U.escapeHtml(e.title)}">
                ${U.formatTime(e.startAt)} ${U.escapeHtml(e.title)}
              </button>`).join('')}
            ${more > 0 ? `<span class="cal-month-more">+${more} lainnya</span>` : ''}
          </div>
        </div>`;
    }
    html += '</div></div>';
    return html;
  }

  function render(userId, view, anchor) {
    let title = '';
    let body = '';
    if (view === 'daily') {
      title = U.formatDate(anchor);
      body = renderDaily(userId, anchor);
    } else if (view === 'weekly') {
      const start = U.startOfWeek(anchor);
      const end = U.addDays(start, 6);
      title = `${U.formatShortDate(start)} – ${U.formatShortDate(end)} ${end.getFullYear()}`;
      body = renderWeekly(userId, anchor);
    } else {
      title = U.formatDate(anchor, { month: 'long', year: 'numeric' });
      body = renderMonthly(userId, anchor);
    }
    return { title, body };
  }

  function navigate(view, anchor, direction) {
    const step = view === 'daily' ? 1 : view === 'weekly' ? 7 : 0;
    if (view === 'monthly') {
      const p = U.tzParts(anchor);
      const monthDate = new Date(Date.UTC(p.year, p.month - 1 + direction, 1));
      return new Date(U.fromLocalInputs(
        `${monthDate.getUTCFullYear()}-${String(monthDate.getUTCMonth() + 1).padStart(2, '0')}-01`, '12:00'
      ));
    }
    return U.addDays(anchor, step * direction);
  }

  return { render, navigate, HOUR_HEIGHT };
})();
