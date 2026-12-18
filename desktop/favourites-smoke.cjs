// Uses disposable local accounts to verify shortcuts without contacting providers.
const { app, BrowserWindow } = require("electron");
const express = require("express");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const output = fs.mkdtempSync(path.join(os.tmpdir(), "mymail-favourites-"));
app.setPath("userData", output);
let server;
app
  .whenReady()
  .then(async () => {
    const fixture = express();
    fixture.get("/api/accounts", (_, res) =>
      res.json([
        { id: "first", email: "first@example.com", folders: ["Projects"] },
        { id: "second", email: "second@example.com", folders: ["Projects"] },
      ]),
    );
    fixture.use(express.static(path.join(__dirname, "../dist")));
    server = fixture.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const window = new BrowserWindow({
      show: false,
      width: 1440,
      height: 1000,
    });
    const run = (code) => window.webContents.executeJavaScript(code, true);
    const delay = () => new Promise((resolve) => setTimeout(resolve, 100));
    const click = async (selector) => {
      assert.equal(
        await run(`!!document.querySelector(${JSON.stringify(selector)})`),
        true,
      );
      await run(`document.querySelector(${JSON.stringify(selector)}).click()`);
      await delay();
    };
    try {
      const url = `http://127.0.0.1:${server.address().port}`;
      await window.loadURL(url);
      await delay();
      await run(
        `localStorage.setItem('mymail-messages', JSON.stringify([
          {id:'first',account:'first',unread:true,folder:'Projects'},
          {id:'first-extra',account:'first',unread:true,folder:'Inbox',folders:['Inbox','Projects']},
          {id:'first-read',account:'first',unread:false,folder:'Projects'},
          {id:'second',account:'second',unread:true,folder:'Projects'},
          {id:'second-other',account:'second',unread:true,folder:'Inbox'}
        ].map(message => ({...message,name:message.account,email:message.account+'@example.com',subject:message.account+' project',body:'Project message',time:'Today'}))))`,
      );
      await window.loadURL(url);
      await delay();
      // Default-account selection persists and falls back if the account is unavailable.
      assert.equal(await run(`document.querySelector('.account-heading.chosen').textContent.includes('first@example.com')`), true);
      assert.equal(await run(`document.body.textContent.includes('Unified inbox')`), false);
      await click('button[title="Settings"]');
      await run(`(() => {
        const select = document.querySelector('select[aria-label="Default account"]');
        select.value = 'second';
        select.dispatchEvent(new Event('change', {bubbles: true}));
      })()`);
      await delay();
      assert.equal(await run(`JSON.parse(localStorage.getItem('mymail-default-account'))`), 'second');
      await window.loadURL(url);
      await delay();
      assert.equal(await run(`document.querySelector('.account-heading.chosen').textContent.includes('second@example.com')`), true);
      await run(`localStorage.setItem('mymail-default-account', JSON.stringify('disconnected'))`);
      await window.loadURL(url);
      await delay();
      assert.equal(await run(`document.querySelector('.account-heading.chosen').textContent.includes('first@example.com')`), true);
      assert.equal(
        await run(
          `document.querySelector('.favourites .section-label button')`,
        ),
        null,
      );
      for (const email of ["first@example.com", "second@example.com"]) {
        const selector = `.folder-add-favourite[aria-label="Add Projects (${email}) to favourites"]`;
        await run(`document.querySelector(${JSON.stringify(selector)}).focus()`);
        await delay();
        assert.equal(
          await run(
            `getComputedStyle(document.querySelector(${JSON.stringify(selector)})).opacity`,
          ),
          "1",
        );
        await click(selector);
        assert.equal(
          await run(
            `document.querySelector(${JSON.stringify(selector)}) === null`,
          ),
          true,
        );
      }
      // Adding a shortcut must not change the selected folder or open a message.
      assert.equal(
        await run(`document.querySelector('.message-list h1').textContent`),
        "Inbox",
      );
      assert.equal(
        await run(`document.querySelectorAll('.favourite-link').length`),
        2,
      );
      await window.loadURL(url);
      await delay();
      assert.equal(
        await run(`document.querySelectorAll('.favourite-link').length`),
        2,
      );
      await click('.favourite-link[title="Projects — second@example.com"]');
      assert.equal(await run(`document.querySelector('.favourite-link[title="Projects — first@example.com"] b').textContent`), '2');
      assert.equal(await run(`document.querySelector('.favourite-link[title="Projects — second@example.com"] b').textContent`), '1');
      assert.equal(
        await run(
          `document.querySelector('.favourite-link[aria-current="page"]').title`,
        ),
        "Projects — second@example.com",
      );
      assert.equal(
        await run(
          `document.querySelector('.message-list').textContent.includes('second project')`,
        ),
        true,
      );
      assert.equal(
        await run(
          `document.querySelector('.message-list').textContent.includes('first project')`,
        ),
        false,
      );
      await click('.message-row button[title="Mark as read"]');
      assert.equal(await run(`document.querySelector('.favourite-link[title="Projects — second@example.com"] b')`), null);
      assert.equal(await run(`document.querySelector('.favourite-link[title="Projects — first@example.com"] b').textContent`), '2');
      await click('.message-row button[title="Mark as unread"]');
      assert.equal(await run(`document.querySelector('.favourite-link[title="Projects — second@example.com"] b').textContent`), '1');
      await click(
        '.favourite-remove[aria-label="Remove Projects (first@example.com) from favourites"]',
      );
      await window.loadURL(url);
      await delay();
      assert.equal(
        await run(`document.querySelectorAll('.favourite-link').length`),
        1,
      );
      await click(".favourite-link");
      fs.writeFileSync(
        path.join(output, "favourites.png"),
        (await window.webContents.capturePage()).toPNG(),
      );
      console.log(
        "PASS: default-account persistence and fallback, add custom folders, distinguish accounts, navigate, persist, unread counts and read/unread updates, and remove favourites.",
      );
      console.log("Preview: " + path.join(output, "favourites.png"));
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
