// What each site may use. Everything is off until the user turns it on for that
// site, and nothing here can be changed by a page or an agent.

const fs = require("fs");

/** Our names, and what Electron calls them. */
const PERMISSIONS = {
  downloads: [],
  camera: ["video"],
  microphone: ["audio"],
  notifications: ["notifications"],
  clipboard: ["clipboard-sanitized-write"],
};

/** The site a page belongs to. Null when it can't be trusted with anything. */
function siteOf(value) {
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  const onThisLaptop = ["localhost", "127.0.0.1"].includes(url.hostname);
  return url.protocol === "https:" || (url.protocol === "http:" && onThisLaptop) ? url.origin : null;
}

function createSites(file) {
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") console.error("Site permissions:", error.message);
  }
  const allowedOn = (site) => (Object.hasOwn(saved, site) ? saved[site] : []);

  function save(site, allowed) {
    saved = Object.fromEntries(Object.entries(saved).filter(([name]) => name !== site));
    if (allowed.length > 0) saved[site] = allowed;
    // A crash halfway must not damage the file.
    fs.writeFileSync(`${file}.new`, JSON.stringify(saved), { mode: 0o600 });
    fs.renameSync(`${file}.new`, file);
  }

  return {
    may: (value, permission) => {
      const site = siteOf(value);
      return site !== null && allowedOn(site).includes(permission);
    },

    /** Whether the page may use this, by Electron's name. `media` lists audio and video. */
    mayUse(value, name, media = []) {
      const wanted = name === "media" ? media : [name];
      return (
        wanted.length > 0 &&
        wanted.every((item) => {
          const found = Object.keys(PERMISSIONS).find((id) => PERMISSIONS[id].includes(item));
          return found !== undefined && this.may(value, found);
        })
      );
    },

    permissions: (value) =>
      Object.keys(PERMISSIONS).map((id) => ({ id, on: allowedOn(siteOf(value)).includes(id) })),

    set(value, permission, on) {
      const site = siteOf(value);
      if (!site || !Object.hasOwn(PERMISSIONS, permission)) throw new Error("Unknown permission");
      const others = allowedOn(site).filter((id) => id !== permission);
      save(site, on === true ? [...others, permission] : others);
    },

    reset: (value) => save(siteOf(value), []),
    list: () => Object.entries(saved).map(([site, allowed]) => ({ site, allowed })),
  };
}

module.exports = { createSites, siteOf };
