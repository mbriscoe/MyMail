// Empty defaults: connected accounts supply mail, contacts and calendar events.
export const initialMail = [];
export const initialContacts = [];
export const initialEvents = [];

const legacyAccounts = new Set(["work", "personal"]);
const sampleContactEmails = {
  c1: "olivia@layers.design",
  c2: "james@studio.co",
  c3: "sophie@gmail.com",
  c4: "daniel@layers.design",
  c5: "emma@studio.co",
};
const sampleEventTitles = {
  e1: "Brand direction with Olivia",
  e2: "Product design sync",
  e3: "A little time to focus",
  e4: "Website launch review",
  e5: "Coffee with Sophie",
};

// Clean older profiles without clearing storage or changing provider data.
// Older builds also assigned user-written drafts to the fake Work account.
export function removeDemoRecords(kind, records) {
  if (!Array.isArray(records)) return [];
  return records.flatMap((record) => {
    if (!record || typeof record !== "object") return [];
    if (record.live) return [record];
    if (kind === "messages" && legacyAccounts.has(record.account)) {
      const sampleDraft =
        record.id === "12" &&
        record.body === "Hi team, I’ve been thinking about our next sprint…";
      if (record.folder === "Drafts" && !sampleDraft) {
        return [
          {
            ...record,
            account: "local",
            name: "Me",
            email: record.email === "alex@studio.co" ? "" : record.email,
          },
        ];
      }
      return [];
    }
    if (
      kind === "contacts" &&
      sampleContactEmails[record.id] &&
      sampleContactEmails[record.id] === record.email
    )
      return [];
    if (
      kind === "events" &&
      sampleEventTitles[record.id] &&
      sampleEventTitles[record.id] === record.title
    )
      return [];
    return [record];
  });
}
