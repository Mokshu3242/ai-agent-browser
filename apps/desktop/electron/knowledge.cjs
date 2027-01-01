// What the agents know between tasks: notes, skills, tasks they lined up, and the
// rules on the Agents screen. It is one file on this laptop.
//
// Notes and skills can come from web pages, so they are hints and never orders.
// They can't change what an agent may do. That is up to policy.cjs.

const { randomUUID } = require("crypto");
const fs = require("fs");
const { fitText } = require("./assistant.cjs");
const { checkRuleChange, ruleValue, RULES, STRICTNESS, sitesInGoal } = require("./policy.cjs");
const { DAYS, dayOf, findDue, isTime, timeOf } = require("./schedule.cjs");

const LIMITS = { notes: 200, noteChars: 300, skills: 50, nameChars: 60, stepsChars: 1_500, todo: 20, goalChars: 500 };

const BUILT_IN = [
  {
    id: "web-research",
    name: "Web research",
    when: "Finding pages on a topic and comparing what they say",
    steps: "Open a search site and search for the topic. Open two or three good pages, one after another. Compare what they say, and name each site in the answer.",
  },
  {
    id: "summarising",
    name: "Summarising",
    when: "Making a long page short",
    steps: "Scroll to the end before you answer. Give the main points first, in a few short lines. Leave out menus and ads.",
  },
  {
    id: "citations",
    name: "Citations",
    when: "Facts that need a source",
    steps: "For every fact in the answer, add the address of the page and a short quote from it.",
  },
  {
    id: "data-extraction",
    name: "Data extraction",
    when: "Turning tables, lists and prices into rows",
    steps: "Scroll through the whole list. Give one line for each item, with the same details in the same order. Say what was missing.",
  },
  {
    id: "document-questions",
    name: "Document questions",
    when: "Answering questions about a long document",
    steps: "Scroll until you find the part about the question. Answer from that part only, and quote the line it comes from.",
  },
  {
    id: "repeat-a-workflow",
    name: "Repeat a workflow",
    when: "Doing the same steps for several things",
    steps: "Do the steps for the first thing and check that it worked. Then do the same for the next one. Say which ones are done.",
  },
];
const ON_AT_FIRST = ["web-research", "summarising", "citations"];

/** Those with rules that count. */
const AGENTS = ["Orchestrator", "Planner", "Memory Manager", "Navigator", "Interaction Agent"];

const clean = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const wordsOf = (text) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);

