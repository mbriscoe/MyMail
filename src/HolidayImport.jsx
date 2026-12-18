import React, { useEffect, useState } from "react";
import { HOLIDAY_REGIONS, holidayEvents } from "./holidays.js";

export default function HolidayImport({ load, events, year: initialYear, region, onRegion, onImport }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [year, setYear] = useState(String(initialYear));
  useEffect(() => {
    let active = true;
    setError("");
    setData(null);
    load("holidays/uk").then(result => { if (active) setData(result); })
      .catch(error => { if (active) setError(error.message); });
    return () => { active = false; };
  }, [load, attempt]);
  const years = [...new Set((data?.[region]?.events || []).map(event => event.date.slice(0, 4)))].sort();
  const selectedYear = years.includes(year) ? year : years.includes(String(new Date().getFullYear())) ? String(new Date().getFullYear()) : years[years.length - 1];
  const holidays = data ? holidayEvents(data, region, selectedYear) : [];
  const existing = new Set(events.map(event => event.id));
  const count = holidays.filter(event => !existing.has(event.id)).length;
  return (
    <div className="modal-content holiday-import">
      <p>Import official UK bank holidays as all-day events. Choose a region and year.</p>
      <p className="fine-print">Saved in MyMail on this device. Repeating an import skips holidays already added.</p>
      {error ? <div role="alert"><p>{error}</p><button className="secondary" onClick={() => setAttempt(attempt + 1)}>Try again</button></div>
        : !data ? <p role="status">Loading holidays from GOV.UK…</p>
        : <>
          <div className="holiday-import-options">
            <label>Region<select autoFocus aria-label="Holiday region" value={region} onChange={event => onRegion(event.target.value)}>
              {Object.entries(HOLIDAY_REGIONS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select></label>
            <label>Year<select aria-label="Holiday year" value={selectedYear || ""} onChange={event => setYear(event.target.value)}>
              {years.map(year => <option key={year}>{year}</option>)}
            </select></label>
          </div>
          <ul className="holiday-preview" aria-label="Holidays to import">
            {holidays.map(event => <li key={event.id}><span>{event.title}</span><time dateTime={event.date}>{new Date(`${event.date}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</time></li>)}
          </ul>
          <p className="fine-print" role="status">{holidays.length - count} already imported · {count} to add</p>
          <button className="primary" disabled={!count} onClick={() => onImport(holidays, Number(selectedYear))}>{count ? `Import ${count} ${count === 1 ? "holiday" : "holidays"}` : "Already imported"}</button>
        </>}
      <p className="fine-print">Source: <a href="https://www.gov.uk/bank-holidays" target="_blank" rel="noreferrer">GOV.UK bank holidays</a></p>
    </div>
  );
}
