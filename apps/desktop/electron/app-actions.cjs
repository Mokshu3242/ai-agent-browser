// What an agent can do in the app itself: notes, skills, tasks, agents, tabs and models.

const { fence } = require("./assistant.cjs");

const TAB_ACTIONS = ["new_tab", "list_tabs", "switch_tab", "close_tab", "go"];
const SCREENS = ["tasks", "agents", "skills", "memory", "library", "jobs", "settings"];
const MODEL_ACTIONS = ["find_models", "set_model", "add_model"];

/**
 * @param {object} input
 * @param {ReturnType<import("./knowledge.cjs").createKnowledge>} input.knowledge
 * @param {ReturnType<import("./policy.cjs").createPolicy>} input.policy
 * @param {() => Promise<object[]>} input.listTasks
 * @param {(screen: string) => void} [input.openScreen]
 * @param {(command: string) => string} [input.useBrowser] Bookmarks, zooms, mutes or watches the page the agent is on.
 * @param {boolean} [input.onlyRead] It may look things up, but change nothing.
 * @param {ReturnType<import("./agent-tabs.cjs").createAgentTabs>} [input.tabs]
 * @param {ReturnType<import("./agent-models.cjs").createAgentModels>} [input.models]
 */
function createAppActions({ knowledge, policy, listTasks, tabs, models, openScreen, useBrowser, onlyRead = false }) {
  const never = (why) => ({ verdict: "never", why });
  let isCloud = false;
  const partFor = ({ action }) =>
    TAB_ACTIONS.includes(action) ? tabs : MODEL_ACTIONS.includes(action) ? models : null;

  /**
   * Whether a step is allowed, and the question for the user if it isn't yet.
   * `cloud` says that the model isn't on this laptop.
   */
  async function check(step, { cloud = false } = {}) {
    isCloud = cloud;
    const isReading = step.action === "find" || TAB_ACTIONS.includes(step.action);
    if (onlyRead && !isReading) return never("This task only reads.");
    const part = partFor(step);
    if (part) return part.check(step, { cloud });
    switch (step.action) {
      case "find":
      case "show_screen":
        return { verdict: "allow" };
      case "browser":
        return useBrowser ? { verdict: "allow" } : never("It can't do that here.");
      case "remember":
        return { ...policy.remember(), title: "Remember this?", fields: [{ label: "Note", value: step.text }] };
      case "save_skill":
        return {
          ...policy.remember(),
          title: `Save the skill "${step.name}"?`,
          fields: [
            { label: "When", value: step.when },
            { label: "Steps", value: step.steps },
          ],
        };
      case "forget": {
        const note = knowledge.findNote(step.id);
        if (!note) return never("There is no note with this id.");
        const allowed = policy.remember();
        const yours = note.by === "you" && allowed.verdict === "allow";
        return {
          ...(yours ? { verdict: "ask", why: "You wrote this note yourself." } : allowed),
          title: "Delete this note?",
          fields: [{ label: "Note", value: note.text }],
        };
      }
      case "add_task":
        return { ...policy.addTask(), title: "Add this task to your list?", fields: [{ label: "Task", value: step.text }] };
      case "set_agent":
        if (!knowledge.hasAgent(step.name)) return never("There is no agent with this name. Use find.");
        return {
          ...(step.on
            ? { verdict: "ask", why: "This gives the agents more freedom, in this task and later ones." }
            : { verdict: "allow", why: "" }),
          title: `Turn on the ${step.name}?`,
          fields: [],
        };
      case "set_rule":
        return {
          ...knowledge.checkRuleChange(step.name, step.value),
          title: `Change "${step.name.split("/").at(-1)}" to ${step.value === "allow" ? "Allow" : "Ask me"}?`,
          fields: [],
        };
    }
    return never("That isn't one of the actions.");
  }

  async function perform(step, site, maxTokens) {
    const part = partFor(step);
    if (part) return part.perform(step, maxTokens);
    switch (step.action) {
      case "find": {
        // What the user did before is no business of a company.
        const { count, text } = knowledge.find(step.text, isCloud ? [] : await listTasks(), maxTokens);
        if (count === 0) return "Found nothing";
        return { forModel: `Found:\n${fence("found", text)}`, shown: `Found ${count}` };
      }
      case "show_screen":
        openScreen(step.screen);
        return "Done. The person sees it now";
      case "browser":
        return useBrowser(step.command);
      case "remember":
        return knowledge.addNote({ text: step.text, by: "agent", site }) ? "Saved" : "It already knew that";
      case "save_skill":
        knowledge.saveSkill({ ...step, by: "agent" });
        return "Saved. It is off until the person turns it on";
      case "forget":
        knowledge.removeNote(step.id);
        return "Deleted";
      case "add_task":
        return knowledge.addTodo(step.text) ? "Added" : "It was already on the list";
      case "set_agent":
        knowledge.setAgent(step.name, step.on);
        return "Changed. It counts from the next task";
      case "set_rule":
        knowledge.setRule(step.name, step.value);
        return "Changed. It counts from the next task";
    }
  }

  return {
    check,
    perform,
    tabName: (id) => tabs?.nameOf(id) ?? "a tab",
    describeTabs: () => tabs?.describe() ?? "",
    known: (goal, maxTokens, options) => knowledge.forTask(goal, maxTokens, options),

    /** Keeps what a finished task taught, if the user lets it do that without asking. */
    keep({ notes, skill, site = "" }) {
      if (policy.remember().verdict !== "allow") return;
      const tries = notes.map((text) => () => knowledge.addNote({ text, by: "agent", site }));
      if (skill) tries.push(() => knowledge.saveSkill({ ...skill, by: "agent" }));
      for (const attempt of tries) {
        try {
          attempt();
        } catch (error) {
          console.error("Not kept:", error.message);
        }
      }
    },
  };
}

module.exports = { createAppActions, SCREENS, TAB_ACTIONS, MODEL_ACTIONS };
