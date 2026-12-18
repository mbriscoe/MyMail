const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  nativeImage,
  shell,
  dialog,
  session,
  safeStorage,
  ipcMain,
  Notification,
} = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const crypto = require("node:crypto");
const { pathToFileURL } = require("node:url");
const { loginOptions: getLoginOptions, repairLoginItem } = require("./login.cjs");

app.setName("MyMail");
app.setAppUserModelId("com.mymail.desktop");
const port = 47832,
  origin = `http://127.0.0.1:${port}`;
let window,
  tray,
  backend,
  quitting = false,
  storageQueue = Promise.resolve();
const dataPath = () => app.getPath("userData");
const iconPath = path.join(__dirname, "assets", "icon.png");
const vaultPath = () => path.join(dataPath(), "accounts.enc");
const statePath = () => path.join(dataPath(), "window.json");
const preferencesPath = () => path.join(dataPath(), "preferences.json");
let preferences = { closeToTray: false };
const loginOptions = () => getLoginOptions(app);
function desktopPreferences() {
  const login = app.getLoginItemSettings(loginOptions());
  return {
    closeToTray: preferences.closeToTray,
    messageDensity: preferences.messageDensity,
    openAtLogin:
      login.openAtLogin && login.executableWillLaunchAtLogin !== false,
  };
}
function registerPreferences() {
  const checkSender = (event) => {
    if (
      event.sender !== window?.webContents ||
      event.senderFrame !== window.webContents.mainFrame ||
      new URL(event.senderFrame.url).origin !== origin
    )
      throw new Error("Settings are only available in the MyMail window.");
  };
  ipcMain.handle("desktop:get-preferences", (event) => {
    checkSender(event);
    return desktopPreferences();
  });
  ipcMain.handle("desktop:set-preferences", async (event, patch) => {
    checkSender(event);
    if (
      !patch ||
      Object.keys(patch).some(
        (key) =>
          key === "messageDensity"
            ? !["comfortable", "compact"].includes(patch[key])
            : !["closeToTray", "openAtLogin"].includes(key) ||
              typeof patch[key] !== "boolean",
      )
    )
      throw new Error("Invalid desktop settings.");
    if ("closeToTray" in patch || "messageDensity" in patch) {
      storageQueue = storageQueue.catch(() => {}).then(async () => {
        const next = { ...preferences };
        if ("closeToTray" in patch) next.closeToTray = patch.closeToTray;
        if ("messageDensity" in patch) next.messageDensity = patch.messageDensity;
        await fs.writeFile(preferencesPath(), JSON.stringify(next));
        preferences = next;
      });
      await storageQueue;
    }
    if (typeof patch.openAtLogin === "boolean") {
      app.setLoginItemSettings({
        ...loginOptions(),
        openAtLogin: patch.openAtLogin,
      });
      if (desktopPreferences().openAtLogin !== patch.openAtLogin)
        throw new Error(
          "Windows could not update startup. Check Startup apps in Windows Settings.",
        );
    }
    return desktopPreferences();
  });
}

async function loadAccounts() {
  try {
    const decrypted = await safeStorage.decryptStringAsync(
      await fs.readFile(vaultPath()),
    );
    return JSON.parse(decrypted.result);
  } catch (e) {
    if (e.code === "ENOENT") return [];
    throw new Error(
      "MyMail could not unlock saved accounts. Your Windows credentials may have changed. The encrypted file has been kept. " +
        e.message,
    );
  }
}
function saveAccounts(accounts) {
  // Queue writes so refreshed tokens and disconnects cannot overwrite each other.
  const snapshot = JSON.stringify(accounts);
  storageQueue = storageQueue
    .catch(() => {})
    .then(async () => {
      const encrypted = await safeStorage.encryptStringAsync(snapshot);
      const temp = vaultPath() + ".tmp";
      await fs.writeFile(temp, encrypted);
      await fs.rename(temp, vaultPath());
    });
  return storageQueue;
}
function showWindow() {
  if (!window) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}
