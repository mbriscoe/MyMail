const { app, BrowserWindow } = require("electron");
const express = require("express");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
app.setPath(
  "userData",
  fs.mkdtempSync(path.join(os.tmpdir(), "mymail-delete-")),
);
app
  .whenReady()
  .then(async () => {
    const account = { id: "test", email: "test@example.com", type: "google" };
    let messages = ["First", "Second"].map((id) => ({
      id,
      account: account.id,
      live: true,
      folder: "Inbox",
      folders: ["Inbox"],
      name: id,
      subject: id,
      email: account.email,
      body: id,
      unread: false,
    }));
    const fixture = express();
    fixture.use(express.json());
    let action,
      heldSync,
      holdSync = false;
    fixture.get("/api/accounts", (_, res) => res.json([account]));
    fixture.get("/api/sync", (_, res) => {
      const data = { accounts: [account], messages };
      if (holdSync) heldSync = () => res.json(data);
      else res.json(data);
    });
    fixture.post("/api/messages/action", (req, res) => {
      action = (ok) => {
        if (!ok) return res.status(400).json({ error: "Delete rejected" });
        messages = messages.map((m) =>
          m.id === req.body.id
            ? { ...m, ...req.body.patch, folders: [req.body.patch.folder] }
            : m,
        );
        res.json({ ok: true });
      };
    });
    fixture.use(express.static(path.join(__dirname, "../dist")));
    const server = fixture.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const win = new BrowserWindow({ show: false, width: 1440, height: 1000 });
    const run = async (code) => {
      try { return await win.webContents.executeJavaScript(code, true); }
      catch (error) { console.error("Failed script:", code); throw error; }
    };
    const settle = () => new Promise((resolve) => setTimeout(resolve, 100));
    const click = async (selector) => {
      await run(`document.querySelector(${JSON.stringify(selector)}).click()`);
      await settle();
    };
    const row = (id) => `.message-row[aria-label="${id}: ${id}"]`;
    const exists = (id) =>
      run(`!!document.querySelector(${JSON.stringify(row(id))})`);
    try {
      const url = `http://127.0.0.1:${server.address().port}`;
      await win.loadURL(url);
      await settle();
      await run(
        `localStorage.setItem('mymail-messages', ${JSON.stringify(JSON.stringify(messages))}); localStorage.setItem('mymail-check-on-open','false'); localStorage.setItem('mymail-mail-check-mode','0');`,
      );
      await win.reload();
      await settle();
      holdSync = true;
      await click('[title="Sync workspace"]');
      assert.ok(heldSync);
      await click(row("First") + ' button[title="Delete message"]');
      assert.ok(action);
      assert.equal(
        await exists("First"),
        false,
        "Delete hides the Gmail row before the provider responds",
      );
      assert.equal(
        await exists("Second"),
        true,
        "Other messages remain visible",
      );
      action(true);
      await settle();
      heldSync();
      holdSync = false;
      await settle();
      await settle();
      assert.equal(
        await exists("First"),
        false,
        "A stale refresh cannot resurrect a deleted message",
      );
      await click(row("Second") + ' button[title="Delete message"]');
      assert.equal(
        await exists("Second"),
        false,
        "Second deletion is immediate",
      );
      action(false);
      await settle();
      assert.equal(
        await exists("Second"),
        true,
        "A rejected deletion restores the message",
      );
      assert.match(
        await run(`document.querySelector('.toast').textContent`),
        /Delete rejected/,
      );
      console.log(
        "PASS: immediate Gmail deletion, stale refresh protection, and rollback on provider failure.",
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
