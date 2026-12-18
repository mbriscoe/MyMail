import { test } from "node:test";
import assert from "node:assert/strict";
import { createGmailQueue, syncGmail, isGmailQuotaError } from "./gmailSync.js";
import { gmailFolderOptions } from "./mailPaging.js";

test("Gmail fills the selected folder even when newer Spam and Sent dominate the account", async () => {
  const rows = [
    ...Array.from({ length: 60 }, (_, i) => ({ id: `spam-${i}`, labelIds: ["SPAM"] })),
    ...Array.from({ length: 70 }, (_, i) => ({ id: `inbox-${i}`, labelIds: ["INBOX"] })),
    ...Array.from({ length: 5 }, (_, i) => ({ id: `sent-${i}`, labelIds: ["SENT"] })),
  ];
  const downloaded = [];
  const g = { users: {
    getProfile: async () => ({ data: { historyId: "1" } }),
    messages: {
      list: async ({ labelIds, maxResults, pageToken }) => {
        const filtered = rows.filter((row) => !labelIds || labelIds.every((label) => row.labelIds.includes(label)));
        const offset = Number(pageToken || 0);
        // Simulate Gmail returning multiple pages for a folder.
        const page = filtered.slice(offset, offset + Math.min(20, maxResults));
        return { data: { messages: page, ...(offset + page.length < filtered.length ? { nextPageToken: String(offset + page.length) } : {}) } };
      },
      get: async ({ id }) => { downloaded.push(id); return { data: rows.find((row) => row.id === id) }; },
    },
  } };
  const state = {};
  let result = await syncGmail(g, state, 50, gmailFolderOptions("Inbox"));
  assert.equal(result.messages.length, 50);
  assert.ok(result.messages.every((m) => m.labelIds.includes("INBOX")));
  assert.equal(result.hasMore, true);
  result = await syncGmail(g, state, 100, gmailFolderOptions("Inbox"));
  assert.equal(result.messages.length, 70);
  assert.equal(result.hasMore, false);
  result = await syncGmail(g, state, 50, gmailFolderOptions("Sent"));
  assert.equal(result.messages.filter((m) => m.labelIds.includes("SENT")).length, 5);
  assert.equal(result.messages.filter((m) => m.labelIds.includes("INBOX")).length, 70);
  assert.equal(new Set(downloaded).size, downloaded.length);
  assert.equal(downloaded.some((id) => id.startsWith("spam")), false);
});

test("Gmail folder filters support special folders and user labels", () => {
  assert.deepEqual(gmailFolderOptions(), { labelIds: ["INBOX"] });
  assert.deepEqual(gmailFolderOptions("Drafts"), { labelIds: ["DRAFT"] });
  assert.deepEqual(gmailFolderOptions("Work", { Label_123: "Work" }), { labelIds: ["Label_123"] });
  assert.deepEqual(gmailFolderOptions("Starred"), { labelIds: ["STARRED"] });
  assert.match(gmailFolderOptions("Archive").q, /-in:inbox/);
});

function mailbox() {
  const downloads = [];
  let version = "1", ids = ["a", "b", "c"], history = [], expired = false;
  const g = { users: {
    getProfile: async () => ({ data: { historyId: version } }),
    history: { list: async () => {
      if (expired) throw { code: 404 };
      return { data: { history } };
    } },
    messages: {
      list: async ({ maxResults }) => ({ data: { messages: ids.slice(0, maxResults).map((id) => ({ id })), ...(ids.length > maxResults ? { nextPageToken: "more" } : {}) } }),
      get: async ({ id }) => { downloads.push(id); return { data: { id, labelIds: version === "1" ? ["INBOX", "UNREAD"] : ["INBOX"], raw: "mail" } }; },
    },
  } };
  return { g, downloads, change: () => { version = "2"; ids = ["d", "a", "b"]; history = [{ labelsRemoved: [{ message: { id: "a" } }], messagesDeleted: [{ message: { id: "c" } }] }]; }, expire: () => { version = "3"; expired = true; } };
}

test("unchanged Gmail sync reuses downloaded bodies; older mail only downloads additional IDs", async () => {
  const { g, downloads } = mailbox(), state = {};
  assert.equal((await syncGmail(g, state, 2)).hasMore, true);
  await syncGmail(g, state, 2);
  assert.deepEqual(downloads, ["a", "b"]);
  assert.equal((await syncGmail(g, state, 3)).hasMore, false);
  assert.deepEqual(downloads, ["a", "b", "c"]);
});

test("Gmail history refreshes changed flags, fetches new arrivals and removes deleted mail", async () => {
  const fixture = mailbox(), state = {};
  await syncGmail(fixture.g, state, 3);
  fixture.change();
  const result = await syncGmail(fixture.g, state, 3);
  assert.deepEqual(fixture.downloads, ["a", "b", "c", "d", "a"]);
  assert.deepEqual(result.messages.map((message) => message.id), ["d", "a", "b"]);
  assert.deepEqual(result.messages[1].labelIds, ["INBOX"]);
  assert.equal(state.cache.has("c"), false);
  fixture.expire();
  await syncGmail(fixture.g, state, 3);
  assert.deepEqual(fixture.downloads.slice(-3), ["d", "a", "b"]);
});

test("Gmail request queue applies a shared weighted rolling quota budget", async () => {
  let clock = 0;
  const times = [], waits = [];
  const queue = createGmailQueue({ budget: 120, now: () => clock, sleep: async (ms) => { waits.push(ms); clock += ms; } });
  await Promise.all([1, 2, 3].map(() => queue(async () => { times.push(clock); }, { cost: 60 })));
  assert.deepEqual(times, [0, 0, 60000]);
  assert.deepEqual(waits, [60000]);
});

test("quota responses wait for Retry-After before retrying a read", async () => {
  let clock = 0, calls = 0;
  const queue = createGmailQueue({ now: () => clock, sleep: async (ms) => { clock += ms; } });
  const result = await queue(async () => {
    if (++calls === 1) throw { response: { status: 429, headers: { "retry-after": "90" } } };
    return "ok";
  });
  assert.equal(result, "ok");
  assert.equal(clock, 90000);
  assert.equal(calls, 2);
});

test("failed sends are not replayed; queue cooldown also protects following requests", async () => {
  let clock = 0, calls = 0;
  const queue = createGmailQueue({ now: () => clock, sleep: async (ms) => { clock += ms; } });
  await assert.rejects(queue(async () => { calls++; throw Object.assign(new Error("Quota exceeded"), { code: 403 }); }, { retry: false }));
  await queue(async () => "next");
  assert.equal(calls, 1);
  assert.equal(clock, 60000);
  assert.equal(isGmailQuotaError({ code: 403, message: "Insufficient permissions" }), false);
  assert.equal(isGmailQuotaError({ code: 403, message: "Quota exceeded for quota metric 'Total Query Cost'" }), true);
});
