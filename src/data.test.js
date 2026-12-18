import { test } from "node:test";
import assert from "node:assert/strict";
import {
  initialMail,
  initialContacts,
  initialEvents,
  removeDemoRecords,
} from "./data.js";

test("new profiles start without sample mail, contacts or events", () => {
  assert.deepEqual([initialMail, initialContacts, initialEvents], [[], [], []]);
});
test("cleanup removes legacy sample mail and demo sends in every folder", () => {
  const fixtures = ["Inbox", "Sent", "Archive", "Trash"].map(
    (folder, index) => ({ id: String(index + 1), account: "work", folder }),
  );
  fixtures.push({
    id: "12",
    account: "work",
    folder: "Drafts",
    body: "Hi team, I’ve been thinking about our next sprint…",
  });
  fixtures.push({ id: "old-demo-send", account: "personal", folder: "Sent" });
  assert.deepEqual(removeDemoRecords("messages", fixtures), []);
});
test("cleanup preserves imported mail and actual outgoing mail", () => {
  const real = [
    {
      id: "INBOX:23",
      account: "connected-account",
      live: true,
      subject: "Real mail",
    },
    {
      id: "outgoing-uuid",
      account: "connected-account",
      folder: "Sent",
      body: "My message",
    },
    { id: "1", account: "work", live: true },
  ];
  assert.deepEqual(removeDemoRecords("messages", real), real);
});
test("user-written and edited drafts survive the legacy fake account cleanup", () => {
  const drafts = [
    {
      id: "my-draft",
      folder: "Drafts",
      account: "work",
      name: "Alex Morgan",
      email: "alex@studio.co",
      body: "My actual draft",
      attachments: [{ filename: "notes.txt", content: "aGVsbG8=" }],
      cc: "person@example.com",
    },
    {
      id: "12",
      folder: "Drafts",
      account: "personal",
      body: "I replaced the original sample with my own writing",
    },
  ];
  const result = removeDemoRecords("messages", drafts);
  assert.equal(result.length, 2);
  assert.equal(result[0].account, "local");
  assert.equal(result[0].email, "");
  assert.equal(result[0].name, "Me");
  assert.equal(result[0].body, drafts[0].body);
  assert.deepEqual(result[0].attachments, drafts[0].attachments);
  assert.equal(result[0].cc, drafts[0].cc);
  assert.equal(result[1].body, drafts[1].body);
});
test("only matching sample contacts and calendar events are removed", () => {
  const realContact = { id: "c1", email: "my-contact@example.com" },
    liveContact = { id: "c1", email: "olivia@layers.design", live: true };
  assert.deepEqual(
    removeDemoRecords("contacts", [
      { id: "c1", email: "olivia@layers.design" },
      realContact,
      liveContact,
      { id: "local-no-email", name: "A friend" },
    ]),
    [realContact, liveContact, { id: "local-no-email", name: "A friend" }],
  );
  const realEvent = { id: "e1", title: "My appointment" },
    liveEvent = { id: "e1", title: "Brand direction with Olivia", live: true };
  assert.deepEqual(
    removeDemoRecords("events", [
      { id: "e1", title: "Brand direction with Olivia" },
      realEvent,
      liveEvent,
    ]),
    [realEvent, liveEvent],
  );
});
test("migration is repeatable and malformed entries do not discard valid records", () => {
  const record = { id: "real", account: "my-account", subject: "Keep this" };
  const once = removeDemoRecords("messages", [
    null,
    record,
    { id: "sample", account: "work" },
  ]);
  assert.deepEqual(once, [record]);
  assert.deepEqual(removeDemoRecords("messages", once), once);
  assert.deepEqual(removeDemoRecords("events", null), []);
});
