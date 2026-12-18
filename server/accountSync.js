export async function syncAccounts(accounts, { mailOnly, safe, loadMail, loadGoogleData, describeError }) {
  const result = { accounts: [], messages: [], events: [], contacts: [] };
  const synced = { mail: [], calendar: [], contacts: [] }, errors = [];
  await Promise.all(accounts.map(async (account) => {
    try {
      const messages = await loadMail(account);
      result.messages.push(...messages);
      synced.mail.push(account.id);
    } catch (error) {
      errors.push({ accountId: account.id, email: account.email, area: "mail", message: describeError(error) });
    }
    // A mail quota error must not prevent this account's calendar/contacts sync.
    if (account.type === "google" && !mailOnly) {
      try {
        const data = await loadGoogleData(account);
        result.events.push(...data.events);
        result.contacts.push(...data.contacts);
        synced.calendar.push(account.id);
        synced.contacts.push(account.id);
      } catch (error) {
        errors.push({ accountId: account.id, email: account.email, area: "calendar and contacts", message: describeError(error) });
      }
    }
  }));
  result.accounts = accounts.map((account) => ({
    ...safe(account),
    mailSyncError: errors.find((error) => error.accountId === account.id && error.area === "mail")?.message || null,
  }));
  if (accounts.length) result.synced = synced;
  if (errors.length) result.errors = errors;
  if (mailOnly) {
    delete result.events;
    delete result.contacts;
  }
  return result;
}
