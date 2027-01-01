// "Sign in with Hugging Face", so nobody has to copy a key. The user signs in
// in their normal browser, and this app never sees the password.
// https://huggingface.co/docs/hub/oauth

const { SITE } = require("./huggingface.cjs");

// Names this app to Hugging Face. It isn't a secret. Without it, sign-in is hidden.
const CLIENT_ID = "";

const PROVIDER = "huggingface";
const SCOPES = "openid profile inference-api";
const TIMEOUT_MS = 15_000;
const DAY_MS = 24 * 60 * 60 * 1000;

class SignInError extends Error {}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });
}

/**
 * Wraps the key store, so a sign-in works like a key everywhere else.
 * @param {ReturnType<typeof import("./keys.cjs").createKeyStore>} store
 */
function createSignIn(store, { clientId = CLIENT_ID, tick = 1000 } = {}) {
  async function post(path, fields, signal = AbortSignal.timeout(TIMEOUT_MS)) {
    const response = await fetch(`${SITE}/oauth/${path}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, ...fields }).toString(),
      redirect: "error",
      signal,
    });
    return response.json();
  }

  async function save(tokens, oldRefresh) {
    const saved = {
      access: tokens.access_token,
      refresh: tokens.refresh_token ?? oldRefresh ?? null,
      expires: tokens.expires_in ? Date.now() + tokens.expires_in * 1000 : null,
    };
    await store.set(PROVIDER, { key: JSON.stringify(saved) });
    return saved;
  }

  /** The saved tokens, or null if there are none or it is a pasted key. */
  function readTokens(login) {
    return login?.key.startsWith("{") ? JSON.parse(login.key) : null;
  }

  let refreshing = null;
  async function refresh(tokens) {
    const answer = await post("token", {
      grant_type: "refresh_token",
      refresh_token: tokens.refresh,
    }).catch(() => ({}));
    if (answer.access_token) return save(answer, tokens.refresh);
    // The user took the access back, or it ran out.
    if (answer.error === "invalid_grant") await store.remove(PROVIDER);
    return tokens.expires > Date.now() && answer.error !== "invalid_grant" ? tokens : null;
  }

  return {
    ...store,
    available: clientId !== "",

    async get(id) {
      const login = await store.get(id);
      let tokens = id === PROVIDER ? readTokens(login) : null;
      if (!tokens) return login;
      if (tokens.refresh && tokens.expires && tokens.expires - Date.now() < DAY_MS) {
        // A refresh token may only work once, so never use it twice at a time.
        refreshing ??= refresh(tokens).finally(() => {
          refreshing = null;
        });
        tokens = await refreshing;
      }
      return tokens && { key: tokens.access, signedIn: true };
    },

    /** Also tells Hugging Face to forget the sign-in. */
    async remove(id) {
      const tokens = id === PROVIDER ? readTokens(await store.get(id)) : null;
      await store.remove(id);
      if (tokens) {
        await post("revoke", { token: tokens.refresh ?? tokens.access }).catch(() => {});
      }
    },

    /** `onCode` gets the code to show and the page to open. Resolves once it is saved. */
    async signIn({ signal, onCode }) {
      let start;
      try {
        start = await post("device", { scope: SCOPES });
      } catch (error) {
        throw new SignInError("Hugging Face can't be reached. Check your internet.", {
          cause: error,
        });
      }
      const page = start.verification_uri_complete ?? start.verification_uri;
      if (!start.device_code || !URL.canParse(page) || new URL(page).origin !== SITE) {
        throw new SignInError("Hugging Face didn't start the sign-in. Try again later.");
      }
      onCode({ code: String(start.user_code), page });

      let seconds = start.interval ?? 5;
      const end = Date.now() + (start.expires_in ?? 900) * 1000;
      while (Date.now() < end) {
        await wait(seconds * tick, signal);
        // A failed try isn't the end. The user may still be typing.
        const answer = await post("token", {
          grant_type: "urn:ietf:params:oauth:grant-type:device_code",
          device_code: start.device_code,
        }).catch(() => ({}));
        signal.throwIfAborted();
        if (answer.access_token) {
          await save(answer);
          return;
        }
        if (answer.error === "slow_down") seconds += 5;
        else if (answer.error === "access_denied") throw new SignInError("You said no there.");
        else if (answer.error === "expired_token") break;
        else if (answer.error && answer.error !== "authorization_pending") {
          throw new SignInError(`Hugging Face refused the sign-in: ${String(answer.error).slice(0, 80)}`);
        }
      }
      throw new SignInError("The code ran out. Try again.");
    },
  };
}

module.exports = { createSignIn };
