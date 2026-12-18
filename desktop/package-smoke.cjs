const { app, BrowserWindow, session } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
app.commandLine.appendSwitch("disable-gpu");
app.whenReady().then(async () => {
  let backend;
  try {
    const archive = path.resolve(process.argv[2]);
    const origin = "http://127.0.0.1:3199";
    process.env.PORT = "3199";
    process.env.APP_ORIGIN = origin;
    process.env.MYMAIL_DESKTOP = "1";
    process.env.MYMAIL_DESKTOP_TOKEN = "package-smoke-test";
    backend = await import(
      pathToFileURL(path.join(archive, "server/index.js")).href
    );
    backend.configureDesktopAccounts([], async () => {});
    if (!backend.server.listening)
      await new Promise((resolve, reject) => {
        backend.server.once("listening", resolve);
        backend.server.once("error", reject);
      });
    const partition = "package-smoke";
    session
      .fromPartition(partition)
      .webRequest.onBeforeSendHeaders(
        { urls: [origin + "/*"] },
        (details, callback) => {
          details.requestHeaders["X-MyMail-Desktop"] =
            process.env.MYMAIL_DESKTOP_TOKEN;
          callback({ requestHeaders: details.requestHeaders });
        },
      );
    const window = new BrowserWindow({
      show: false,
      webPreferences: {
        partition,
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
      },
    });
    await window.loadURL(origin);
    for (let n = 0; n < 100; n++) {
      if (
        await window.webContents.executeJavaScript(
          '!!document.querySelector("button[title=Settings]")',
        )
      )
        break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const ready = await window.webContents.executeJavaScript(`(async () => {
      document.querySelector('button[title="Settings"]').click();
      const response = await fetch('/api/accounts');
      return { status: response.status, accounts: await response.json() };
    })()`);
    assert.equal(ready.status, 200);
    assert.deepEqual(ready.accounts, []);
    console.log(
      "Packaged app startup passed: ASAR server imports, bundled frontend, and authenticated desktop API.",
    );
    backend.server.close();
    app.exit(0);
  } catch (error) {
    console.error(error);
    backend?.server.close();
    app.exit(1);
  }
});
