export const HOLIDAY_REGIONS = {
  "england-and-wales": "England and Wales",
  scotland: "Scotland",
  "northern-ireland": "Northern Ireland",
};

export function holidayEvents(data, region, year) {
  if (!Object.hasOwn(HOLIDAY_REGIONS, region)) return [];
  return (data[region]?.events || [])
    .filter(event => event.date.startsWith(`${year}-`))
    .map(event => ({
      // Shared holidays keep the same ID when importing another UK region.
      id: `govuk-holiday:${event.date}:${event.title.trim().toLowerCase()}`,
      title: event.title,
      date: event.date,
      lastDate: event.date,
      time: "All day",
      allDay: "true",
      duration: 1440,
      color: "purple",
      source: "govuk-bank-holidays",
      holidayRegion: region,
      description: [`UK bank holiday · ${HOLIDAY_REGIONS[region]}`, event.notes, "Source: https://www.gov.uk/bank-holidays"].filter(Boolean).join("\n"),
      transparency: "transparent",
      visibility: "default",
      reminders: { useDefault: false, overrides: [] },
    }));
}

export function mergeHolidays(existing, incoming) {
  const ids = new Set(existing.map(event => event.id));
  const added = incoming.filter(event => {
    if (ids.has(event.id)) return false;
    ids.add(event.id);
    return true;
  });
  return [...existing, ...added];
}
