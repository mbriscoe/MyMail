const { app, BrowserWindow } = require("electron");
const express = require("express");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const output = fs.mkdtempSync(path.join(os.tmpdir(), "mymail-quick-actions-"));
app.setPath("userData", output);
app
  .whenReady()
  .then(async () => {
    const fixture = express();
    const accounts = [{ id: "local", type: "imap", email: "test@example.com" }];
    fixture.get("/api/accounts", (_, res) => res.json(accounts));
    fixture.get("/api/sync", (_, res) => res.json({ accounts, messages: [], synced: { mail: [], contacts: [], calendar: [] } }));
    fixture.use(express.static(path.join(__dirname, "../dist")));
    const server = fixture.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const window = new BrowserWindow({
      show: false,
      width: 1440,
      height: 1000,
    });
    const run = async (code) => {
      try {
        return await window.webContents.executeJavaScript(code, true);
      } catch (error) {
        console.error("Failed browser check: " + code);
        throw error;
      }
    };
    const delay = () => new Promise((resolve) => setTimeout(resolve, 100));
    const click = async (selector) => {
      await run(`document.querySelector(${JSON.stringify(selector)}).click()`);
      await delay();
    };
    const messages = () =>
      run(`JSON.parse(localStorage.getItem('mymail-messages'))`);
    try {
      const url = `http://127.0.0.1:${server.address().port}`;
      await window.loadURL(url);
      await delay();
      await run(
        `localStorage.setItem('mymail-messages',JSON.stringify(['First','Second'].map(name => ({id:name,account:'local',name,email:'test@example.com',subject:name,preview:'Preview',body:name,folder:'Inbox',unread:true,time:'Today'}))))`,
      );
      await window.loadURL(url);
      await delay();
      const row = '.message-row[aria-label="Second: Second"]';
      const point = await run(`(() => {
        const bounds = document.querySelector(${JSON.stringify(row)}).getBoundingClientRect();
        return { x: Math.round(bounds.x + bounds.width / 2), y: Math.round(bounds.y + 12) };
      })()`);
      window.webContents.sendInputEvent({ type: "mouseMove", ...point });
      await delay();
      const actionsVisibility = () => run(
        `getComputedStyle(document.querySelector(${JSON.stringify(row + " .message-quick-actions")})).visibility`,
      );
      assert.equal(await actionsVisibility(), "visible");
      window.webContents.sendInputEvent({ type: "mouseDown", button: "left", clickCount: 1, ...point });
      window.webContents.sendInputEvent({ type: "mouseUp", button: "left", clickCount: 1, ...point });
      await delay();
      window.webContents.sendInputEvent({ type: "mouseLeave", x: 1400, y: 900 });
      await delay();
      assert.equal(await run(`document.activeElement === document.querySelector(${JSON.stringify(row)})`), true);
      assert.equal(await actionsVisibility(), "hidden", "Mouse focus must not keep quick actions open after leaving the row");
      window.webContents.focus();
      window.webContents.sendInputEvent({ type: "keyDown", keyCode: "Tab" });
      window.webContents.sendInputEvent({ type: "keyUp", keyCode: "Tab" });
      await delay();
      assert.equal(await actionsVisibility(), "visible", "Keyboard focus inside the row must reveal quick actions");
      await click(row + ' button[title="Mark as unread"]');
      await run(`document.querySelector(${JSON.stringify(row)}).focus()`);
      await delay();
      assert.equal(
        await run(
          `getComputedStyle(document.querySelector(${JSON.stringify(row + " .message-quick-actions")})).visibility`,
        ),
        "visible",
      );
      assert.equal(
        await run(
          `document.querySelector(${JSON.stringify(row + " .message-quick-actions")}).querySelectorAll('button').length`,
        ),
        7,
      );
      const order = () => run(`Array.from(document.querySelectorAll('.message-row')).map(row => row.getAttribute('aria-label'))`);
      const chooseFilter = async (value) => {
        await run(`(() => {
          const select = document.querySelector('select[aria-label="Filter messages"]');
          select.value = ${JSON.stringify(value)};
          select.dispatchEvent(new Event('change', { bubbles: true }));
        })()`);
        await delay();
      };
      await click(row + ' button[title="Flag message"]');
      assert.equal((await messages()).find((m) => m.id === "Second").flagged, true);
      assert.equal(await run(`!!document.querySelector(${JSON.stringify(row + ' .message-flag')})`), true);
      assert.deepEqual(await order(), ["First: First", "Second: Second"]);
      await click(row + ' button[title="Mark as important"]');
      assert.deepEqual(await order(), ["Second: Second", "First: First"]);
      assert.equal(await run(`getComputedStyle(document.querySelector(${JSON.stringify(row)}), '::after').backgroundColor`), "rgb(220, 64, 64)");
      await click('button[title="Reverse message order"]');
      assert.deepEqual(await order(), ["Second: Second", "First: First"]);
      await window.loadURL(url);
      await delay();
      assert.deepEqual(await order(), ["Second: Second", "First: First"]);
      assert.equal((await messages()).find((m) => m.id === "Second").flagged, true);
      await chooseFilter("Flagged");
      assert.deepEqual(await order(), ["Second: Second"]);
      await chooseFilter("Important");
      assert.deepEqual(await order(), ["Second: Second"]);
      await chooseFilter("All messages");
      assert.deepEqual(await order(), ["Second: Second", "First: First"]);
      await click(row + ' button[title="Mark as not important"]');
      await chooseFilter("Important");
      assert.deepEqual(await order(), []);
      await chooseFilter("All messages");
      assert.equal((await messages()).find((m) => m.id === "Second").important, false);
      assert.equal(await run(`document.querySelector(${JSON.stringify(row)}).classList.contains('important')`), false);
      await click(row + ' button[title="Remove flag"]');
      assert.equal((await messages()).find((m) => m.id === "Second").flagged, false);
      // Restore the normal order before checking the existing row actions.
      if ((await order())[0] !== "First: First") await click('button[title="Reverse message order"]');
      await click('.message-row[aria-label="First: First"]');
      await click(row + ' button[title="Label message"]');
      await run(
        `document.querySelector('button[title="Apply Work"]').click()`,
      );
      await delay();
      assert.equal(
        (await messages()).find((m) => m.id === "Second").tag,
        "Work",
      );
      assert.equal(
        (await messages()).find((m) => m.id === "First").tag,
        undefined,
      );
      assert.equal(
        await run(`document.querySelector('.reader h2').textContent`),
        "First",
      );
      assert.equal(
        (await messages()).find((m) => m.id === "Second").unread,
        true,
      );
      await click(row + ' button[title="Move to Snoozed"]');
      assert.equal(
        (await messages()).find((m) => m.id === "Second").snoozed,
        true,
      );
      assert.equal(
        await run(`!!document.querySelector(${JSON.stringify(row)})`),
        false,
      );
      await run(
        `document.querySelector('.folder-link[title="Snoozed"]').click()`,
      );
      await delay();
      await click(row + ' button[title="Unsnooze message"]');
      assert.equal(
        (await messages()).find((m) => m.id === "Second").snoozed,
        false,
      );
      await window.loadURL(url);
      await delay();
      await run(`document.querySelector(${JSON.stringify(row)}).focus()`);
      await delay();
      fs.writeFileSync(
        path.join(output, "quick-actions.png"),
        (await window.webContents.capturePage()).toPNG(),
      );
      console.log(
        "PASS: hover dismissal, keyboard controls, flagged/important filters, flag/important toggles, priority ordering, red strip, saved state, row labels and snooze/unsnooze.",
      );
      console.log("Preview: " + path.join(output, "quick-actions.png"));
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
