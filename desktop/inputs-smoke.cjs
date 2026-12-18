const { app, BrowserWindow } = require("electron");
const express = require("express");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
app.setPath(
  "userData",
  fs.mkdtempSync(path.join(os.tmpdir(), "mymail-inputs-")),
);
app
  .whenReady()
  .then(async () => {
    const fixture = express();
    fixture.get("/api/accounts", (_, res) =>
      res.json([
        { id: "input-account", type: "imap", email: "fixture@example.com" },
      ]),
    );
    fixture.use(express.static(path.join(__dirname, "../dist")));
    const server = fixture.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const win = new BrowserWindow({ show: false, width: 1440, height: 1000 });
    const run = async (code) => {
      try {
        return await win.webContents.executeJavaScript(code, true);
      } catch (error) {
        console.error("Failed script:", code);
        throw error;
      }
    };
    const settle = () => new Promise((resolve) => setTimeout(resolve, 60));
    const click = async (selector) => {
      await run(`document.querySelector(${JSON.stringify(selector)}).click()`);
      await settle();
    };
    const type = async (selector, value) => {
      await run(`document.querySelector(${JSON.stringify(selector)}).focus()`);
      for (const character of value) {
        win.webContents.sendInputEvent({ type: "keyDown", keyCode: character });
        await win.webContents.insertText(character);
        win.webContents.sendInputEvent({ type: "keyUp", keyCode: character });
      }
      await settle();
      assert.equal(
        await run(
          `(() => {const el=document.querySelector(${JSON.stringify(selector)});return el.isContentEditable ? el.textContent : el.value;})()`,
        ),
        value,
        selector,
      );
    };
    const sample = 'rc "quotes" @ / + & apostrophe\' £';
    try {
      const url = "http://127.0.0.1:" + server.address().port;
      await win.loadURL(url);
      await settle();
      await run(
        `localStorage.setItem('mymail-messages', JSON.stringify([{id:'input-fixture',account:'input-account',live:true,name:'Sender',email:'sender@example.com',subject:'Original message',body:'Original body',folder:'Inbox',time:'Today'}]));`,
      );
      await win.reload();
      await settle();
      await type(".search input", sample);
      await run(
        `const search=document.querySelector('.search input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(search,''); search.dispatchEvent(new Event('input',{bubbles:true}));`,
      );
      await settle();
      await click(".message-row");
      await click(".compose-button");
      const recipient =
        '"Chris Reader" <chris+tag@example.com>, other@example.com';
      for (const field of ["#to", "#cc", "#bcc"]) await type(field, recipient);
      await type("#subject", sample);
      await type(".compose-modal .rich-text-input", sample);
      assert.equal(
        await run(`document.querySelector('#subject').value`),
        sample,
        "Reply shortcut must not replace the draft",
      );
      assert.equal(
        await run(`document.querySelector('.compose-modal').checkValidity()`),
        true,
      );
      await click('[title="Close and save draft"]');
      const draft = await run(
        `JSON.parse(localStorage.getItem('mymail-messages')).find(m=>m.subject===${JSON.stringify(sample)})`,
      );
      for (const field of ["to", "cc", "bcc"])
        assert.equal(draft[field], recipient);
      assert.equal(draft.body, sample);
      for (const view of ["Contacts", "Calendar"]) {
        await click(`[title="${view}"]`);
        await click(".compose-button");
        const names = await run(
          `Array.from(document.querySelectorAll('.form-grid input')).filter(el=>['text','tel','email'].includes(el.type)).map(el=>el.name)`,
        );
        for (const name of names)
          await type(
            `[name="${name}"]`,
            name === "email" ? 'chris"quoted"+tag@example.com' : sample,
          );
        await click('[title="Close dialog"]');
      }
      await click('[title="Settings"]');
      await click("#settings-tab-signatures");
      await type(".settings-content .rich-text-input", sample);
      await click("#settings-tab-accounts");
      await run(
        `Array.from(document.querySelectorAll('.connection-card')).find(el=>el.textContent.includes('IMAP / SMTP')).querySelector('button').click()`,
      );
      await settle();
      for (const name of ["email", "password", "imapHost", "smtpHost"])
        await type(
          `[name="${name}"]`,
          name === "email" ? 'chris"quoted"+tag@example.com' : sample,
        );
      await click('[title="Close dialog"]');
      await click('[title="Mail"]');
      await click('[aria-label="Manage labels"]');
      await type("#label-name", sample);
      console.log(
        "PASS: quotes, @, punctuation and shortcut letters in To/Cc/Bcc, subject, body, search, contacts, calendar, signatures, account settings and labels; quoted recipient validation and saved drafts.",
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
