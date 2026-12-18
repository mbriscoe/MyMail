// Exercises the built column controls with disposable fixture data, without providers.
const { app, BrowserWindow } = require("electron");
const express = require("express");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const output = fs.mkdtempSync(path.join(os.tmpdir(), "mymail-columns-"));
app.setPath("userData", output);
let server;
app
  .whenReady()
  .then(async () => {
    const fixture = express();
    fixture.get("/api/accounts", (_, res) => res.json([]));
    fixture.use(express.static(path.join(__dirname, "../dist")));
    server = fixture.listen(0, "127.0.0.1");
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
        console.error("Failed renderer check:", code);
        throw error;
      }
    };
    const delay = () => new Promise((resolve) => setTimeout(resolve, 100));
    const click = async (title) => {
      await run(`document.querySelector('button[title="${title}"]').click()`);
      await delay();
    };
    const widths = () =>
      run(
        `Object.fromEntries(['.sidebar-shell','.message-list','.reader'].map(s=>[s, Math.round(document.querySelector(s).getBoundingClientRect().width)]))`,
      );
    const capture = async (name) =>
      fs.writeFileSync(
        path.join(output, name + ".png"),
        (await window.webContents.capturePage()).toPNG(),
      );
    try {
      const url = `http://127.0.0.1:${server.address().port}`;
      await window.loadURL(url);
      await delay();
      await run(
        `localStorage.setItem('mymail-column-widths', JSON.stringify({sidebar:310,messages:500})); localStorage.setItem('mymail-messages',JSON.stringify([{id:'fixture',account:'local',live:true,name:'Column preview',email:'preview@example.com',subject:'More space for reading',body:'Collapse either blue column using its header icon. Expand it to return to your saved width.',folder:'Inbox',time:'Today'}]));`,
      );
      await window.loadURL(url);
      await delay();
      const expanded = await widths();
      assert.equal(expanded[".sidebar-shell"], 310);
      assert.equal(expanded[".message-list"], 500);
      assert.equal(
        await run(`(() => {
        const header = document.querySelector('.topbar').getBoundingClientRect();
        return header.x === 0 && header.y === 0 && header.width === innerWidth &&
          ['.rail','.sidebar-shell','main'].every(s => document.querySelector(s).getBoundingClientRect().top === header.bottom);
      })()`),
        true,
      );
      assert.equal(
        await run(
          `getComputedStyle(document.querySelector('.reader')).backgroundColor`,
        ),
        "rgb(255, 255, 255)",
      );
      await capture("expanded");
      await run(`document.querySelector('.message-row').click()`);
      await delay();
      await click("Toggle side panel");
      assert.equal(
        await run(
          `document.querySelectorAll('.mini-calendar-grid button').length`,
        ),
        42,
      );
      const agendaWidth = await run(
        `document.querySelector('.agenda').getBoundingClientRect().width`,
      );
      await run(
        `document.querySelector('[aria-label="Resize calendar sidebar"]').focus()`,
      );
      window.webContents.sendInputEvent({ type: "keyDown", keyCode: "Left" });
      window.webContents.sendInputEvent({ type: "keyUp", keyCode: "Left" });
      await delay();
      assert.equal(
        await run(
          `document.querySelector('.agenda').getBoundingClientRect().width`,
        ),
        agendaWidth + 12,
      );
      await run(`(() => {
        const start = new Date();
        const key = d => d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
        const future = new Date(start); future.setDate(future.getDate()+3);
        localStorage.setItem('mymail-events',JSON.stringify([
          {id:'today-fixture',title:'Today appointment',date:key(start),time:'10:00',duration:30},
          {id:'future-fixture',title:'Future appointment',date:key(future),time:'11:00',duration:60}
        ]));
      })()`);
      await window.loadURL(url);
      await delay();
      await run(`document.querySelector('.message-row').click()`);
      await delay();
      assert.equal(await run(`!!document.querySelector('.agenda')`), true);
      assert.equal(
        await run(
          `document.querySelector('.agenda').getBoundingClientRect().width`,
        ),
        agendaWidth + 12,
      );
      assert.equal(
        await run(`document.querySelectorAll('.agenda-event').length`),
        1,
      );
      await run(
        `(() => { const select = document.querySelector('.agenda-range select'); select.value='week'; select.dispatchEvent(new Event('change',{bubbles:true})); })()`,
      );
      await delay();
      assert.equal(
        await run(`document.querySelectorAll('.agenda-event').length`),
        2,
      );
      await run(`document.querySelector('.agenda-event').click()`);
      await delay();
      assert.equal(await run(`!!document.querySelector('.modal')`), true);
      await click("Close dialog");
      const handle = await run(
        `(() => { const r=document.querySelector('[aria-label="Resize calendar sidebar"]').getBoundingClientRect(); return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+100)}; })()`,
      );
      window.webContents.sendInputEvent({ type: "mouseMove", ...handle });
      window.webContents.sendInputEvent({
        type: "mouseDown",
        button: "left",
        clickCount: 1,
        ...handle,
      });
      window.webContents.sendInputEvent({
        type: "mouseMove",
        x: handle.x - 30,
        y: handle.y,
      });
      window.webContents.sendInputEvent({
        type: "mouseUp",
        button: "left",
        clickCount: 1,
        x: handle.x - 30,
        y: handle.y,
      });
      await delay();
      assert.equal(
        await run(
          `document.querySelector('.agenda').getBoundingClientRect().width`,
        ),
        agendaWidth + 42,
      );
      await run(
        `document.querySelector('.mini-calendar-grid [aria-pressed="true"]').click()`,
      );
      await delay();
      assert.equal(
        await run(
          `document.querySelector('.mini-calendar-grid [aria-pressed="true"]').getAttribute('aria-current')`,
        ),
        "date",
      );
      await run(`document.querySelector('[aria-label="Next month"]').click()`);
      await delay();
      await run(
        `document.querySelector('.mini-calendar-grid button:not(.outside)').click()`,
      );
      await delay();
      assert.equal(
        await run(`document.querySelectorAll('.agenda-event').length`),
        0,
      );
      await run(`document.querySelector('.agenda-today').click()`);
      await delay();
      assert.equal(
        await run(`document.querySelectorAll('.agenda-event').length`),
        2,
      );
      assert.equal(
        await run(
          `Array.from(document.querySelectorAll('.mini-calendar-grid button')).every((button,index) => new Date(button.getAttribute('aria-label')).getDay() === (index+1)%7)`,
        ),
        true,
      );
      await capture("calendar-agenda");
      await click("Close agenda");
      await window.loadURL(url);
      await delay();
      assert.equal(await run(`!!document.querySelector('.agenda')`), false);

      await click("Collapse mailboxes");
      assert.equal((await widths())[".sidebar-shell"], 44);
      assert.ok((await widths())[".reader"] > expanded[".reader"]);
      assert.equal(
        await run(
          `document.querySelector('#folder-sidebar').getClientRects().length`,
        ),
        0,
      );
      assert.equal(
        await run(
          `document.querySelector('[title="Expand mailboxes"]').getAttribute('aria-expanded')`,
        ),
        "false",
      );
      await click("Collapse message list");
      assert.equal((await widths())[".message-list"], 44);
      assert.equal(
        await run(
          `document.querySelector('#message-list-content').getClientRects().length`,
        ),
        0,
      );
      assert.equal(
        await run(`document.querySelectorAll('.column-resizer').length`),
        0,
      );
      await capture("collapsed");
      await window.loadURL(url);
      await delay();
      assert.equal((await widths())[".sidebar-shell"], 44);
      assert.equal((await widths())[".message-list"], 44);
      await click("Expand mailboxes");
      await click("Expand message list");
      assert.deepEqual(await widths(), expanded);
      assert.equal(
        await run(`document.querySelectorAll('.column-resizer').length`),
        2,
      );
      await run(`document.querySelector('.messages-toggle').focus()`);
      window.webContents.sendInputEvent({ type: "keyDown", keyCode: "Enter" });
      window.webContents.sendInputEvent({ type: "char", keyCode: "\r" });
      window.webContents.sendInputEvent({ type: "keyUp", keyCode: "Enter" });
      await delay();
      assert.equal((await widths())[".message-list"], 44);
      assert.equal(
        await run(`document.activeElement.title`),
        "Expand message list",
      );
      await click("Collapse mailboxes");
      window.setSize(700, 900);
      await delay();
      assert.equal(
        await run(`document.querySelector('#message-list-content').hidden`),
        false,
      );
      assert.equal(
        await run(
          `getComputedStyle(document.querySelector('.messages-toggle')).display`,
        ),
        "none",
      );
      await run(`document.querySelector('.mobile-menu').click()`);
      await delay();
      assert.equal(
        await run(
          `getComputedStyle(document.querySelector('#folder-sidebar')).display`,
        ),
        "flex",
      );
      for (const width of [700, 390]) {
        window.setSize(width, 900);
        await delay();
        assert.equal(
          await run(
            `document.querySelector('#folder-sidebar').getBoundingClientRect().top === document.querySelector('.topbar').getBoundingClientRect().bottom`,
          ),
          true,
        );
      }
      window.setSize(1440, 1000);
      await delay();
      assert.equal((await widths())[".message-list"], 44);
      assert.equal((await widths())[".sidebar-shell"], 44);
      await click("Expand mailboxes");
      await click("Expand message list");
      await click("Calendar");
      await run(
        `Array.from(document.querySelectorAll('.calendar-toolbar button')).find(button=>button.textContent.trim()==='Today').click()`,
      );
      await delay();
      assert.equal(
        await run(`Array.from(document.querySelectorAll('.calendar-day')).every((cell,index) => {
        const monthStart=new Date(new Date().getFullYear(),new Date().getMonth(),1);
        const offset=(monthStart.getDay()+6)%7;
        const expected=new Date(monthStart.getFullYear(),monthStart.getMonth(),1-offset+index);
        return Number(cell.querySelector('span').textContent)===expected.getDate();
      })`),
        true,
      );
      await click("Mail");
      await delay();
      await click("Switch to dark mode");
      await click("Collapse message list");
      assert.equal((await widths())[".message-list"], 44);
      await capture("dark-collapsed");
      console.log(
        "PASS: full-width header, columns below header, collapse/expand, restored widths, saved state, keyboard focus, agenda drag/keyboard sizing, mini calendar, event ranges, mobile folders and dark mode.",
      );
      console.log("Preview images: " + output);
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

