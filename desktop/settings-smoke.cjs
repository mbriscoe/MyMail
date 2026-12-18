const { app, BrowserWindow, ipcMain } = require("electron");
const express = require("express");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
app.setPath(
  "userData",
  fs.mkdtempSync(path.join(os.tmpdir(), "mymail-settings-")),
);
app
  .whenReady()
  .then(async () => {
    const account = {
      id: "settings-test",
      type: "imap",
      email: "fixture@example.com",
    };
    let preferences = { openAtLogin: false, closeToTray: false };
    let calls = 0,
      active = 0,
      maxActive = 0,
      latency = 180,
      stream;
    const queries = [];
    ipcMain.handle("desktop:get-preferences", () => preferences);
    ipcMain.handle(
      "desktop:set-preferences",
      (_, patch) => (preferences = { ...preferences, ...patch }),
    );
    const fixture = express();
    fixture.get("/api/accounts", (_, res) => res.json([account]));
    fixture.get("/api/mail/stream", (_, res) => {
      stream = res;
      res.set({
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
      });
      res.flushHeaders();
    });
    fixture.get("/api/sync", async (req, res) => {
      queries.push(req.query);
      calls++;
      active++;
      maxActive = Math.max(active, maxActive);
      await new Promise((resolve) => setTimeout(resolve, latency));
      active--;
      res.json({ accounts: [account], messages: [], contacts: [], events: [] });
    });
    fixture.use(express.static(path.join(__dirname, "../dist")));
    const server = fixture.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const win = new BrowserWindow({
      show: false,
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        backgroundThrottling: false,
      },
    });
    win.webContents.on("console-message", (event) =>
      console.log("Renderer:", event.message),
    );
    const run = async (code) => {
      try {
        return await win.webContents.executeJavaScript(code, true);
      } catch (error) {
        console.error("Failed script:", code);
        throw error;
      }
    };
    const settle = (ms = 100) =>
      new Promise((resolve) => setTimeout(resolve, ms));
    const click = async (selector) => {
      await run(`document.querySelector(${JSON.stringify(selector)}).click()`);
      await settle();
    };
    const open = async () => {
      await click('[title="Settings"]');
      await click("#settings-tab-general");
    };
    const select = async (value) => {
      await run(
        `(() => { const el=document.querySelector('[aria-label="Check for new mail"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el,'${value}'); el.dispatchEvent(new Event('change',{bubbles:true})); })()`,
      );
    };
    try {
      await win.loadURL(`http://127.0.0.1:${server.address().port}`);
      await settle(350);
      assert.equal(calls, 1, "Check on open syncs connected accounts");
      await open();
      assert.equal(
        await run(
          `document.querySelector('[aria-label="Check for new mail"]').value`,
        ),
        "-1",
      );
      assert.ok(stream, "Live mode opens the mail stream");
      stream.write(`data: ${JSON.stringify({ accountId: account.id })}\n\n`);
      await settle(650);
      assert.equal(
        calls,
        2,
        "Server arrival signals refresh mail automatically",
      );
      assert.equal(queries[1].accountId, account.id);
      assert.equal(queries[1].mailOnly, "1");
      latency = 800;
      stream.write(`data: ${JSON.stringify({ accountId: account.id })}\n\n`);
      await settle(400);
      stream.write(`data: ${JSON.stringify({ accountId: account.id })}\n\n`);
      await settle(1700);
      assert.equal(calls, 4, "Arrivals during a slow fetch queue a follow-up refresh");
      assert.equal(maxActive, 1, "Live refreshes never overlap");
      latency = 180;
      await run(
        `window.originalInterval = window.setInterval; window.setInterval = (fn, ms) => window.originalInterval(fn, ms >= 60000 ? 50 : ms); void 0;`,
      );
      await select(1);
      await settle(520);
      assert.ok(calls >= 3, "Changing frequency starts automatic checks");
      assert.equal(maxActive, 1, "Slow checks never overlap");
      assert.equal(
        await run(`document.querySelector('.toast')?.textContent || ''`),
        "",
        "Background success is quiet",
      );
      await select(0);
      await settle(250);
      const stopped = calls;
      await settle(200);
      assert.equal(calls, stopped, "Manual mode cancels the timer");
      for (let index = 0; index < 3; index++) {
        await run(
          `document.querySelectorAll('.general-setting input[type="checkbox"]')[${index}].click()`,
        );
        await settle();
      }
      assert.equal(preferences.openAtLogin, true);
      assert.equal(preferences.closeToTray, true);
      const imageSetting = '[aria-label="Download images automatically"]';
      assert.equal(
        await run(`document.querySelector('${imageSetting}').checked`),
        true,
      );
      await click(imageSetting);
      await win.reload();
      await settle(350);
      await open();
      assert.equal(calls, stopped, "Disabled check on open survives reload");
      assert.equal(
        await run(
          `document.querySelector('[aria-label="Check for new mail"]').value`,
        ),
        "0",
      );
      assert.equal(
        await run(
          `document.querySelectorAll('.general-setting input[type="checkbox"]')[0].checked`,
        ),
        false,
      );
      assert.equal(
        await run(
          `document.querySelectorAll('.general-setting input[type="checkbox"]')[2].checked`,
        ),
        true,
      );
      assert.equal(
        await run(`document.querySelector('${imageSetting}').checked`),
        false,
        "Image preference survives reload",
      );
      await click('[title="Close dialog"]');
      await click('[title="Sync workspace"]');
      await settle(250);
      assert.equal(calls, stopped + 1, "Manual refresh still works");
      console.log(
        "PASS: saved settings, startup/tray bridge, launch sync, quiet periodic checks, interval changes, manual mode and non-overlapping requests.",
      );
      app.exit(0);
    } catch (error) {
      console.error(error);
      app.exit(1);
    } finally {
      server.close();
    }
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
