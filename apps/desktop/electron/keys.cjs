// Keeps API keys on this laptop, encrypted by the operating system. On Windows
// only the same Windows user can read them back. Keys never go to the UI, a web
// page or a model.

const fs = require("fs/promises");

/** @param {{ file: string, safeStorage: import("electron").SafeStorage }} options */
function createKeyStore({ file, safeStorage }) {
  async function read() {
    try {
      return JSON.parse(await fs.readFile(file, "utf8"));
    } catch (error) {
      if (error.code === "ENOENT" || error instanceof SyntaxError) return {};
      throw error;
    }
  }

  async function write(entries) {
    // A crash halfway through must not cost the user their other keys.
    const draft = `${file}.new`;
    await fs.writeFile(draft, JSON.stringify(entries, null, 2), { mode: 0o600 });
    await fs.rename(draft, file);
  }

  // Changes run one after another, so two saves can't undo each other.
  let queue = Promise.resolve();
  function change(edit) {
    const result = queue.then(async () => write(await edit(await read())));
    queue = result.catch(() => {});
    return result;
  }

  async function canEncrypt() {
    // Linux without a password manager only scrambles, it doesn't protect.
    if (process.platform === "linux" && safeStorage.getSelectedStorageBackend() === "basic_text") {
      return false;
    }
    return safeStorage.isAsyncEncryptionAvailable();
  }

  return {
    /** Null if there is no key, or if this user can't decrypt it. */
    async get(id) {
      const entries = await read();
      if (!Object.hasOwn(entries, id)) return null;
      try {
        const { result } = await safeStorage.decryptStringAsync(
          Buffer.from(entries[id].key, "base64"),
        );
        return { key: result, account: entries[id].account };
      } catch {
        return null;
      }
    },

    async set(id, { key, account }) {
      if (!(await canEncrypt())) {
        throw new Error("This computer can't store the key safely, so it wasn't saved.");
      }
      const encrypted = await safeStorage.encryptStringAsync(key);
      await change((entries) => ({
        ...entries,
        [id]: { key: encrypted.toString("base64"), ...(account && { account }) },
      }));
    },

    remove: (id) => change(({ [id]: _removed, ...others }) => others),
  };
}

module.exports = { createKeyStore };
