const { app, BrowserWindow } = require("electron");
const express = require("express");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
app.setPath(
  "userData",
  fs.mkdtempSync(path.join(os.tmpdir(), "mymail-labels-")),
);
app
  .whenReady()
  .then(async () => {
    const fixture = express();
    fixture.get("/api/accounts", (_, res) => res.json([]));
    fixture.use(express.static(path.join(__dirname, "../dist")));
    const server = fixture.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const win = new BrowserWindow({ show: false, width: 1440, height: 1000 });
    const run = (code) => win.webContents.executeJavaScript(code, true);
    const settle = () => new Promise((resolve) => setTimeout(resolve, 100));
    const click = async (selector) => {
      await run(`document.querySelector(${JSON.stringify(selector)}).click()`);
      await settle();
    };
    const input = async (selector, value) => {
      await run(
        `(() => { const el = document.querySelector(${JSON.stringify(selector)}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true})); })()`,
      );
      await settle();
    };
    const labels = () =>
      run(`JSON.parse(localStorage.getItem('mymail-labels-v1'))`);
    const messages = () =>
      run(`JSON.parse(localStorage.getItem('mymail-messages'))`);
    try {
      const url = `http://127.0.0.1:${server.address().port}`;
      await win.loadURL(url);
      await settle();
      await run(
        `localStorage.setItem('mymail-messages',JSON.stringify([{id:'label-test',account:'local',name:'Test sender',email:'test@example.com',subject:'Label test',body:'Test body',folder:'Inbox',tag:'Work',time:'Today'}]))`,
      );
      await win.loadURL(url);
      await settle();
      await click('[aria-label="Manage labels"]');
      assert.equal(
        await run(
          `document.querySelectorAll('.label-manager-row input[type=color]').length`,
        ),
        4,
      );
      await input("#label-name", "Projects");
      await input(".label-editor input[type=color]", "#ff0000");
      await click(".label-editor button[type=submit]");
      assert.deepEqual((await labels()).at(-1), {
        name: "Projects",
        color: "#ff0000",
      });
      await input("#label-name", " projects ");
      await click(".label-editor button[type=submit]");
      assert.equal((await labels()).length, 5);
      assert.match(
        await run(`document.querySelector('[role=alert]').textContent`),
        /already exists/,
      );
      await click('[aria-label="Rename Work"]');
      await input("#label-name", "Business");
      await click(".label-editor button[type=submit]");
      assert.equal((await messages())[0].tag, "Business");
      await input('[aria-label="Color for Business"]', "#00ff00");
      assert.equal(
        (await labels()).find((x) => x.name === "Business").color,
        "#00ff00",
      );
      await click('[aria-label="Close dialog"]');
      assert.equal(
        await run(
          `getComputedStyle(document.querySelector('.message-tag-indicator')).backgroundColor`,
        ),
        "rgb(0, 255, 0)",
      );
      assert.equal(
        await run(`document.querySelectorAll('.message-row .colored-label').length`),
        0,
      );
      await click('.message-quick-actions [title="Label message"]');
      await click('[title="Apply Projects"]');
      assert.equal((await messages())[0].tag, "Projects");
      await win.loadURL(url);
      await settle();
      assert.equal((await messages())[0].tag, "Projects");
      assert.equal(
        (await labels()).find((x) => x.name === "Business").color,
        "#00ff00",
      );
      await click('[aria-label="Manage labels"]');
      await click('[aria-label="Delete Projects"]');
      assert.equal((await messages())[0].tag, "");
      assert.equal(
        (await labels()).some((x) => x.name === "Projects"),
        false,
      );
      await click('[aria-label="Close dialog"]');
      await click('.message-quick-actions [title="Label message"]');
      await click('[title="Apply Business"]');
      await click('.message-quick-actions [title="Label message"]');
      await click(".label-manager > .label-option");
      assert.equal((await messages())[0].tag, "");
      console.log(
        "PASS: add, duplicate validation, rename assigned labels, edit/display colors, apply, remove, delete and persistence.",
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
