import { clamp, COLLAPSED_COLUMN_WIDTH } from "./layout.js";

export const DEFAULT_AGENDA_WIDTH = 280;
export function agendaSizing(preferred, viewport, collapsed = {}) {
  const min = 200;
  const max = Math.max(
    min,
    Math.min(
      480,
      viewport -
        68 -
        (collapsed.sidebar ? COLLAPSED_COLUMN_WIDTH : 180) -
        (collapsed.messages ? COLLAPSED_COLUMN_WIDTH : 260) -
        (viewport - min >= 980 ? 300 : 220),
    ),
  );
  return {
    min,
    max,
    width: clamp(
      Number.isFinite(preferred) ? preferred : DEFAULT_AGENDA_WIDTH,
      min,
      max,
    ),
  };
}
export function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function calendarDays(month) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  return Array.from(
    { length: 42 },
    (_, index) =>
      new Date(first.getFullYear(), first.getMonth(), 1 - offset + index),
  );
}
export function rangeEnd(start, range) {
  const end = new Date(start);
  if (range === "month") {
    const day = end.getDate();
    end.setDate(1);
    end.setMonth(end.getMonth() + 1);
    end.setDate(
      Math.min(
        day,
        new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate(),
      ),
    );
  } else end.setDate(end.getDate() + (range === "week" ? 7 : 1));
  return end;
}
export function agendaEvents(events, start, range) {
  const first = dateKey(start),
    last = dateKey(rangeEnd(start, range));
  return events
    .filter(
      (event) => (event.lastDate || event.date) >= first && event.date < last,
    )
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.time === "All day" ? "" : a.time || "").localeCompare(
          b.time === "All day" ? "" : b.time || "",
        ) ||
        (a.title || "").localeCompare(b.title || ""),
    );
}
