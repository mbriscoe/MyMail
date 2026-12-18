const { app, BrowserWindow } = require("electron");
const express = require("express");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
app.setPath(
  "userData",
  fs.mkdtempSync(path.join(os.tmpdir(), "mymail-calendar-")),
);
app
  .whenReady()
  .then(async () => {
    const fixture = express();
    fixture.get("/api/accounts", (_, res) => res.json([]));
    let holidayRequests = 0;
    fixture.get("/api/holidays/uk", (_, res) => {
      if (++holidayRequests === 1) return res.status(503).json({ error: "Holiday service temporarily unavailable" });
      const year = new Date().getFullYear();
      res.json(Object.fromEntries(["england-and-wales", "scotland", "northern-ireland"].map(region => [region, { events: [
        { title: "Christmas Day", date: `${year}-12-25`, notes: "" },
        ...(region === "scotland" ? [{ title: "St Andrew’s Day", date: `${year}-11-30`, notes: "" }] : []),
        { title: "New Year’s Day", date: `${year + 1}-01-01`, notes: "" },
      ] }])));
    });
    let releaseSync;
    fixture.get("/api/sync", (_, res) => {
      releaseSync = () => res.json({ accounts: [], messages: [], contacts: [], events: [] });
    });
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
    const settle = () => new Promise((resolve) => setTimeout(resolve, 100));
    const click = async (selector) => {
      await run(`document.querySelector(${JSON.stringify(selector)}).click()`);
      await settle();
    };
    const input = async (selector, value, tag = "HTMLInputElement") => {
      await run(
        `(() => {const el=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(${tag}.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));})()`,
      );
      await settle();
    };
    const saved = () =>
      run(`JSON.parse(localStorage.getItem('mymail-events'))`);
    const openHolidayImport = async () => {
      assert.equal(await run(`document.querySelector('.calendar-view [title="Import UK holidays"]')`), null);
      await click('[title="Settings"]');
      await click('#settings-tab-general');
      await click('[title="Import UK holidays"]');
    };
    try {
      const url = `http://127.0.0.1:${server.address().port}`;
      await win.loadURL(url);
      await settle();
      await click('[title="Calendar"]');
      const chooseView = async (name) => {
        await run(`Array.from(document.querySelectorAll('.calendar-view-switch button')).find(b => b.textContent === ${JSON.stringify(name)}).click()`);
        await settle();
      };
      assert.equal(await run(`document.querySelectorAll('.calendar-day').length`), 42);
      await chooseView("Day");
      assert.equal(await run(`document.querySelectorAll('.schedule-column').length`), 1);
      const dayTitle = await run(`document.querySelector('.calendar-toolbar h2').textContent`);
      await click('[title="Next day"]');
      assert.notEqual(await run(`document.querySelector('.calendar-toolbar h2').textContent`), dayTitle);
      await click('[title="Previous day"]');
      assert.equal(await run(`document.querySelector('.calendar-toolbar h2').textContent`), dayTitle);
      await chooseView("Week");
      assert.equal(await run(`document.querySelectorAll('.schedule-column').length`), 7);
      assert.match(await run(`document.querySelector('.schedule-date').textContent`), /^Mon/);
      const weekTitle = await run(`document.querySelector('.calendar-toolbar h2').textContent`);
      await click('[title="Next week"]');
      assert.notEqual(await run(`document.querySelector('.calendar-toolbar h2').textContent`), weekTitle);
      await click('[title="Previous week"]');
      assert.equal(await run(`document.querySelector('.calendar-toolbar h2').textContent`), weekTitle);
      await win.loadURL(url);
      await settle();
      await click('[title="Calendar"]');
      assert.equal(await run(`document.querySelector('.calendar-view-switch [aria-pressed="true"]').textContent`), "Week");
      await chooseView("Month");
      await click('.calendar-day.today .calendar-date-button');
      assert.equal(await run(`document.querySelectorAll('.schedule-column').length`), 1);
      await run(`document.querySelector('.schedule-slot[aria-label$="at 14:00"]').dispatchEvent(new MouseEvent('dblclick', {bubbles:true}))`);
      await settle();
      assert.equal(await run(`document.querySelector('[name="time"]').value`), "14:00");
      await click('[title="Close dialog"]');
      // Exercise real pointer capture and hit testing, including reverse drags.
      const point = (selector, fraction = 0.5) => run(`(() => {const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height*${fraction})};})()`);
      const drag = async (from, to, cancel = false) => {
        win.webContents.sendInputEvent({ type: "mouseMove", ...from });
        win.webContents.sendInputEvent({ type: "mouseDown", button: "left", clickCount: 1, ...from });
        await settle();
        win.webContents.sendInputEvent({ type: "mouseMove", ...to, modifiers: ["leftButtonDown"] });
        await settle();
        assert.ok(await run(`!!document.querySelector('.schedule-selection, .calendar-selected')`), "Selection preview appears while dragging");
        if (cancel) {
          win.webContents.sendInputEvent({ type: "keyDown", keyCode: "Escape" });
          win.webContents.sendInputEvent({ type: "keyUp", keyCode: "Escape" });
          await settle();
        }
        win.webContents.sendInputEvent({ type: "mouseUp", button: "left", clickCount: 1, ...to });
        await settle();
      };
      await drag(await point('.schedule-slot[aria-label$="at 10:00"]', 0.3), await point('.schedule-slot[aria-label$="at 09:00"]', 0.05));
      assert.equal(await run(`document.querySelector('[name="time"]').value`), "09:00");
      assert.equal(await run(`document.querySelector('[name="endTime"]').value`), "10:30");
      await click('[title="Close dialog"]');
      await drag(await point('.schedule-slot[aria-label$="at 09:00"]'), await point('.schedule-slot[aria-label$="at 10:00"]'), true);
      assert.equal(await run(`!!document.querySelector('.calendar-modal')`), false, "Escape cancels creation");
      await chooseView("Week");
      const weekDates = await run(`Array.from(document.querySelectorAll('.schedule-column')).map(e=>e.dataset.selectionDate)`);
      await drag(await point('.schedule-column:nth-child(2) .schedule-slot[aria-label$="at 09:00"]', 0.05), await point('.schedule-column:nth-child(3) .schedule-slot[aria-label$="at 10:00"]', 0.05));
      assert.equal(await run(`document.querySelector('[name="date"]').value`), weekDates[0]);
      assert.equal(await run(`document.querySelector('[name="endTime"]').value`), "10:15");
      assert.equal(await run(`document.querySelector('[name="endDate"]').value`), weekDates[1]);
      await click('[title="Close dialog"]');
      await drag(await point('.schedule-all-day > div:nth-of-type(3)'), await point('.schedule-all-day > div:nth-of-type(1)'));
      assert.equal(await run(`document.querySelector('[name="allDay"]').value`), "true");
      assert.equal(await run(`document.querySelector('[name="lastDate"]').value`), weekDates[2]);
      await click('[title="Close dialog"]');
      await chooseView("Month");
      const monthDates = await run(`Array.from(document.querySelectorAll('.calendar-day')).map(e=>e.dataset.selectionDate)`);
      await drag(await point('.calendar-day:nth-of-type(17)', 0.8), await point('.calendar-day:nth-of-type(13)', 0.8));
      assert.equal(await run(`document.querySelector('[name="date"]').value`), monthDates[5]);
      assert.equal(await run(`document.querySelector('[name="lastDate"]').value`), monthDates[9]);
      assert.equal(await run(`document.querySelector('[name="allDay"]').value`), "true");
      await click('[title="Close dialog"]');
      await chooseView("Month");
      await click(".compose-button");
      const bounds = () =>
        run(
          `(() => {const r=document.querySelector('.calendar-modal').getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};})()`,
        );
      const beforeResize = await bounds();
      const grip = {
        x: Math.floor(beforeResize.x + beforeResize.width - 10),
        y: Math.floor(beforeResize.y + beforeResize.height - 10),
      };
      win.webContents.sendInputEvent({ type: "mouseMove", ...grip });
      win.webContents.sendInputEvent({
        type: "mouseDown",
        button: "left",
        clickCount: 1,
        ...grip,
      });
      await settle();
      win.webContents.sendInputEvent({
        type: "mouseMove",
        x: grip.x + 80,
        y: grip.y - 60,
        modifiers: ["leftButtonDown"],
      });
      await settle();
      win.webContents.sendInputEvent({
        type: "mouseUp",
        button: "left",
        clickCount: 1,
        x: grip.x + 80,
        y: grip.y - 60,
      });
      await settle();
      const afterResize = await bounds();
      assert.ok(
        afterResize.width > beforeResize.width + 40,
        "Calendar editor widens by dragging its resize grip",
      );
      assert.ok(
        afterResize.height < beforeResize.height - 20,
        "Calendar editor height can be reduced",
      );
      const header = { x: Math.floor(afterResize.x + 80), y: Math.floor(afterResize.y + 24) };
      win.webContents.sendInputEvent({ type: "mouseDown", button: "left", clickCount: 1, ...header });
      win.webContents.sendInputEvent({ type: "mouseMove", x: header.x + 50, y: header.y + 30, modifiers: ["leftButtonDown"] });
      win.webContents.sendInputEvent({ type: "mouseUp", button: "left", clickCount: 1, x: header.x + 50, y: header.y + 30 });
      await settle();
      const moved = await bounds();
      assert.ok(moved.x > afterResize.x + 30, "Calendar dialog can be moved by its header");
      await click('[title="Close dialog"]');
      await click('.compose-button');
      assert.deepEqual(await bounds(), moved, "Dialog size and position survive closing");
      await win.loadURL(url);
      await settle();
      await click('[title="Calendar"]');
      await click('.compose-button');
      assert.deepEqual(await bounds(), moved, "Dialog size and position survive reload");
      await run(`document.querySelector('.event-form').scrollTop = 10000`);
      assert.equal(await run(`(() => { const b = document.querySelector('.modal-header button.primary').getBoundingClientRect(); const h = document.querySelector('.modal-header').getBoundingClientRect(); return b.top >= h.top && b.bottom <= h.bottom; })()`), true, "Save remains visible while the form is scrolled");
      await input('[name="title"]', "Planning & notes");
      await input(
        '[name="description"]',
        "Agenda\nBring project notes <safe>",
        "HTMLTextAreaElement",
      );
      await input('[name="location"]', "https://example.com/meeting");
      await input('[name="time"]', "11:00");
      assert.equal(await run(`document.querySelector('[name="endTime"]').value`), "12:00");
      await input('[name="endTime"]', "10:00");
      await click('.modal-header button.primary');
      assert.match(await run(`document.querySelector('.toast').textContent`), /End time must be after/);
      await input('[name="endTime"]', "12:30");
      await click(".event-reminders button.secondary");
      assert.equal(
        await run(`document.querySelectorAll('.event-reminder-row').length`),
        2,
      );
      await input('[name="visibility"]', "private", "HTMLSelectElement");
      await click('.modal-header button.primary');
      let event = (await saved())[0];
      assert.equal(event.description, "Agenda\nBring project notes <safe>");
      assert.equal(event.reminders.overrides.length, 2);
      assert.equal(event.duration, 90);
      await chooseView("Day");
      assert.match(await run(`document.querySelector('.schedule-event').textContent`), /Planning & notes/);
      await chooseView("Week");
      assert.match(await run(`document.querySelector('.schedule-event').textContent`), /Planning & notes/);
      await chooseView("Month");
      await click('[title="Sync calendar"]');
      assert.equal(typeof releaseSync, "function", "Background sync is pending");
      await click(".calendar-event");
      assert.equal(await run(`document.querySelector('[name="endTime"]').value`), "12:30");
      assert.equal(
        await run(`document.querySelector('[name="location"]').value`),
        "https://example.com/meeting",
      );
      assert.equal(await run(`document.querySelector('[aria-label="Reminder 1 minutes before"]').value`), "10");
      assert.equal(await run(`document.querySelector('.modal-header button.primary').textContent`), "Save changes", "Background sync does not label an unsaved event as saving");
      assert.equal(await run(`document.querySelector('.modal-header button.primary').disabled`), false, "Background sync does not disable event saving");
      releaseSync();
      await settle();
      assert.equal(
        await run(`document.querySelector('[name="description"]').value`),
        event.description,
      );
      await click(".event-all-day input");
      // Use calendar arithmetic so this also runs on the last day of a month.
      await run(
        `(() => {const el=document.querySelector('[name="lastDate"]');const d=new Date(${JSON.stringify(event.date)}+'T12:00:00');d.setDate(d.getDate()+1);const value=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));})()`,
      );
      await click('.modal-header button.primary');
      event = (await saved())[0];
      assert.equal(event.time, "All day");
      assert.equal(
        await run(`document.querySelectorAll('.calendar-event').length`),
        2,
      );
      // New all-day entries must submit without any start-time field.
      await click('.compose-button');
      await input('[name="title"]', "New all-day event");
      await click('.event-all-day input');
      assert.equal(await run(`document.querySelector('[name="time"]')`), null);
      assert.equal(await run(`document.querySelector('.event-form').checkValidity()`), true);
      await click('.modal-header button.primary');
      assert.equal((await saved()).find(e => e.title === "New all-day event").time, "All day");
      await openHolidayImport();
      assert.match(await run(`document.querySelector('.holiday-import [role="alert"]').textContent`), /temporarily unavailable/);
      await click('.holiday-import .secondary');
      assert.equal(await run(`document.querySelectorAll('.holiday-preview li').length`), 1);
      await click('.holiday-import .primary');
      assert.equal((await saved()).filter(e => e.source === "govuk-bank-holidays").length, 1);
      await openHolidayImport();
      assert.equal(await run(`document.querySelector('.holiday-import .primary').disabled`), true);
      await input('[aria-label="Holiday region"]', "scotland", "HTMLSelectElement");
      assert.equal(await run(`document.querySelector('.holiday-import .primary').textContent`), "Import 1 holiday");
      await click('.holiday-import .primary');
      assert.equal((await saved()).filter(e => e.source === "govuk-bank-holidays").length, 2);
      await win.loadURL(url);
      await settle();
      await click('[title="Calendar"]');
      assert.equal((await saved()).filter(e => e.source === "govuk-bank-holidays").length, 2);
      await openHolidayImport();
      assert.equal(await run(`document.querySelector('[aria-label="Holiday region"]').value`), "scotland");
      await input('[aria-label="Holiday year"]', String(new Date().getFullYear() + 1), "HTMLSelectElement");
      assert.equal(await run(`document.querySelectorAll('.holiday-preview li').length`), 1);
      await click('[title="Close dialog"]');
      await win.loadURL(url);
      await settle();
      assert.equal((await saved()).find(e => e.title === "Planning & notes").reminders.overrides.length, 2);
      await run(
        `localStorage.setItem('mymail-events', JSON.stringify([{id:'due',title:'Reminder fixture',date:'2026-12-15',time:'10:00',startAt:new Date(Date.now()+60000).toISOString(),reminders:{useDefault:false,overrides:[{method:'popup',minutes:1}]}}]))`,
      );
      await win.loadURL(url);
      await settle();
      assert.match(
        await run(
          `document.querySelector('.calendar-reminder-alert').textContent`,
        ),
        /Reminder fixture/,
      );
      await click(".calendar-reminder-alert .text-button");
      await win.loadURL(url);
      await settle();
      assert.equal(
        await run(
          `document.querySelectorAll('.calendar-reminder-alert').length`,
        ),
        0,
      );
      console.log(
        "PASS: day/week/month views, drag creation and previews, reverse and multi-day selections, Escape cancellation, navigation, view persistence, hourly event creation, calendar resizing, notes, meeting links, multiple reminders, all-day ranges and reminder delivery without replay.",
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
