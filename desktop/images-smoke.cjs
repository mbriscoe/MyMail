const { app, BrowserWindow } = require("electron");
const express = require("express");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
app.setPath("userData", fs.mkdtempSync(path.join(os.tmpdir(), "mymail-images-")));
app.whenReady().then(async () => {
  const fixture = express();
  fixture.get("/api/accounts", (_, res) => res.json([]));
  fixture.use((_, res, next) => {
    res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data: blob:");
    next();
  });
  fixture.use(express.static(path.join(__dirname, "../dist")));
  const server = fixture.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  const win = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
  const run = code => win.webContents.executeJavaScript(code, true);
  const settle = () => new Promise(resolve => setTimeout(resolve, 150));
  const waitFor = async code => {
    for (let n = 0; n < 60; n++) {
      if (await run(code)) return;
      await settle();
    }
    throw new Error("Timed out: " + code);
  };
  const button = '[aria-label="Download images for this message"]';
  let downloads = 0;
  win.webContents.session.protocol.handle("https", () => {
    downloads++;
    return new Response(Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64"), {
      headers: { "Content-Type": "image/gif" },
    });
  });
  try {
    await win.loadURL(`http://127.0.0.1:${server.address().port}`);
    await waitFor(`!!document.querySelector('button[title="Settings"]')`);
    await settle();
    await run(`localStorage.setItem('mymail-download-images-automatically', 'false');
      localStorage.setItem('mymail-messages', JSON.stringify([
        {id:'image-a',name:'Sender',email:'sender@example.test',subject:'Remote images',folder:'Inbox',body:'Images',html:'<img src="https://images.example.test/a.png">'},
        {id:'image-b',name:'Sender',email:'sender@example.test',subject:'Other message',folder:'Inbox',body:'Other',html:'<img src="https://images.example.test/b.png">'},
        {id:'image-c',name:'Sender',email:'sender@example.test',subject:'Text only',folder:'Inbox',body:'Text',html:'<p>No images here</p>'}
      ]));`);
    await win.reload();
    await waitFor(`!!document.querySelector('${button}')`);
    await settle();
    assert.equal(downloads, 0, "Hidden images make no requests");
    await run(`document.querySelector('${button}').click()`);
    await waitFor(`document.querySelector('.email-html')?.contentDocument?.querySelector('img')?.naturalWidth === 1`);
    assert.ok(downloads > 0, "Button downloads and displays the image under desktop CSP");
    assert.equal(await run(`!!document.querySelector('${button}')`), false);
    assert.equal(await run(`localStorage.getItem('mymail-download-images-automatically')`), "false");
    const previousDownloads = downloads;
    await run(`document.querySelectorAll('.message-row')[1].click()`);
    await waitFor(`!!document.querySelector('${button}')`);
    await settle();
    assert.equal(downloads, previousDownloads, "Permission is limited to the selected message");
    await run(`document.querySelectorAll('.message-row')[2].click()`);
    await settle();
    assert.equal(await run(`!!document.querySelector('${button}')`), false, "No download button for text-only mail");
    await run(`localStorage.setItem('mymail-download-images-automatically', 'true')`);
    await win.reload();
    await waitFor(`document.querySelector('.email-html')?.contentDocument?.querySelector('img')?.naturalWidth === 1`);
    assert.equal(await run(`!!document.querySelector('${button}')`), false, "Automatic downloads need no button");
    console.log("PASS: blocked images make no requests; message button loads images; permission stays local; text-only and automatic modes hide the button.");
    app.exit(0);
  } catch (error) { console.error(error, { downloads }); console.error(await run(`document.querySelector('.email-html')?.srcdoc`)); app.exit(1); }
  finally { server.close(); }
}).catch(error => { console.error(error); app.exit(1); });
