import React from "react";
import { reminderLabel } from "./eventDetails.js";
import { cleanEditorHtml } from "./mailHtml.js";
import { initialEventTiming } from "./eventTiming.js";
function safeLink(value) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}
export default function EventDetails({ event }) {
  const end = event.time === "All day" ? null : initialEventTiming(event, event.date);
  const meeting = safeLink(event.meetingLink),
    location = safeLink(event.location),
    google = safeLink(event.htmlLink);
  return (
    <dl className="event-details">
      <div>
        <dt>When</dt>
        <dd>
          {event.date}
          {event.time === "All day"
            ? ` · All day${event.lastDate && event.lastDate !== event.date ? ` through ${event.lastDate}` : ""}`
            : ` · ${event.time} – ${end.endDate !== event.date ? `${end.endDate} ` : ""}${end.endTime}`}
        </dd>
      </div>
      {event.location && (
        <div>
          <dt>Location</dt>
          <dd>
            {location ? (
              <a href={location} target="_blank" rel="noreferrer">
                {event.location}
              </a>
            ) : (
              event.location
            )}
          </dd>
        </div>
      )}
      {meeting && (
        <div>
          <dt>Video meeting</dt>
          <dd>
            <a href={meeting} target="_blank" rel="noreferrer">
              Join meeting
            </a>
          </dd>
        </div>
      )}
      {event.description && (
        <div>
          <dt>Description</dt>
          {event.live ? (
            <dd
              className="event-description"
              dangerouslySetInnerHTML={{
                __html: cleanEditorHtml(event.description),
              }}
            />
          ) : (
            <dd className="event-description">{event.description}</dd>
          )}
        </div>
      )}
      <div>
        <dt>Reminders</dt>
        <dd>
          {event.reminders?.useDefault
            ? "Google Calendar defaults"
            : event.reminders?.overrides?.length
              ? event.reminders.overrides.map((r, i) => (
                  <p key={i}>{reminderLabel(r)}</p>
                ))
              : "No reminders"}
        </dd>
      </div>
      <div>
        <dt>Show as</dt>
        <dd>
          {event.transparency === "transparent" ? "Free" : "Busy"} ·{" "}
          {event.visibility && event.visibility !== "default"
            ? event.visibility
            : "Calendar default visibility"}
        </dd>
      </div>
      {event.organizer && (
        <div>
          <dt>Organiser</dt>
          <dd>{event.organizer.displayName || event.organizer.email}</dd>
        </div>
      )}
      {!!event.attendees?.length && (
        <div>
          <dt>Guests ({event.attendees.length})</dt>
          <dd>
            {event.attendees.map((guest, i) => (
              <p key={i}>
                {guest.displayName || guest.email} ·{" "}
                {{
                  accepted: "Accepted",
                  declined: "Declined",
                  tentative: "Maybe",
                  needsAction: "Awaiting response",
                }[guest.responseStatus] || "Awaiting response"}
              </p>
            ))}
          </dd>
        </div>
      )}
      {event.recurring && (
        <div>
          <dt>Repeats</dt>
          <dd>Part of a recurring event. Edits apply to this occurrence.</dd>
        </div>
      )}
      <div>
        <dt>Calendar</dt>
        <dd>
          {event.live ? "Google Calendar" : "Saved on this device"}
          {google && (
            <>
              {" "}
              ·{" "}
              <a href={google} target="_blank" rel="noreferrer">
                Open in Google Calendar
              </a>
            </>
          )}
        </dd>
      </div>
    </dl>
  );
}
