const fs = require("node:fs");
const path = require("node:path");
const asar = require("@electron/asar");

function verifyPackage(archive) {
  const files = new Set(
    asar
      .listPackage(archive)
      .map((file) => file.replaceAll("\\", "/").replace(/^\//, "")),
  );
  const required = [
    "package.json",
    "desktop/main.cjs",
    "desktop/preload.cjs",
    "dist/index.html",
  ];
  const serverDirectory = path.join(__dirname, "../server");
  for (const entry of fs.readdirSync(serverDirectory, { recursive: true })) {
    if (entry.endsWith(".js") && !entry.endsWith(".test.js"))
      required.push("server/" + entry.replaceAll("\\", "/"));
  }
  const missing = required.filter((file) => !files.has(file));
  if (missing.length)
    throw new Error(
      "Desktop package is missing required files: " + missing.join(", "),
    );
  console.log(
    "Desktop package verified: frontend, preload, and all server modules included.",
  );
}

module.exports = async (context) =>
  verifyPackage(path.join(context.appOutDir, "resources/app.asar"));
module.exports.verifyPackage = verifyPackage;
if (require.main === module) verifyPackage(path.resolve(process.argv[2]));
