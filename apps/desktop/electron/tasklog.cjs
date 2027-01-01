// A record of what agents did, kept in a file on this laptop. It holds the goal,
// the sites, the actions and the answer. It never holds what was typed or full addresses.

const fs = require("fs/promises");

const KEEP_LINES = 2_000;
const KEEP_DAYS = 30;

function createTaskLog(file) {
  async function readLines() {
    try {
      return (await fs.readFile(file, "utf8")).split("\n").filter(Boolean);
    } catch (error) {
      if (error.code === "ENOENT") return [];
      throw error;
    }
  }

  async function rewrite(lines) {
    await fs.writeFile(`${file}.new`, lines.map((line) => `${line}\n`).join(""), { mode: 0o600 });
    await fs.rename(`${file}.new`, file);
  }

  let queue = Promise.resolve();
  function inOrder(work) {
    const result = queue.then(work);
    queue = result.catch((error) => console.error("Task log:", error.message));
    return result;
  }

  return {
    add(entry) {
      const line = JSON.stringify({ time: new Date().toISOString(), ...entry });
      inOrder(() => fs.appendFile(file, `${line}\n`, { mode: 0o600 })).catch(() => {});
    },

    /** Newest task first. */
    list: () =>
      inOrder(async () => {
        const all = await readLines();
        const oldest = new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString();
        const lines = all.filter((line) => (/"time":"([^"]+)"/.exec(line)?.[1] ?? "") >= oldest);
        if (lines.length < all.length) await rewrite(lines);
        if (lines.length > KEEP_LINES) {
          await rewrite(lines.slice(-KEEP_LINES / 2));
        }
        const tasks = new Map();
        for (const line of lines) {
          let entry;
          try {
            entry = JSON.parse(line);
          } catch {
            continue;
          }
          const { task, type, ...rest } = entry;
          if (type === "start") {
            tasks.set(task, { id: task, goal: rest.goal, time: rest.time, end: "Interrupted", answer: "", steps: [] });
          } else if (type === "action") {
            tasks.get(task)?.steps.push(rest);
          } else if (tasks.has(task)) {
            tasks.get(task).end = rest.result;
            tasks.get(task).answer = rest.answer ?? "";
          }
        }
        return [...tasks.values()].reverse().slice(0, 50);
      }),

    /** Takes out one task with all its steps. */
    remove: (id) =>
      inOrder(async () => {
        const lines = await readLines();
        await rewrite(
          lines.filter((line) => {
            try {
              return JSON.parse(line).task !== id;
            } catch {
              return false;
            }
          }),
        );
      }),

    clear: () => inOrder(() => fs.rm(file, { force: true })),
  };
}

module.exports = { createTaskLog };
