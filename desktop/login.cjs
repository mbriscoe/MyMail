function loginOptions(app, executable = process.execPath) {
  return {
    path: executable,
    // Electron escapes each argument when writing the Windows Run entry.
    args: app.isPackaged ? [] : [app.getAppPath()],
  };
}

function repairLoginItem(app, platform = process.platform) {
  if (platform !== "win32" || app.isPackaged) return;
  const options = loginOptions(app);
  const legacy = app.getLoginItemSettings({
    ...options,
    args: [`"${app.getAppPath()}"`],
  });
  if (legacy.openAtLogin) {
    app.setLoginItemSettings({
      ...options,
      openAtLogin: true,
      enabled: legacy.executableWillLaunchAtLogin !== false,
    });
  }
}

module.exports = { loginOptions, repairLoginItem };
