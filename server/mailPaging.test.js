import { test } from "node:test";
import assert from "node:assert/strict";
import { imapWindow, gmailWindow, mapMailBatch } from "./mailPaging.js";

test("IMAP initially loads 100 messages and expands back through mailbox history", () => {
  assert.deepEqual(imapWindow(250), { start: 151, hasMore: true });
  assert.deepEqual(imapWindow(250, 200), { start: 51, hasMore: true });
  assert.deepEqual(imapWindow(250, 300), { start: 1, hasMore: false });
  assert.deepEqual(imapWindow(20), { start: 1, hasMore: false });
  assert.deepEqual(imapWindow(0), { start: 1, hasMore: false });
});

test("Gmail follows page tokens beyond the provider page size and reports remaining mail", async () => {
  const calls = [];
  const g = { users: { messages: { list: async (options) => {
    calls.push(options);
    const offset = Number(options.pageToken || 0);
    const count = Math.min(options.maxResults, 650 - offset);
    return { data: {
      messages: Array.from({ length: count }, (_, i) => ({ id: String(offset + i) })),
      ...(offset + count < 650 ? { nextPageToken: String(offset + count) } : {}),
    } };
  } } } };
  assert.equal((await gmailWindow(g)).messages.length, 100);
  assert.equal((await gmailWindow(g)).hasMore, true);
  calls.length = 0;
  const expanded = await gmailWindow(g, 600);
  assert.equal(expanded.messages.length, 600);
  assert.equal(expanded.hasMore, true);
  assert.deepEqual(calls.map((c) => [c.maxResults, c.pageToken]), [[500, undefined], [100, "500"]]);
  assert.deepEqual((await gmailWindow(g, 700)).messages.at(-1), { id: "649" });
  assert.equal((await gmailWindow(g, 700)).hasMore, false);
});

test("larger mail loads preserve ordering and cap simultaneous downloads", async () => {
  let active = 0, peak = 0;
  const input = Array.from({ length: 25 }, (_, i) => i);
  const output = await mapMailBatch(input, async (value) => {
    peak = Math.max(peak, ++active);
    await new Promise((resolve) => setTimeout(resolve, 1));
    active--;
    return value;
  });
  assert.deepEqual(output, input);
  assert.equal(peak, 8);
});
