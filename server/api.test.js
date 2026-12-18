import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const port = 3197,
  base = `http://127.0.0.1:${port}`;
let server, cookie;
before(async () => {
  server = spawn(process.execPath, ["server/index.js"], {
    env: {
      ...process.env,
      PORT: String(port),
      APP_ORIGIN: "http://127.0.0.1:5173",
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
    },
    stdio: "pipe",
  });
  await new Promise((resolve, reject) => {
    server.stdout.on("data", (d) => {
      if (d.toString().includes("MyMail API:")) resolve();
    });
    server.on("error", reject);
    server.on("exit", (c) => reject(new Error("Server exited: " + c)));
    setTimeout(
      () => reject(new Error("Server startup timed out")),
      15000,
    ).unref();
  });
  const r = await fetch(base + "/api/health");
  cookie = r.headers.get("set-cookie").split(";")[0];
});
after(() => server?.kill());
const request = (path, body, method = body ? "POST" : "GET", headers = {}) =>
  fetch(base + "/api/" + path, {
    method,
    headers: { cookie, "Content-Type": "application/json", ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
test("server responds and session cookie protects account state", async () => {
  const r = await request("health");
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true });
  assert.match(cookie, /^mymail=[a-f0-9]{64}$/);
});
test("an unconnected workspace has no accounts or provider data", async () => {
  assert.deepEqual(await (await request("accounts")).json(), []);
  assert.deepEqual(await (await request("sync")).json(), {
    accounts: [],
    messages: [],
    events: [],
    contacts: [],
  });
});
test("Google setup reports missing OAuth configuration clearly", async () => {
  const r = await request("auth/google");
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /GOOGLE_CLIENT_ID/);
});
test("OAuth callback rejects an invalid state", async () => {
  const r = await fetch(
    base + "/api/auth/google/callback?state=invalid&code=bad",
    { redirect: "manual", headers: { cookie } },
  );
  assert.equal(r.status, 302);
  assert.match(r.headers.get("location"), /error=oauth/);
});
test("IMAP connection validates settings before network access", async () => {
  const r = await request("accounts/imap", {
    email: "test@example.com",
    imapPort: 143,
    smtpPort: 25,
  });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /993/);
});
test("sending cannot fall back to another account", async () => {
  const r = await request("send", {
    accountId: "not-connected",
    to: "test@example.com",
    subject: "Test",
    body: "Test",
  });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /disconnected/);
});
test("provider writes require an account belonging to the session", async () => {
  for (const path of ["events", "contacts", "messages/action"]) {
    const r = await request(path, { accountId: "not-connected" });
    assert.equal(r.status, 400);
    assert.match((await r.json()).error, /disconnected/);
  }
});
test("untrusted browser origins cannot access the local API", async () => {
  const r = await request("accounts", null, "GET", {
    origin: "https://untrusted.example",
  });
  assert.equal(r.status, 403);
});
test("cross-site requests are rejected independently of origin header", async () => {
  const r = await request("accounts", null, "GET", {
    "sec-fetch-site": "cross-site",
  });
  assert.equal(r.status, 403);
});
