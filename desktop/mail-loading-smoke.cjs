const { app, BrowserWindow } = require("electron");
const express = require("express");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
app.setPath("userData", fs.mkdtempSync(path.join(os.tmpdir(), "mymail-loading-")));
app.whenReady().then(async () => {
  const fixture = express();
  let count = 100, release, recovered = false;
  const accounts = () => [
    { id: "first", email: "first@example.com", type: "imap", folders: ["Inbox"], mailHasMore: count === 100 },
    { id: "second", email: "second@example.com", type: "imap", folders: ["Inbox"], mailHasMore: false, mailSyncError: recovered ? null : "Mailbox unavailable" },
  ];
  const messages = () => Array.from({ length: count }, (_, i) => ({
    id: `message-${i}`, account: "first", live: true, folder: "Inbox",
    name: "Sender", email: "sender@example.com", subject: `Message ${i}`, body: "Mail body", time: "Today",
  }));
  const response = (res) => res.json({ accounts: accounts(), messages: messages(), synced: { mail: ["first"], contacts: [], calendar: [] } });
  fixture.get("/api/accounts", (_, res) => res.json(accounts()));
  fixture.get("/api/sync", (req, res) => {
    if (req.query.accountId === "second") {
      recovered = true;
      return res.json({ accounts: accounts().filter((a) => a.id === "second"), messages: [{ id: "second-new", account: "second", live: true, folder: "Inbox", name: "Recovered", email: "sender@example.com", subject: "Recovered mail", time: "Today" }], synced: { mail: ["second"], contacts: [], calendar: [] } });
    } else if (req.query.older === "1") {
      assert.equal(req.query.accountId, "first");
      assert.equal(req.query.mailOnly, "1");
      release = () => { count = 200; response(res); };
    } else response(res);
  });
  fixture.use(express.static(path.join(__dirname, "../dist")));
  const server = fixture.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const win = new BrowserWindow({ show: false, width: 1440, height: 1000 });
  const run = (code) => win.webContents.executeJavaScript(code, true);
  const settle = () => new Promise((resolve) => setTimeout(resolve, 150));
  const until = async (code) => {
    for (let attempt = 0; attempt < 40; attempt++) {
      if (await run(code)) return;
      await settle();
    }
    throw new Error(`Timed out waiting for: ${code}`);
  };
  try {
    await win.loadURL(`http://127.0.0.1:${server.address().port}`);
    await until(`document.querySelectorAll('.message-row').length === 100`);
    await run(`localStorage.setItem('mymail-messages', JSON.stringify([...JSON.parse(localStorage.getItem('mymail-messages')), {id:'second-cached',account:'second',live:true,folder:'Inbox',name:'Cached sender',email:'sender@example.com',subject:'Previously downloaded mail',time:'Today'}]))`);
    await win.reload();
    await until(`document.querySelectorAll('.message-row').length === 100`);
    assert.equal(await run(`document.querySelectorAll('.message-row').length`), 100);
    assert.equal(await run(`document.querySelector('.load-older').textContent`), "Load older messages");
    await run(`document.querySelector('.load-older').click()`);
    await settle();
    assert.equal(await run(`document.querySelector('.load-older').disabled`), true);
    assert.match(await run(`document.querySelector('.load-older').textContent`), /Loading older/);
    release();
    await until(`document.querySelectorAll('.message-row').length === 200`);
    assert.equal(await run(`document.querySelectorAll('.message-row').length`), 200);
    assert.equal(await run(`document.querySelector('.load-older')`), null);
    assert.match(await run(`document.querySelector('.list-footer').textContent`), /All available messages loaded/);
    await run(`document.querySelectorAll('.account-group')[1].querySelector('.folder-link').click()`);
    await until(`document.querySelector('.mail-sync-warning') !== null`);
    assert.equal(await run(`document.querySelectorAll('.message-row').length`), 1);
    assert.match(await run(`document.querySelector('.message-row').textContent`), /Previously downloaded mail/);
    await run(`document.querySelector('.mail-sync-warning button').click()`);
    await until(`document.querySelector('.message-row')?.textContent.includes('Recovered mail')`);
    assert.equal(await run(`document.querySelector('.mail-sync-warning')`), null);
    assert.equal(await run(`JSON.parse(localStorage.getItem('mymail-messages')).filter(m => m.account === 'first').length`), 200);
    console.log("PASS: larger mail loads, partial sync preserves failed accounts, retry recovers messages and keeps other accounts intact.");
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
  finally { server.close(); }
}).catch((error) => { console.error(error); app.exit(1); });
