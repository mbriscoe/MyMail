// Verifies the actual Windows encryption service without creating accounts.
const { app, safeStorage } = require("electron");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
app
  .whenReady()
  .then(async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "mymail-crypto-"));
    const file = path.join(dir, "fixture.enc");
    try {
      assert.equal(await safeStorage.isAsyncEncryptionAvailable(), true);
      const text = JSON.stringify({ test: "not-a-real-credential" });
      await fs.writeFile(file, await safeStorage.encryptStringAsync(text));
      const disk = await fs.readFile(file);
      assert.equal(disk.includes(Buffer.from("not-a-real-credential")), false);
      assert.equal((await safeStorage.decryptStringAsync(disk)).result, text);
      console.log(
        "PASS: Windows encryption, disk round-trip, and plaintext absence",
      );
    } finally {
      await fs.unlink(file).catch(() => {});
      await fs.rmdir(dir);
    }
    app.quit();
  })
  .catch((e) => {
    console.error(e.message);
    app.exit(1);
  });
