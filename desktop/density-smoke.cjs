const { app, BrowserWindow } = require("electron");
const express = require("express");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
app.setPath(
  "userData",
  fs.mkdtempSync(path.join(os.tmpdir(), "mymail-density-")),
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
    try {
      const url = `http://127.0.0.1:${server.address().port}`;
      await win.loadURL(url);
      await settle();
      await run(`localStorage.setItem('mymail-messages', JSON.stringify([{id:'density-test',account:'local',name:'Sender',email:'sender@example.com',subject:'Message subject',preview:'A preview of the message',folder:'Inbox',time:'Today',tag:'Work'}]))`);
      await win.loadURL(url);
      await settle();
      const height = () => run(`document.querySelector('.message-row').getBoundingClientRect().height`);
      const comfortable = await height();
      await click('[title="Settings"]');
      await click('#settings-tab-appearance');
      assert.equal(await run(`document.querySelector('[name="message-density"][value="comfortable"]').checked`), true);
      await click('[name="message-density"][value="compact"]');
      const compact = await height();
      assert.ok(compact < comfortable - 25, `${compact} vs ${comfortable}`);
      assert.ok(compact <= 100, `Compact row is ${compact}px`);
      await click('[aria-label="Close dialog"]');
      await win.loadURL(url);
      await settle();
      assert.equal(await run(`document.querySelector('.app').dataset.messageDensity`), 'compact');
      assert.equal(await height(), compact);
      await win.setSize(700, 900);
      await settle();
      assert.ok(await height() <= 100);
      await win.setSize(1440, 1000);
      await settle();
      await click('[title="Settings"]');
      await click('#settings-tab-appearance');
      await click('[name="message-density"][value="comfortable"]');
      assert.equal(await height(), comfortable);
      console.log(`PASS: density setting, immediate layout change (${comfortable}px to ${compact}px), persistence, narrow layout and restoring Comfortable.`);
      app.exit(0);
    } catch(error) {
      console.error(error);
      app.exit(1);
    } finally { server.close(); }
  }).catch(error => { console.error(error); app.exit(1); });