/** Passwords, codes, card numbers and keys have no place in here. */
const SECRET_WORD = /\b(password|passcode|passwort|pin|cvv|cvc|api key|one-time code|verification code)\b(\s*(is|=|:))?\s+["']?(?=\S*[\d!@#$%^&*])\S{3,}/gi;
const LONG_KEY = /\b(?=\S*\d)(?=\S*[a-z])\w{24,}\b/gi;
const LONG_NUMBER = /(\d[ -]?){12,19}/g;

/** The text without what looks like a password, a code, a key or a card number. */
const hideSecrets = (text) =>
  text.replace(SECRET_WORD, (_all, word) => `${word} ***`).replace(LONG_KEY, "***").replace(LONG_NUMBER, "*** ");

function looksSecret(text) {
  return (
    hideSecrets(text) !== text ||
    /\b(password|passcode|passwort|pin|cvv|cvc|api key|secret|token|one-time code|verification code)\b\s*(is|=|:)/i.test(text) ||
    /(\d[ -]?){12,19}/.test(text) ||
    /\b(?=\S*\d)(?=\S*[a-z])\w{24,}\b/i.test(text)
  );
}

function createKnowledge({ file, onChange = () => {} }) {
  let data = { notes: [], skills: [], builtInOn: ON_AT_FIRST, todo: [], timed: [], off: [], rules: {} };
  try {
    data = { ...data, ...JSON.parse(fs.readFileSync(file, "utf8")) };
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.error("Knowledge:", error.message);
      // Keep the broken file, so nothing is lost for good.
      fs.renameSync(file, `${file}.broken`);
    }
  }

  // Whatever was going on when the app closed isn't any more.
  data.todo = data.todo.map((task) => ({ ...task, running: false }));

  function change(edit) {
    data = { ...data, ...edit };
    fs.writeFileSync(`${file}.new`, JSON.stringify(data), { mode: 0o600 });
    fs.renameSync(`${file}.new`, file);
    onChange();
  }

  const skills = () => [
    ...BUILT_IN.map((skill) => ({ ...skill, by: "app", on: data.builtInOn.includes(skill.id) })),
    ...data.skills,
  ];
  const stamp = (by) => ({ id: randomUUID().slice(0, 8), by, time: new Date().toISOString() });

  /** The items that share the most words with the text come first. */
  function closest(items, text, textOf) {
    const wanted = wordsOf(text);
    return items
      .map((item) => ({ item, hits: [...wordsOf(textOf(item))].filter((word) => wanted.has(word)).length }))
      .sort((a, b) => b.hits - a.hits);
  }

  const newestNotes = () => [...data.notes].reverse();
  const noteLine = ({ id, text, by, site }) =>
    `[${id}] ${text} (${by === "you" ? "the person said this" : `noted by an agent${site ? ` on ${site}` : ""}`})`;

  return {
    get: () => ({ ...data, builtInOn: undefined, skills: skills() }),
    rules: () => data.rules,
    off: () => data.off,

    addNote({ text, by, site = "" }) {
      const note = clean(text, LIMITS.noteChars);
      if (!note) throw new Error("There is nothing to remember.");
      if (looksSecret(note)) throw new Error("It looks like a password, code or card number, so it isn't kept.");
      if (data.notes.some((item) => same(item.text, note))) return false;
      let notes = [...data.notes, { ...stamp(by), text: note, site }];
      if (notes.length > LIMITS.notes) {
        // What the person wrote stays the longest.
        const oldest = notes.find((item) => item.by === "agent") ?? notes[0];
        notes = notes.filter((item) => item !== oldest);
      }
      change({ notes });
      return true;
    },
    findNote: (id) => data.notes.find((note) => note.id === id),
    clearNotes: () => change({ notes: [] }),
    removeNote: (id) => change({ notes: data.notes.filter((note) => note.id !== id) }),

    /** Adds a skill, or replaces the one with the same name. */
    saveSkill({ name, when, steps, by }) {
      const skill = {
        name: clean(name, LIMITS.nameChars),
        when: clean(when, LIMITS.noteChars),
        steps: clean(steps, LIMITS.stepsChars),
      };
      if (!skill.name || !skill.steps) throw new Error("A skill needs a name and steps.");
      if (looksSecret(`${skill.when} ${skill.steps}`)) {
        throw new Error("It looks like it has a password, code or card number in it, so it isn't kept.");
      }
      const old = skills().find((item) => same(item.name, skill.name));
      if (old && by === "agent" && old.by !== "agent") throw new Error("There is already a skill with this name.");
      if (old?.by === "app") throw new Error("That name is taken. Pick another one.");
      if (!old && data.skills.length >= LIMITS.skills) throw new Error("There are too many skills. Delete some first.");
      const saved = { ...stamp(by), ...skill, on: old?.on ?? by !== "agent", ...(old && { id: old.id }) };
      change({ skills: [...data.skills.filter((item) => item.id !== old?.id), saved] });
    },
    setSkill(id, on) {
      if (BUILT_IN.some((skill) => skill.id === id)) {
        const others = data.builtInOn.filter((item) => item !== id);
        change({ builtInOn: on ? [...others, id] : others });
      } else {
        change({ skills: data.skills.map((skill) => (skill.id === id ? { ...skill, on } : skill)) });
      }
    },
    removeSkill: (id) => change({ skills: data.skills.filter((skill) => skill.id !== id) }),

    addTodo(text) {
      const goal = clean(text, LIMITS.goalChars);
      if (!goal) throw new Error("The task is empty.");
      if (data.todo.some((item) => same(item.goal, goal))) return false;
      if (data.todo.length >= LIMITS.todo) throw new Error("The list of tasks is full.");
      change({ todo: [...data.todo, { ...stamp("agent"), goal }] });
      return true;
    },
    /** The next one that may start by itself. One that didn't work twice waits for the user. */
    nextTodo: () => data.todo.find(({ running, tries = 0 }) => !running && tries < 2),
    /** Hands out a task. It stays on the list until it is done, so none gets lost. */
    startTodo(id) {
      const item = data.todo.find((task) => task.id === id && !task.running);
      if (item) change({ todo: data.todo.map((task) => (task === item ? { ...task, running: true, tries: (task.tries ?? 0) + 1 } : task)) });
      return item;
    },
    /** `how` is "done", "failed", or "stopped" by the user. */
    endTodo(id, how) {
      change({
        todo: data.todo
          .filter((task) => task.id !== id || how !== "done")
          .map((task) => (task.id === id ? { ...task, running: false, ...(how === "stopped" && { tries: 2 }) } : task)),
      });
    },
    /** Takes a task off the list and returns it. */
    takeTodo(id) {
      const item = data.todo.find((task) => task.id === id);
      if (item) change({ todo: data.todo.filter((task) => task !== item) });
      return item;
    },

    /** Adds a task of the user for a set time. */
    addTimed({ goal: text, time, days }, now = new Date()) {
      const goal = clean(text, LIMITS.goalChars);
      if (!goal) throw new Error("The task is empty.");
      if (!isTime(time) || !DAYS.includes(days)) throw new Error("Pick a time.");
      if (sitesInGoal(goal).length === 0) throw new Error("Name the site in the task, such as nodejs.org.");
      if (data.timed.length >= LIMITS.todo) throw new Error("There are too many of these. Remove one first.");
      // When the time has passed today, it starts tomorrow.
      const last = time <= timeOf(now) ? dayOf(now) : "";
      change({ timed: [...data.timed, { ...stamp("you"), goal, time, days, last }] });
    },
    removeTimed: (id) => change({ timed: data.timed.filter((task) => task.id !== id) }),
    /** Gives the task that should run now, and won't give it again today. */
    takeDue(now = new Date()) {
      const item = findDue(data.timed, now);
      if (item) change({ timed: data.timed.map((task) => (task === item ? { ...task, last: dayOf(now) } : task)) });
      return item;
    },

    hasAgent: (name) => AGENTS.includes(name),
    setAgent(name, on) {
      if (!AGENTS.includes(name)) throw new Error("There is no agent with this name.");
      const others = data.off.filter((item) => item !== name);
      change({ off: on ? others : [...others, name] });
    },
    setRule(key, value) {
      if (!/^[\w ]{1,40}\/[\w ]{1,60}$/.test(key) || !STRICTNESS.includes(value)) throw new Error("Unknown rule");
      change({ rules: { ...data.rules, [key]: value } });
    },
    checkRuleChange: (key, value) => checkRuleChange(data.rules, key, value),

    /** Settings from before this file was there. */
    importOld({ off, rules, skillsOn }) {
      const named = Array.isArray(skillsOn) && BUILT_IN.filter(({ name }) => skillsOn.includes(name));
      change({
        ...(Array.isArray(off) && { off: AGENTS.filter((name) => off.includes(name)) }),
        ...(rules && {
          rules: Object.fromEntries(
            Object.entries(rules).filter(([key, value]) => key.length < 100 && STRICTNESS.includes(value)),
          ),
        }),
        ...(named && { builtInOn: named.map(({ id }) => id) }),
      });
    },

    /** The notes and skills that may help with a task. A company only gets notes that fit it. */
    forTask(goal, maxTokens, { cloud = false } = {}) {
      const matching = closest(skills().filter(({ on }) => on), goal, ({ name, when }) => `${name} ${when}`)
        .filter(({ hits }) => hits > 0)
        .slice(0, 2)
        .map(({ item }) => `Skill "${item.name}": ${item.steps}`);
      const notes = closest(newestNotes(), goal, ({ text, site }) => `${text} ${site}`)
        .filter(({ item, hits }) => (hits > 0 || (item.by === "you" && !cloud)) && !data.off.includes("Memory Manager"))
        .slice(0, 12)
        .map(({ item }) => noteLine(item));
      return fitText([...matching, ...notes].join("\n"), maxTokens).text;
    },

    /** Looks through everything. `past` are the earlier tasks. */
    find(text, past, maxTokens) {
      const all = [
        ...newestNotes().map((note) => `Note ${noteLine(note)}`),
        ...skills().map(({ name, on, when, steps }) => `Skill "${name}" (${on ? "on" : "off"}): ${when}. ${steps}`),
        ...data.todo.map(({ goal }) => `Task waiting: ${goal}`),
        ...past.map(({ goal, end, time }) => `Task done on ${time.slice(0, 10)}: ${goal}. ${end}`),
        ...AGENTS.map((name) => `Agent "${name}" is ${data.off.includes(name) ? "off" : "on"}`),
        ...Object.values(RULES).map((rule) => `Agent rule "${rule.key}" is ${ruleValue(data.rules, rule)}`),
      ];
      const found = closest(all, text, (line) => line).filter(({ hits }) => hits > 0).slice(0, 10);
      return { count: found.length, text: fitText(found.map(({ item }) => item).join("\n"), maxTokens).text };
    },
  };
}

module.exports = { createKnowledge, hideSecrets, looksSecret };
