const dayKey = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function eventBody(input, { patch = false } = {}) {
  const {
    title,
    date,
    time,
    duration,
    location = "",
    description = "",
  } = input;
  const allDay = input.allDay === true || input.allDay === "true";
  const start = new Date(`${date}T${allDay ? "00:00" : time}:00`);
  if (
    !title?.trim() ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date || "") ||
    !Number.isFinite(+start) ||
    dayKey(start) !== date ||
    (!allDay &&
      (!Number.isFinite(Number(duration)) ||
        Number(duration) <= 0 ||
        Number(duration) > 525600))
  )
    throw new Error("Enter a title, valid date, time and duration");
  let end = new Date(+start + Number(duration) * 60000);
  if (allDay) {
    end = new Date(`${input.lastDate || date}T00:00:00`);
    if (
      !Number.isFinite(+end) ||
      dayKey(end) !== (input.lastDate || date) ||
      end < start
    )
      throw new Error("Last day must be on or after the start date");
    end.setDate(end.getDate() + 1);
  }
  const body = {
    summary: title.trim(),
    location,
    description,
    start: allDay ? { date } : { dateTime: start.toISOString() },
    end: allDay ? { date: dayKey(end) } : { dateTime: end.toISOString() },
  };
  if (patch) {
    // Google PATCH merges nested objects; clear the previous representation.
    for (const boundary of [body.start, body.end]) {
      if (allDay) {
        boundary.dateTime = null;
        boundary.timeZone = null;
      } else boundary.date = null;
    }
  }
  if (input.transparency !== undefined) {
    if (!["opaque", "transparent"].includes(input.transparency))
      throw new Error("Invalid availability");
    body.transparency = input.transparency;
  }
  if (input.visibility !== undefined) {
    if (
      !["default", "public", "private", "confidential"].includes(
        input.visibility,
      )
    )
      throw new Error("Invalid visibility");
    body.visibility = input.visibility;
  }
  if (input.reminders !== undefined) {
    const reminders =
      typeof input.reminders === "string"
        ? JSON.parse(input.reminders)
        : input.reminders;
    const overrides = reminders?.overrides || [];
    if (
      !Array.isArray(overrides) ||
      overrides.length > 5 ||
      overrides.some(
        (r) =>
          !["popup", "email"].includes(r.method) ||
          r.minutes === "" ||
          !Number.isInteger(Number(r.minutes)) ||
          Number(r.minutes) < 0 ||
          Number(r.minutes) > 40320,
      )
    )
      throw new Error(
        "Reminders must be between 0 and 40320 minutes before the event (maximum 5)",
      );
    body.reminders = reminders.useDefault
      ? { useDefault: true }
      : {
          useDefault: false,
          overrides: overrides.map((r) => ({
            method: r.method,
            minutes: Number(r.minutes),
          })),
        };
  }
  return body;
}

export function mapEvent(e, a) {
  const date = new Date(e.start.dateTime || `${e.start.date}T00:00:00`);
  const end = new Date(e.end.dateTime || `${e.end.date}T00:00:00`);
  const last = new Date(end);
  if (e.start.date) last.setDate(last.getDate() - 1);
  return {
    id: e.id,
    title: e.summary || "(Untitled event)",
    date: e.start.date || dayKey(date),
    time: e.start.dateTime ? date.toTimeString().slice(0, 5) : "All day",
    startAt: e.start.dateTime || undefined,
    lastDate: e.start.date ? dayKey(last) : undefined,
    duration: Math.max(0, Math.round((end - date) / 60000)),
    location: e.location || "",
    description: e.description || "",
    transparency: e.transparency || "opaque",
    visibility: e.visibility || "default",
    reminders: e.reminders || { useDefault: true },
    meetingLink:
      e.hangoutLink ||
      e.conferenceData?.entryPoints?.find((p) => p.entryPointType === "video")
        ?.uri ||
      "",
    organizer: e.organizer,
    attendees: e.attendees || [],
    recurring: Boolean(e.recurringEventId || e.recurrence?.length),
    htmlLink: e.htmlLink || "",
    color: "green",
    live: true,
    account: a.id,
  };
}
