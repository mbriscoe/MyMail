import { calendarDays, dateKey } from "./agenda.js";

export function periodDays(date, view) {
  if (view === "month") return calendarDays(date);
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  if (view === "week") start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  return Array.from({ length: view === "week" ? 7 : 1 }, (_, index) =>
    new Date(start.getFullYear(), start.getMonth(), start.getDate() + index),
  );
}

export function movePeriod(date, view, direction) {
  const next = new Date(date);
  if (view === "month") {
    next.setDate(1);
    next.setMonth(next.getMonth() + direction);
    next.setDate(Math.min(date.getDate(), new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()));
  } else next.setDate(next.getDate() + direction * (view === "week" ? 7 : 1));
  return next;
}

export function periodTitle(date, view) {
  if (view === "month") return date.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  if (view === "day") return date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const days = periodDays(date, view);
  const format = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return format.formatRange(days[0], days[6]);
}

// Clip timed events to a local calendar day, including overnight events.
export function daySchedule(events, day) {
  const key = dateKey(day);
  const start = new Date(`${key}T00:00:00`);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  const allDay = events.filter(e => e.time === "All day" && e.date <= key && (e.lastDate || e.date) >= key);
  const timed = events.filter(e => e.time !== "All day").flatMap(event => {
    const from = new Date(event.startAt || `${event.date}T${event.time || "09:00"}:00`);
    const to = new Date(from.getTime() + (Number(event.duration) || 60) * 60000);
    if (!Number.isFinite(from.getTime()) || from >= end || to <= start) return [];
    const begin = from < start ? 0 : from.getHours() * 60 + from.getMinutes();
    const finish = to >= end ? 1440 : to.getHours() * 60 + to.getMinutes();
    return [{ event, begin, finish, lane: 0, lanes: 1 }];
  }).sort((a, b) => a.begin - b.begin || b.finish - a.finish);
  // Share horizontal space between overlapping appointments.
  let group = [], laneEnds = [], groupEnd = -1;
  const finishGroup = () => group.forEach(item => { item.lanes = laneEnds.length; });
  for (const item of timed) {
    if (item.begin >= groupEnd) {
      finishGroup();
      group = []; laneEnds = []; groupEnd = -1;
    }
    let lane = laneEnds.findIndex(end => end <= item.begin);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = item.finish;
    item.lane = lane;
    group.push(item);
    groupEnd = Math.max(groupEnd, item.finish);
  }
  finishGroup();
  return { allDay, timed };
}
