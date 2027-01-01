// Makes the folder for a release: the app, ready to run, with the licences.
// Run "npm run pack" on Windows. GitHub zips the folder when a version is tagged.

const fs = require("node:fs");
const path = require("node:path");
const { install } = require("./install-app.cjs");

const project = path.join(__dirname, "..");
const target = path.join(project, "dist", "AI Agent Browser");
const LICENCES = {
  "LICENSE-ai-agent-browser.txt": "LICENSE",
  "THIRD-PARTY.md": "THIRD-PARTY.md",
  "LICENSE-hanken-grotesk.txt": "apps/desktop/renderer/src/assets/LICENSE-hanken-grotesk.txt",
  "LICENSE-cmu-serif.txt": "apps/desktop/electron/fonts/LICENSE-cmu-serif.txt",
  "LICENSE-react.txt": "apps/desktop/renderer/node_modules/react/LICENSE",
};

fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(path.dirname(target), { recursive: true });
const { program, encrypted } = install(target);
for (const [name, from] of Object.entries(LICENCES)) fs.copyFileSync(path.join(project, from), path.join(target, name));
if (!encrypted) {
  console.error("Login encryption is off in this build, so it can't be a release.");
  process.exit(1);
}
console.log(`Ready: ${program}`);
