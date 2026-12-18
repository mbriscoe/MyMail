export function reminderLabel(reminder) {
  const minutes = Number(reminder.minutes);
  const when =
    minutes === 0
      ? "At start time"
      : minutes % 1440 === 0
        ? `${minutes / 1440} day(s) before`
        : minutes % 60 === 0
          ? `${minutes / 60} hour(s) before`
          : `${minutes} minutes before`;
  return `${when}${reminder.method === "email" ? " · Google email" : " · Notification"}`;
}

export function dueReminders(events, now, delivered = {}) {
  const seen = new Set();
  return events.flatMap((event) => {
    const start = event.startAt
      ? new Date(event.startAt).getTime()
      : new Date(
          `${event.date}T${event.time === "All day" ? "09:00" : event.time}:00`,
        ).getTime();
    return (event.reminders?.overrides || []).flatMap((reminder) => {
      if (reminder.method !== "popup") return [];
      const due = start - Number(reminder.minutes) * 60000;
      const key = `${event.account || "local"}:${event.id}:${start}:${reminder.minutes}`;
      if (seen.has(key)) return [];
      seen.add(key);
      // Catch reminders after a brief sleep/restart, without replaying old events.
      return Number.isFinite(due) &&
        due <= now &&
        now - due < 15 * 60000 &&
        now <= start + 60000 &&
        !delivered[key]
        ? [{ key, event }]
        : [];
    });
  });
}
