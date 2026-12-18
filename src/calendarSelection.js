import { dateKey } from "./agenda.js";

export function selectionRange(anchor, focus) {
  const ordered = [anchor, focus].sort((a, b) => a.date.localeCompare(b.date) || (a.minute || 0) - (b.minute || 0));
  const [first, last] = ordered;
  if (anchor.kind === "day") return { date: first.date, lastDate: last.date, time: "All day" };
  const start = new Date(`${first.date}T00:00:00`);
  start.setMinutes(first.minute);
  const end = new Date(`${last.date}T00:00:00`);
  end.setMinutes(last.minute + 15);
  return {
    date: dateKey(start),
    time: `${String(start.getHours()).padStart(2, "0")}:${String(start.getMinutes()).padStart(2, "0")}`,
    duration: (end - start) / 60000,
  };
}

export function selectionMinutes(range, day) {
  const start = new Date(`${range.date}T${range.time}:00`);
  const end = new Date(start.getTime() + range.duration * 60000);
  const from = new Date(`${day}T00:00:00`);
  const to = new Date(from);
  to.setDate(to.getDate() + 1);
  if (start >= to || end <= from) return null;
  return { begin: start < from ? 0 : start.getHours() * 60 + start.getMinutes(), finish: end >= to ? 1440 : end.getHours() * 60 + end.getMinutes() };
}