ipcMain.on("desktop:reminder", (event, reminder) => {
  if (
    !window ||
    event.sender !== window.webContents ||
    !Notification.isSupported()
  )
    return;
  if (typeof reminder?.title !== "string" || typeof reminder?.body !== "string")
    return;
  const notification = new Notification({
    title: "MyMail · " + reminder.title.slice(0, 200),
    body: reminder.body.slice(0, 1000),
    icon: iconPath,
  });
  notification.on("click", showWindow);
  notification.show();
});
function openExternal(url) {
  try {
    const u = new URL(url);
    if (["https:", "http:"].includes(u.protocol))
      shell.openExternal(url).catch(() => {});
  } catch {}
}
async function openConfig() {
  const p = path.join(dataPath(), "config.env");
  try {
    await fs.access(p);
  } catch {
    await fs.writeFile(
      p,
      "# MyMail Google connection setup\n# Enable Gmail, Calendar and People APIs in Google Cloud.\n# Create a Web application OAuth client and use this redirect URI:\n# http://127.0.0.1:47832/api/auth/google/callback\n# Add your Google account as a test user on the OAuth consent screen.\n# Fill these values, save, then restart MyMail.\nGOOGLE_CLIENT_ID=\nGOOGLE_CLIENT_SECRET=\nGOOGLE_REDIRECT_URI=http://127.0.0.1:47832/api/auth/google/callback\n",
    );
  }
  const error = await shell.openPath(p);
  if (error) await shell.showItemInFolder(p);
}
function createMenu() {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: "File",
        submenu: [
          {
            label: "New message",
            accelerator: "CmdOrCtrl+N",
            click: () => {
              showWindow();
              window.webContents.send("desktop:compose");
            },
          },
          { type: "separator" },
          { label: "Google connection setup…", click: openConfig },
          {
            label: "Open app data folder",
            click: () => shell.openPath(dataPath()),
          },
          { type: "separator" },
          { role: "quit" },
        ],
      },
      {
        label: "Edit",
        submenu: [
          { role: "undo" },
          { role: "redo" },
          { type: "separator" },
          { role: "cut" },
          { role: "copy" },
          { role: "paste" },
          { role: "selectAll" },
        ],
      },
      {
        label: "View",
        submenu: [
          { role: "reload" },
          { role: "resetZoom" },
          { role: "zoomIn" },
          { role: "zoomOut" },
          { type: "separator" },
          { role: "togglefullscreen" },
          ...(!app.isPackaged ? [{ role: "toggleDevTools" }] : []),
        ],
      },
      { label: "Window", submenu: [{ role: "minimize" }, { role: "close" }] },
      {
        label: "Help",
        submenu: [
          {
            label: "About MyMail",
            click: () =>
              dialog.showMessageBox(window, {
                type: "info",
                title: "About MyMail",
                message: "MyMail " + app.getVersion(),
                detail:
                  "Your mail, calendar and contacts in one calm desktop workspace.\n\nGoogle and IMAP accounts are saved using Windows-backed encryption. Connect your email accounts in Settings to get started.",
              }),
          },
        ],
      },
    ]),
  );
}
async function createWindow() {
  let bounds = { width: 1440, height: 940 };
  try {
    const saved = JSON.parse(await fs.readFile(statePath(), "utf8"));
    if (Number.isFinite(saved.width) && Number.isFinite(saved.height))
      bounds = {
        width: Math.max(980, Math.min(saved.width, 2560)),
        height: Math.max(680, Math.min(saved.height, 1600)),
        maximized: saved.maximized,
      };
  } catch {}
  window = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    minWidth: 980,
    minHeight: 680,
    title: "MyMail",
    backgroundColor: "#17273e",
    icon: iconPath,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      backgroundThrottling: false,
      preload: path.join(__dirname, "preload.cjs"),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
      partition: "persist:mymail",
    },
  });
  if (process.platform === "win32") {
    window.setAppDetails({
      appId: "com.mymail.desktop",
      appIconPath: path.join(__dirname, "assets", "icon.ico"),
      relaunchCommand: `"${process.execPath}"${app.isPackaged ? "" : ` "${app.getAppPath()}"`}`,
      relaunchDisplayName: "MyMail",
    });
  }
  window.once("ready-to-show", () => {
    if (bounds.maximized) window.maximize();
    window.show();
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(origin + "/api/attachments?"))
      window.webContents.downloadURL(url);
    else openExternal(url);
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (new URL(url).origin !== origin) {
      event.preventDefault();
      openExternal(url);
    }
  });
  window.webContents.on("will-attach-webview", (event) =>
    event.preventDefault(),
  );
  window.on("close", (event) => {
    const b = window.getNormalBounds();
    fs.writeFile(
      statePath(),
      JSON.stringify({
        width: b.width,
        height: b.height,
        maximized: window.isMaximized(),
      }),
    ).catch(() => {});
    if (!quitting && preferences.closeToTray && tray) {
      event.preventDefault();
      window.hide();
    }
  });
  window.webContents.on("render-process-gone", () =>
    dialog.showErrorBox(
      "MyMail needs to restart",
      "The mail window stopped unexpectedly. Close and reopen MyMail; your saved data is retained.",
    ),
  );
  await window.loadURL(origin);
  createMenu();
  tray = new Tray(
    nativeImage.createFromPath(iconPath).resize({ width: 24, height: 24 }),
  );
  tray.setToolTip("MyMail");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Open MyMail", click: showWindow },
      {
        label: "New message",
        click: () => {
          showWindow();
          window.webContents.send("desktop:compose");
        },
      },
      { type: "separator" },
      { label: "Quit MyMail", click: () => app.quit() },
    ]),
  );
  tray.on("double-click", showWindow);
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", showWindow);
  app
    .whenReady()
    .then(async () => {
      await fs.mkdir(dataPath(), { recursive: true });
      try {
        const saved = JSON.parse(await fs.readFile(preferencesPath(), "utf8"));
        preferences.closeToTray = saved.closeToTray === true;
        if (["comfortable", "compact"].includes(saved.messageDensity))
          preferences.messageDensity = saved.messageDensity;
      } catch (error) {
        if (error.code !== "ENOENT")
          console.warn("Could not read desktop preferences", error.message);
      }
      repairLoginItem(app);
      registerPreferences();
      const dotenv = require("dotenv");
      dotenv.config({ path: path.join(dataPath(), "config.env"), quiet: true });
      if (!app.isPackaged)
        dotenv.config({
          path: path.join(__dirname, "..", ".env"),
          quiet: true,
        });
      process.env.PORT = String(port);
      process.env.APP_ORIGIN = origin;
      process.env.MYMAIL_DESKTOP = "1";
      process.env.MYMAIL_DESKTOP_TOKEN = crypto.randomBytes(32).toString("hex");
      process.env.GOOGLE_REDIRECT_URI = origin + "/api/auth/google/callback";
      if (!(await safeStorage.isAsyncEncryptionAvailable()))
        throw new Error(
          "Windows credential encryption is unavailable. MyMail will not save account passwords without encryption.",
        );
      const accounts = await loadAccounts();
      backend = await import(
        pathToFileURL(path.join(__dirname, "..", "server", "index.js")).href
      );
      backend.configureDesktopAccounts(accounts, saveAccounts);
      await new Promise((resolve, reject) => {
        if (backend.server.listening) resolve();
        else backend.server.once("listening", resolve);
        backend.server.once("error", reject);
      });
      const ses = session.fromPartition("persist:mymail");
      ses.setPermissionRequestHandler((_wc, _permission, callback) =>
        callback(false),
      );
      ses.setPermissionCheckHandler(() => false);
      ses.webRequest.onBeforeSendHeaders(
        { urls: [origin + "/*"] },
        (details, callback) => {
          details.requestHeaders["X-MyMail-Desktop"] =
            process.env.MYMAIL_DESKTOP_TOKEN;
          callback({ requestHeaders: details.requestHeaders });
        },
      );
      ses.webRequest.onHeadersReceived(
        { urls: [origin + "/*"] },
        (details, callback) =>
          callback({
            responseHeaders: {
              ...details.responseHeaders,
              "Content-Security-Policy": [
                "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' https: data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
              ],
            },
          }),
      );
      backend.desktopEvents.on("google-connected", () => {
        if (window && !window.isDestroyed()) {
          window.loadURL(origin + "/?connected=google");
          showWindow();
        }
      });
      backend.desktopEvents.on("storage-error", () =>
        dialog.showErrorBox(
          "Could not save account changes",
          "Your account remains available for this session, but encrypted storage could not be updated. Check the app data folder is writable.",
        ),
      );
      await createWindow();
      console.log("MyMail desktop ready");
    })
    .catch((error) => {
      dialog.showErrorBox("MyMail could not start", error.message);
      app.quit();
    });
  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", (event) => {
    if (quitting) return;
    event.preventDefault();
    quitting = true;
    tray?.destroy();
    storageQueue
      .catch(() => {})
      .finally(() => {
        backend?.server.close();
        app.quit();
      });
  });
}
