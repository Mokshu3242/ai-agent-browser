// What only the installed app needs. While developing, Vite serves the UI.

const { app, net, protocol, shell } = require("electron");
const path = require("path");
const { pathToFileURL } = require("url");

const UI_SCHEME = "ai-browser-ui";
const UI_FOLDER = path.join(__dirname, "../renderer/dist");
const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

// Has to happen before the app is ready. "Standard" gives the UI its own storage.
protocol.registerSchemesAsPrivileged([
  { scheme: UI_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

/** Serves the built UI, and no other file. */
function serveUi() {
  protocol.handle(UI_SCHEME, async ({ url }) => {
    const { pathname } = new URL(url);
    const file = path.join(UI_FOLDER, pathname === "/" ? "index.html" : decodeURIComponent(pathname));
    if (!file.startsWith(UI_FOLDER + path.sep)) return new Response(null, { status: 404 });
    try {
      const response = await net.fetch(pathToFileURL(file).href);
      const headers = new Headers(response.headers);
      headers.set("Content-Security-Policy", CSP);
      return new Response(response.body, { headers });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}

/** Windows takes the name and icon on the taskbar from this shortcut. */
function addToStartMenu({ appId, icon }) {
  if (process.platform !== "win32") return;
  const file = path.join(
    app.getPath("appData"),
    "Microsoft/Windows/Start Menu/Programs/AI Agent Browser.lnk",
  );
  const written = shell.writeShortcutLink(file, "create", {
    target: process.execPath,
    description: "AI Agent Browser",
    appUserModelId: appId,
    icon,
    iconIndex: 0,
  });
  if (!written) console.error("Couldn't add the app to the Start menu.");
}

module.exports = { addToStartMenu, serveUi, UI_SCHEME };
