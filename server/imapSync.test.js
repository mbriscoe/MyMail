import { test } from "node:test";
import assert from "node:assert/strict";
import { syncImapFolder } from "./imapSync.js";

function fixture() {
  let messages = [1, 2, 3].map((uid) => ({ uid, flags: new Set(), source: `Mail ${uid}` }));
  const downloads = [];
  const client = {
    mailbox: { exists: 3, uidValidity: 1n },
    async *fetch(range, query, options) {
      if (query.source) {
        assert.equal(options.uid, true);
        const ids = range.split(",").map(Number);
        for (const message of messages.filter((m) => ids.includes(m.uid))) {
          downloads.push(message.uid);
          yield message;
        }
      } else {
        const start = Number(range.split(":")[0]);
        for (const message of messages.slice(start - 1)) yield { uid: message.uid, flags: message.flags };
      }
    },
  };
  return { client, downloads, replace: (next) => { messages = next; client.mailbox.exists = next.length; } };
}
const parse = async (source) => ({ body: source });

test("IMAP sync caches bodies while refreshing flags and loading older UIDs", async () => {
  const { client, downloads } = fixture(), state = new Map();
  await syncImapFolder(client, state, "INBOX", 2, parse);
  await syncImapFolder(client, state, "INBOX", 2, parse);
  assert.deepEqual(downloads, [2, 3]);
  await syncImapFolder(client, state, "INBOX", 3, parse);
  assert.deepEqual(downloads, [2, 3, 1]);
  client.mailbox.uidValidity = 2n;
  await syncImapFolder(client, state, "INBOX", 3, parse);
  assert.deepEqual(downloads, [2, 3, 1, 1, 2, 3]);
});
test("IMAP sync reflects read flags, arrivals and deletions without downloading unchanged bodies", async () => {
  const { client, downloads, replace } = fixture(), state = new Map();
  await syncImapFolder(client, state, "INBOX", 100, parse);
  replace([{ uid: 2, flags: new Set(["\\Seen"]), source: "Mail 2" }, { uid: 4, flags: new Set(), source: "Mail 4" }]);
  const result = await syncImapFolder(client, state, "INBOX", 100, parse);
  assert.deepEqual(downloads, [1, 2, 3, 4]);
  assert.deepEqual(result.messages.map((m) => m.uid), [2, 4]);
  assert.equal(result.messages[0].flags.has("\\Seen"), true);
  assert.deepEqual([...state.get("INBOX").messages.keys()], [2, 4]);
  replace([]);
  assert.deepEqual(await syncImapFolder(client, state, "INBOX", 100, parse), { messages: [], hasMore: false });
});
