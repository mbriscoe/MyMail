const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loginOptions, repairLoginItem } = require("./login.cjs");

const appPath = "C:\\Users\\Test User\\Code\\MyMail";
const executable = "C:\\Program Files\\MyMail\\MyMail.exe";
const developmentApp = { isPackaged: false, getAppPath: () => appPath };

test("login arguments leave Windows quoting to Electron", () => {
  assert.deepEqual(loginOptions(developmentApp, executable), {
    path: executable,
    args: [appPath],
  });
  assert.deepEqual(loginOptions({ isPackaged: true }, executable), {
    path: executable,
    args: [],
  });
});

for (const enabled of [true, false]) {
  test(`repair preserves Windows startup enabled=${enabled}`, () => {
    let settings;
    repairLoginItem({
      ...developmentApp,
      getLoginItemSettings(options) {
        assert.deepEqual(options.args, [`"${appPath}"`]);
        return { openAtLogin: true, executableWillLaunchAtLogin: enabled };
      },
      setLoginItemSettings(value) { settings = value; },
    }, "win32");
    assert.deepEqual(settings, {
      path: process.execPath,
      args: [appPath],
      openAtLogin: true,
      enabled,
    });
  });
}

test("repair leaves absent or already corrected entries alone", () => {
  repairLoginItem({
    ...developmentApp,
    getLoginItemSettings: () => ({ openAtLogin: false }),
    setLoginItemSettings: () => assert.fail("Unexpected startup change"),
  }, "win32");
  repairLoginItem({ isPackaged: true }, "win32");
  repairLoginItem(developmentApp, "darwin");
});
