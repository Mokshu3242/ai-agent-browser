// The user's own Google and GitHub logins. They sign in on the real site, in a
// normal tab, and the browser keeps the login like any other browser does. This
// file only checks whether a login is there. It never returns what is in one.

const LOGINS = {
  google: {
    url: "https://accounts.google.com/",
    domains: ["google.com", "youtube.com"],
    isSignedIn: (cookies) => cookies.some(({ name, value }) => name === "SID" && value !== ""),
  },
  github: {
    url: "https://github.com/login",
    domains: ["github.com"],
    isSignedIn: (cookies) =>
      cookies.some(({ name, value }) => name === "logged_in" && value === "yes"),
  },
};

/** @param {import("electron").Cookies} cookies */
function createLogins(cookies) {
  return {
    has: (id) => Object.hasOwn(LOGINS, id),
    urlOf: (id) => LOGINS[id].url,

    list: () =>
      Promise.all(
        Object.entries(LOGINS).map(async ([id, { domains, isSignedIn }]) => ({
          id,
          signedIn: isSignedIn(await cookies.get({ domain: domains[0] })),
        })),
      ),

    /** Forgets the login on this laptop. */
    async signOut(id) {
      for (const domain of LOGINS[id].domains) {
        for (const cookie of await cookies.get({ domain })) {
          const host = cookie.domain.replace(/^\./, "");
          await cookies.remove(`https://${host}${cookie.path}`, cookie.name);
        }
      }
      await cookies.flushStore();
    },
  };
}

module.exports = { createLogins };
