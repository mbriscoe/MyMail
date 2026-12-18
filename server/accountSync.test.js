import { test } from "node:test";
import assert from "node:assert/strict";
import { syncAccounts } from "./accountSync.js";

test("one Gmail failure does not discard other accounts or block calendar/contacts", async () => {
  const accounts = [{ id: "gmail", type: "google", email: "gmail@example.com" }, { id: "imap", type: "imap", email: "imap@example.com" }];
  const result = await syncAccounts(accounts, {
    safe: (a) => ({ id: a.id, email: a.email }),
    loadMail: async (a) => { if (a.id === "gmail") throw new Error("Rate limit"); return [{ id: "mail", account: a.id }]; },
    loadGoogleData: async (a) => ({ events: [{ id: "event", account: a.id }], contacts: [{ id: "contact", account: a.id }] }),
    describeError: (e) => e.message,
  });
  assert.deepEqual(result.synced, { mail: ["imap"], calendar: ["gmail"], contacts: ["gmail"] });
  assert.equal(result.messages[0].account, "imap");
  assert.equal(result.accounts[0].mailSyncError, "Rate limit");
  assert.equal(result.accounts[1].mailSyncError, null);
  assert.equal(result.events.length, 1);
  assert.equal(result.errors[0].accountId, "gmail");
});
test("calendar errors preserve successful mail; mail-only sync skips other services", async () => {
  const accounts = [{ id: "gmail", type: "google", email: "gmail@example.com" }];
  const options = {
    safe: (a) => a, loadMail: async () => [{ id: "mail" }],
    loadGoogleData: async () => { throw new Error("Calendar offline"); },
    describeError: (e) => e.message,
  };
  const full = await syncAccounts(accounts, options);
  assert.deepEqual(full.synced, { mail: ["gmail"], calendar: [], contacts: [] });
  assert.equal(full.messages.length, 1);
  const mail = await syncAccounts(accounts, { ...options, mailOnly: true });
  assert.equal(mail.errors, undefined);
  assert.equal(mail.events, undefined);
});
