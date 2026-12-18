// Runs the built UI against fixture accounts in a temporary Chromium session.
// No mail provider is contacted and no real message is sent.
const { app, BrowserWindow } = require("electron");
const express = require("express");
const assert = require("node:assert/strict");
const path = require("node:path");
let server, window;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
app.commandLine.appendSwitch("disable-gpu");
app
  .whenReady()
  .then(async () => {
    const fixture = express();
    let sent;
    const accounts = [
      { id: "a", email: "alice@example.com", type: "imap" },
      { id: "b", email: "bob@example.com", type: "imap" },
    ];
    fixture.use(express.json());
    fixture.get("/api/accounts", (_, res) => res.json(accounts));
    fixture.post("/api/send", (req, res) => {
      sent = req.body;
      res.json({ ok: true });
    });
    fixture.use(express.static(path.join(__dirname, "../dist")));
    server = fixture.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    window = new BrowserWindow({
      show: false,
      width: 1440,
      height: 1000,
      webPreferences: {
        partition: "html-smoke",
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
      },
    });
    const errors = [];
    window.webContents.on("console-message", (_event, ...args) => {
      const details = args[0];
      if (typeof details === "object" && details.level === "error")
        errors.push(details.message);
    });
    const evaluate = (fn, ...args) =>
      window.webContents
        .executeJavaScript(
          `(${fn.toString()})(...${JSON.stringify(args)})`,
          true,
        )
        .catch((error) => {
          console.error("Failed UI evaluation:", fn.toString(), args, errors);
          throw error;
        });
    async function waitFor(fn) {
      for (let n = 0; n < 100; n++) {
        if (await evaluate(fn)) return;
        await delay(50);
      }
      throw new Error("Timed out: " + fn.toString());
    }
    async function click(selector) {
      await evaluate((s) => {
        const el = document.querySelector(s);
        if (!el) throw Error("Missing " + s);
        el.click();
      }, selector);
      await delay(60);
    }
    async function edit(selector, value) {
      await evaluate(
        (s, v) => {
          const el = document.querySelector(s);
          if (el.isContentEditable) {
            el.innerHTML = v;
            el.dispatchEvent(new InputEvent("input", { bubbles: true }));
          } else {
            const prototype =
              el.tagName === "SELECT"
                ? HTMLSelectElement.prototype
                : HTMLInputElement.prototype;
            Object.getOwnPropertyDescriptor(prototype, "value").set.call(el, v);
            el.dispatchEvent(
              new Event(el.tagName === "SELECT" ? "change" : "input", {
                bubbles: true,
              }),
            );
          }
        },
        selector,
        value,
      );
      await delay(60);
    }
    try {
      await window.loadURL(`http://127.0.0.1:${server.address().port}`);
      await waitFor(() =>
        document.body.textContent.includes("alice@example.com"),
      );
      await click('button[title="Settings"]');
      await click("#settings-tab-signatures");
      await edit('[aria-label="Signature"]', "<p><b>Alice signature</b></p>");
      await evaluate(() => {
        const editor = document.querySelector('[aria-label="Signature"]');
        editor.focus();
        const range = document.createRange();
        range.selectNodeContents(editor.querySelector("b"));
        const selection = getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        editor.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      });
      await edit('[aria-label="Font family"]', "Georgia");
      await edit('[aria-label="Font size"]', "5");
      await edit('[aria-label="Text colour"]', "#123456");
      await click('button[aria-label="Align centre"]');
      await click('button[aria-label="Insert link"]');
      await edit('.editor-insert input[type="url"]', "https://example.com");
      await click(".editor-insert button");
      const richAlice = await evaluate(
        () =>
          JSON.parse(localStorage.getItem("mymail-signatures-v1"))[
            "alice@example.com"
          ],
      );
      assert.match(richAlice, /font-family: Georgia/);
      assert.match(richAlice, /font-size: 24px/);
      assert.match(richAlice, /color: rgb\(18, 52, 86\)/);
      assert.match(richAlice, /text-align: center/);
      assert.match(richAlice, /href="https:\/\/example.com"/);
      assert.match(richAlice, />Alice signature</);
      await evaluate(() => {
        const editor = document.querySelector('[aria-label="Signature"]');
        editor.focus();
        const range = document.createRange();
        range.selectNodeContents(editor);
        range.collapse(false);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
        editor.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      });
      await click('button[aria-label="Insert image"]');
      await evaluate(() => {
        const data = Uint8Array.from(
          atob(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
          ),
          (c) => c.charCodeAt(0),
        );
        const transfer = new DataTransfer();
        transfer.items.add(new File([data], "logo.png", { type: "image/png" }));
        const input = document.querySelector(
          '.rich-text-editor input[type="file"]',
        );
        input.files = transfer.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await waitFor(
        () => !!document.querySelector('[aria-label="Signature"] img'),
      );
      await edit(".signature-account select", "b");
      await edit(
        '[aria-label="Signature"]',
        '<p style="font-family:Verdana;font-size:18px;color:#123456;text-align:right"><i>Bob signature</i></p>',
      );
      await click("#settings-tab-appearance");
      assert.equal(
        await evaluate(
          () => !!document.querySelector('input[name="appearance"]'),
        ),
        true,
      );
      await click("#settings-tab-signatures");
      assert.match(
        await evaluate(
          () => document.querySelector('[aria-label="Signature"]').innerHTML,
        ),
        /Bob signature/,
      );
      await click('button[aria-label="Close dialog"]');
      await evaluate(() =>
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "c" })),
      );
      await waitFor(
        () => !!document.querySelector('[aria-label="Message body"]'),
      );
      await edit(".compose-field select", "a");
      assert.match(
        await evaluate(
          () => document.querySelector('[aria-label="Message body"]').innerHTML,
        ),
        /Alice signature/,
      );
      const inserted = await evaluate(
        () => document.querySelector('[aria-label="Message body"]').innerHTML,
      );
      assert.match(inserted, /font-family: Georgia/);
      assert.match(inserted, /font-size: 24px/);
      assert.match(inserted, /data:image\/png;base64/);
      await edit(
        '[aria-label="Message body"]',
        '<p>My <b>formatted message</b></p><div data-mymail-signature="true"><br><b>Alice signature</b></div>',
      );
      await edit(".compose-field select", "b");
      let html = await evaluate(
        () => document.querySelector('[aria-label="Message body"]').innerHTML,
      );
      assert.match(html, /<b>formatted message<\/b>/);
      assert.match(html, /Bob signature/);
      assert.doesNotMatch(html, /Alice signature/);
      assert.equal((html.match(/data-mymail-signature/g) || []).length, 1);
      await edit("#to", "recipient@example.com");
      await edit("#subject", "HTML smoke message");
      await click('button[aria-label="Close and save draft"]');
      const draft = await evaluate(() =>
        JSON.parse(localStorage.getItem("mymail-messages")).find(
          (m) => m.subject === "HTML smoke message",
        ),
      );
      assert.match(draft.html, /<b>formatted message<\/b>/);
      assert.equal(draft.account, "b");
      await window.reload();
      await waitFor(() => !!document.querySelector('button[title="Settings"]'));
      assert.match(
        await evaluate(() => localStorage.getItem("mymail-signatures-v1")),
        /Alice signature/,
      );
      // Navigate using the actual folder and message controls.
      await waitFor(
        () =>
          !!document.querySelector('#account-folders-b button[title="Drafts"]'),
      );
      await click('#account-folders-b button[title="Drafts"]');
      await waitFor(() => !!document.querySelector(".email-html"));
      await evaluate(() =>
        [...document.querySelectorAll(".message-row")]
          .find((el) => el.textContent.includes("HTML smoke message"))
          ?.click(),
      );
      // Some layouts use a different row class; click the visible subject as fallback.
      if (!(await evaluate(() => !!document.querySelector(".compose-modal")))) {
        await evaluate(() =>
          [...document.querySelectorAll("strong, h3")]
            .find((el) => el.textContent === "HTML smoke message")
            ?.click(),
        );
      }
      await waitFor(() => !!document.querySelector(".compose-modal"));
      html = await evaluate(
        () => document.querySelector('[aria-label="Message body"]').innerHTML,
      );
      assert.match(html, /formatted message/);
      assert.equal((html.match(/data-mymail-signature/g) || []).length, 1);
      await click('.compose-modal button[type="submit"]');
      await waitFor(() => !document.querySelector(".compose-modal"));
      assert.equal(sent.accountId, "b");
      assert.match(sent.html, /<b>formatted message<\/b>/);
      assert.match(sent.html, /font-family: Verdana/);
      assert.match(sent.html, /text-align: right/);
      assert.match(sent.body, /My formatted message/);
      assert.doesNotMatch(sent.body, /<b>/);
      const stored = await evaluate(() =>
        JSON.parse(localStorage.getItem("mymail-messages")).find(
          (m) => m.folder === "Sent",
        ),
      );
      assert.match(stored.html, /formatted message/);
      // Render hostile incoming HTML, then forward its formatted content.
      await evaluate(() => {
        const mails = JSON.parse(localStorage.getItem("mymail-messages"));
        mails.unshift({
          id: "incoming-html",
          name: "Sender",
          email: "sender@example.com",
          subject: "Incoming HTML",
          account: "b",
          folder: "Inbox",
          body: "Formatted incoming",
          html: '<style>body{background:rgb(240,240,240)}</style><p><b>Formatted incoming</b></p><script>parent.__emailScriptRan=true</script><img src="data:image/png;base64,invalid" onerror="parent.__emailScriptRan=true"><form><input></form>',
        });
        localStorage.setItem("mymail-messages", JSON.stringify(mails));
      });
      window.reload();
      await waitFor(
        () =>
          !!document.querySelector('#account-folders-b button[title="Inbox"]'),
      );
      await click('#account-folders-b button[title="Inbox"]');
      await waitFor(
        () =>
          !!document
            .querySelector(".email-html")
            ?.contentDocument?.querySelector("b"),
      );
      assert.equal(await evaluate(() => window.__emailScriptRan), undefined);
      assert.equal(
        await evaluate(
          () =>
            !!document
              .querySelector(".email-html")
              .contentDocument.querySelector("script,form,input,[onerror]"),
        ),
        false,
      );
      await evaluate(() =>
        [...document.querySelectorAll(".reply-buttons button")]
          .find((el) => el.textContent.includes("Forward"))
          .click(),
      );
      await waitFor(() => !!document.querySelector(".compose-modal"));
      const forwarded = await evaluate(
        () => document.querySelector('[aria-label="Message body"]').innerHTML,
      );
      assert.match(forwarded, /<b>Formatted incoming<\/b>/);
      assert.match(forwarded, /Bob signature/);
      assert.ok(
        forwarded.indexOf("Bob signature") < forwarded.indexOf("<blockquote>"),
      );
      assert.deepEqual(errors, []);
      console.log(
        "HTML UI smoke passed: tabs, signatures, sender changes, draft save/reopen, persistence, and HTML send payload.",
      );
      app.exit(0);
    } catch (error) {
      console.error(error);
      app.exit(1);
    } finally {
      server?.close();
    }
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
