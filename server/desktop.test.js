import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
const base = "http://127.0.0.1:3198",
  token = "desktop-test-token";
let processHandle;
before(async () => {
  const harness = `const api=await import('./server/index.js');api.configureDesktopAccounts([{id:'fixture',type:'imap',email:'fixture@example.com',password:'not-a-real-password'}],async()=>{});console.log('Desktop harness ready');`;
  processHandle = spawn(
    process.execPath,
    ["--input-type=module", "-e", harness],
    {
      env: {
        ...process.env,
        PORT: "3198",
        APP_ORIGIN: base,
        MYMAIL_DESKTOP: "1",
        MYMAIL_DESKTOP_TOKEN: token,
      },
      stdio: "pipe",
    },
  );
  await new Promise((resolve, reject) => {
    processHandle.stdout.on("data", (d) => {
      if (d.toString().includes("Desktop harness ready")) resolve();
    });
    processHandle.on("error", reject);
    processHandle.on("exit", (c) => reject(new Error("Harness exited: " + c)));
    setTimeout(
      () => reject(new Error("Desktop harness timed out")),
      15000,
    ).unref();
  });
});
after(() => processHandle?.kill());
const request = (path, headers = {}, method = "GET") =>
  fetch(base + "/api/" + path, { method, headers });
test("desktop API rejects ordinary browser requests", async () => {
  const r = await request("accounts");
  assert.equal(r.status, 403);
});
test("desktop API rejects an incorrect process token", async () => {
  const r = await request("accounts", { "X-MyMail-Desktop": "wrong" });
  assert.equal(r.status, 403);
});
test("desktop API returns restored accounts without credentials", async () => {
  const r = await request("accounts", { "X-MyMail-Desktop": token });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), [
    { id: "fixture", type: "imap", email: "fixture@example.com" },
  ]);
});
test("desktop API still rejects untrusted browser origins with a token", async () => {
  const r = await request("accounts", {
    "X-MyMail-Desktop": token,
    origin: "https://untrusted.example",
  });
  assert.equal(r.status, 403);
});
test("desktop OAuth callback requires a valid one-time state", async () => {
  const r = await fetch(
    base + "/api/auth/google/callback?state=wrong&code=wrong",
    { redirect: "manual" },
  );
  assert.equal(r.status, 302);
  assert.match(r.headers.get("location"), /error=oauth/);
});
test("disconnect removes the restored account", async () => {
  const r = await request(
    "accounts/fixture",
    { "X-MyMail-Desktop": token },
    "DELETE",
  );
  assert.equal(r.status, 200);
  assert.deepEqual(
    await (await request("accounts", { "X-MyMail-Desktop": token })).json(),
    [],
  );
});
