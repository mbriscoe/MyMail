import { dateKey } from "./agenda.js";

export const timeKey = date => `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;

export function initialEventTiming(event, date, time = "09:00", selection) {
  const startDate = event?.date || date;
  const startTime = event?.time === "All day" || time === "All day" ? "09:00" : event?.time || time;
  const duration = event?.time === "All day" ? 60 : Number(event?.duration || selection?.duration) || 60;
  const end = new Date(new Date(`${startDate}T${startTime}:00`).getTime() + duration * 60000);
  return { date: startDate, time: startTime, endDate: dateKey(end), endTime: timeKey(end) };
}

export function durationFromEnd({ date, time, endDate, endTime }) {
  const start = new Date(`${date}T${time}:00`);
  const end = new Date(`${endDate}T${endTime}:00`);
  if (![date, endDate].every(value => /^\d{4}-\d{2}-\d{2}$/.test(value || "")) ||
      ![time, endTime].every(value => /^([01]\d|2[0-3]):[0-5]\d$/.test(value || "")) ||
      !Number.isFinite(+start) || !Number.isFinite(+end) ||
      dateKey(start) !== date || dateKey(end) !== endDate) {
    throw new Error("Enter valid start and end dates and times");
  }
  const duration = (end - start) / 60000;
  if (duration <= 0) throw new Error("End time must be after the start time. For overnight events, choose the following end date.");
  if (duration > 525600) throw new Error("Events cannot be longer than one year");
  return duration;
}
