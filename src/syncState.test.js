import { test } from "node:test";
import assert from "node:assert/strict";
import { retainUnsynced } from "./syncState.js";

test("partial sync retains failed accounts and local records while replacing successful accounts", () => {
  const records = [{ id: "failed", account: "gmail", live: true }, { id: "updated", account: "imap", live: true }, { id: "local", account: "local" }];
  assert.deepEqual(retainUnsynced(records, ["imap"]).map((m) => m.id), ["failed", "local"]);
  assert.deepEqual(retainUnsynced(records, []), records);
  assert.deepEqual(retainUnsynced(records, ["gmail", "imap"]).map((m) => m.id), ["local"]);
});
