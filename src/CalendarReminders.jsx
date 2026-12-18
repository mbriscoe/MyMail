import React, { useEffect, useState } from "react";
import { dueReminders } from "./eventDetails.js";
export default function CalendarReminders({ events, onOpen }) {
  const [alerts, setAlerts] = useState([]);
  useEffect(() => {
    const check = () => {
      let delivered = {};
      try {
        delivered =
          JSON.parse(localStorage.getItem("mymail-reminders-delivered")) || {};
      } catch {}
      const now = Date.now(),
        due = dueReminders(events, now, delivered);
      if (!due.length) return;
      for (const { key, event } of due) {
        delivered[key] = now;
        window.mymailDesktop?.showReminder?.({
          title: event.title,
          body: `${event.date} · ${event.time}${event.location ? ` · ${event.location}` : ""}`,
        });
      }
      delivered = Object.fromEntries(
        Object.entries(delivered).filter(
          ([, time]) => now - time < 32 * 86400000,
        ),
      );
      try {
        localStorage.setItem(
          "mymail-reminders-delivered",
          JSON.stringify(delivered),
        );
      } catch {}
      setAlerts((previous) => [...previous, ...due]);
    };
    check();
    const timer = setInterval(check, 15000);
    return () => clearInterval(timer);
  }, [events]);
  if (!alerts.length) return null;
  return (
    <aside
      className="calendar-reminder-alerts"
      aria-label="Calendar reminders"
      role="region"
    >
      {alerts.map(({ key, event }) => (
        <div className="calendar-reminder-alert" key={key} role="alert">
          <strong>Calendar reminder</strong>
          <p>{event.title}</p>
          <small>
            {event.date} · {event.time}
          </small>
          <div>
            <button
              className="secondary"
              onClick={() => {
                onOpen(event);
                setAlerts((a) => a.filter((x) => x.key !== key));
              }}
            >
              View event
            </button>
            <button
              className="text-button"
              onClick={() => setAlerts((a) => a.filter((x) => x.key !== key))}
            >
              Dismiss
            </button>
          </div>
        </div>
      ))}
    </aside>
  );
}
