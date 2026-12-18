import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { monitorMailbox } from "./mailMonitor.js";

const until = async (fn) => {
  for (let i = 0; i < 300; i++) {
    if (fn()) return;
    await wait(10);
  }
  assert.fail("Mailbox monitor did not reach expected state");
};
test("IMAP signals arrivals and flags, reconnects, and closes without reconnecting", async () => {
  const clients = [];
  let changes = 0;
  const stop = monitorMailbox(
    { type: "imap" },
    {
      createImap() {
        const client = new EventEmitter();
        client.connect = async () => {};
        client.mailboxOpen = async (box) => assert.equal(box, "INBOX");
        client.close = () => {
          client.closed = true;
          client.emit("close");
        };
        clients.push(client);
        return client;
      },
      changed: () => changes++,
    },
  );
  try {
    await until(() => changes === 1);
    clients[0].emit("exists");
    clients[0].emit("flags");
    assert.equal(changes, 3);
    clients[0].emit("error", new Error("offline"));
    await until(() => clients.length === 2 && changes === 4);
    stop();
    assert.equal(clients[1].closed, true);
    clients[1].emit("exists");
    await wait(1100);
    assert.equal(clients.length, 2);
    assert.equal(changes, 4);
  } finally {
    stop();
  }
});
test("Gmail checks history without downloading unchanged mail and stops cleanly", async () => {
  let history = "1",
    changes = 0,
    calls = 0;
  const stop = monitorMailbox(
    { type: "google" },
    {
      getHistoryId: async () => {
        calls++;
        return history;
      },
      changed: () => changes++,
      delay: 10,
    },
  );
  try {
    await until(() => calls >= 2);
    assert.equal(changes, 0);
    history = "2";
    await until(() => changes === 1);
    await wait(30);
    assert.equal(changes, 1);
    stop();
    const previous = calls;
    await wait(30);
    assert.equal(calls, previous);
  } finally {
    stop();
  }
});
