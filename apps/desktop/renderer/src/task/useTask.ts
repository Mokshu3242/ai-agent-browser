import { useEffect, useRef, useState } from "react";
import type { ActionCard, Privacy, TeamBoard, UsedModel } from "../api";
import { readStored } from "../hooks";
import type { Choices } from "../jobs";
import { say } from "../voice";

export const places = ["Public sites", "Only sites I name"];
export const askRules = ["Before it sends anything", "Before every click"];

export type TaskStep = {
  title: string;
  why: string;
  site: string;
  state: "working" | "done" | "failed" | "said";
  result: string;
};

export type Task = {
  /** It has an answer, but not to everything. */
  isPartial?: boolean;
  goal: string;
  state: "working" | "done" | "stopped" | "failed";
  model: UsedModel | null;
  steps: TaskStep[];
  /** Providers waiting for a yes or no. */
  approval: { id: string; name: string }[] | null;
  card: ActionCard | null;
  /** The user works in the page until they give it back. */
  taken: boolean;
  /** Why nothing happens right now. */
  pause: string;
  /** What it is busy with while no step is going on. */
  thinking: string;
  plan: { thought: string; parts: string[]; now: number } | null;
  /** There when a few agents do it together. */
  team: TeamBoard | null;
  /** What it wants to know from the user. */
  question: string;
  /** Answers to press. Other words are fine too. */
  choices: string[];
  /** What the user may want next. */
  ideas: string[];
  answer: string;
  error: string;
};

export type TaskActions = {
  /** `byVoice` also reads the answer out loud. */
  start: (goal: string, options?: { byVoice?: boolean; context?: string }) => Promise<void>;
  stop: () => void;
  /** Changes the course of a task that is going on. */
  say: (text: string) => void;
  decide: (allowed: boolean) => void;
  /** Works in the page yourself, or gives it back. */
  takeOver: (on: boolean) => void;
  clear: () => void;
};

/** Runs one agent task in a tab. It goes on until it is done, stopped, or the tab is gone. */
export function useTask(input: {
  tabId: number;
  choices: Choices;
  privacy: Privacy;
  onApprove: (ids: string[]) => void;
  /** Called when the task needs a yes or no. Must stay the same function. */
  onAsk: () => void;
}) {
  const { onAsk } = input;
  const [task, setTask] = useState<Task | null>(null);
  const runId = useRef("");
  const lastId = useRef("");

  useEffect(() => {
    const change = (edit: (task: Task) => Partial<Task>) =>
      setTask((current) => current && { ...current, ...edit(current) });

    const unsubscribe = window.browserAPI.onTask((event) => {
      // These come after the answer, unless another task has started by then.
      if (event.type === "ideas" && event.runId === lastId.current) {
        const { ideas } = event;
        change(({ state }) => (state === "done" ? { ideas } : {}));
      }
      if (event.runId !== runId.current) return;
      if (event.type === "approval" || event.type === "action-approval") onAsk();
      if (event.type === "approval") change(() => ({ approval: event.providers }));
      if (event.type === "action-approval") change(() => ({ card: event.card }));
      if (event.type === "waiting") {
        const { provider, seconds } = event;
        change(() => ({ pause: `You reached your ${provider} limit. It carries on in ${seconds} seconds.` }));
      }
      if (event.type === "paused") {
        change(() => ({ pause: "You're using the page. It goes on when you stop for a moment." }));
      }
      if (event.type === "taken") change(() => ({ taken: true, pause: "The page is yours. Press Go on when the agent may continue." }));
      if (event.type === "thinking") {
        const { about = "" } = event;
        change(({ taken }) => (taken ? {} : { pause: "", thinking: about }));
      }
      if (event.type === "plan") {
        const { thought, parts, now } = event;
        change(() => ({ plan: { thought, parts, now } }));
      }
      if (event.type === "team") {
        const { board } = event;
        change(() => ({ team: board }));
      }
      if (event.type === "question") {
        const { text, choices = [] } = event;
        if (text) onAsk();
        change(() => ({ question: text, choices }));
      }
      if (event.type === "said") {
        const { text } = event;
        change(({ steps }) => ({
          steps: [...steps, { title: text, why: "", site: "You said this", state: "said", result: "" }],
        }));
      }
      if (event.type === "model") {
        change(() => ({ model: { model: event.model, provider: event.provider } }));
      }
      if (event.type === "step") {
        const { title, why, site } = event;
        change(({ steps }) => ({
          pause: "",
          steps: [...steps, { title, why, site, state: "working", result: "" }],
        }));
      }
      if (event.type === "result") {
        const { ok, result } = event;
        change(({ steps }) => ({
          card: null,
          steps: steps.map((step, index) =>
            index === steps.findLastIndex(({ state }) => state === "working") ? { ...step, state: ok ? "done" : "failed", result } : step,
          ),
        }));
      }
    });

    return unsubscribe;
  }, [onAsk]);

  useEffect(
    () => () => {
      if (runId.current) void window.browserAPI.stopAnswer(runId.current);
    },
    [],
  );

  async function start(goal: string, { byVoice = false, context = "" } = {}) {
    const id = crypto.randomUUID();
    runId.current = id;
    lastId.current = id;
    setTask({
      goal,
      state: "working",
      model: null,
      steps: [],
      approval: null,
      card: null,
      taken: false,
      pause: "",
      thinking: "",
      plan: null,
      team: null,
      question: "",
      choices: [],
      ideas: [],
      answer: "",
      error: "",
    });

    const result = await window.browserAPI.startTask({
      tabId: input.tabId,
      runId: id,
      goal,
      context,
      choices: input.choices,
      privacy: input.privacy,
      settings: {
        onlyNamedSites: readStored("task.place", places[0]) === places[1],
        askEveryTime: readStored("task.askRule", askRules[0]) === askRules[1],
        team: readStored("task.team", true),
      },
    });
    if (runId.current !== id) return;

    runId.current = "";
    if (byVoice && "answer" in result) say(result.spoken || result.answer);
    setTask((current) => {
      if (!current) return current;
      const ended = { ...current, approval: null, card: null, question: "" };
      if ("answer" in result) return { ...ended, state: "done", isPartial: result.isPartial === true, answer: result.answer };
      if ("stopped" in result) return { ...ended, state: "stopped" };
      return { ...ended, state: "failed", error: result.error };
    });
  }

  function decide(allowed: boolean) {
    if (allowed && task?.approval) input.onApprove(task.approval.map(({ id }) => id));
    setTask((current) => current && { ...current, approval: null, card: null });
    void window.browserAPI.decide(runId.current, allowed);
  }

  const actions: TaskActions = {
    start,
    decide,
    stop: () => void window.browserAPI.stopAnswer(runId.current),
    say: (text) => void window.browserAPI.sayToAgent(runId.current, text),
    takeOver: (on) =>
      void window.browserAPI.takeOver(runId.current, on).then(({ error }) => {
        setTask((current) => current && { ...current, taken: on || error !== undefined, pause: error ?? (on ? current.pause : "") });
      }),
    clear: () => setTask(null),
  };
  return [task, actions] as const;
}
