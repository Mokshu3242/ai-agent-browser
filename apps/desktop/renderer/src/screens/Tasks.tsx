import { useEffect, useState } from "react";
import type { PastTask, Tab, TimedTask } from "../api";
import { WatchedPages } from "./WatchedPages";
import { useKnowledge } from "../hooks";
import { Icon } from "../icons";
import { Switch } from "../ui";
import { isGoing, type Work } from "../work";

const verbs: Record<string, string> = {
  click: "Clicked",
  type: "Typed in",
  scroll: "Scrolled",
  open: "Opened",
  find: "Looked something up",
  remember: "Added a note",
  forget: "Deleted a note",
  save_skill: "Saved the skill",
  add_task: "Added a task to the list",
  set_agent: "Turned on or off the agent",
  set_rule: "Changed the rule",
  new_tab: "Opened a new tab",
  list_tabs: "Looked at the open tabs",
  switch_tab: "Went to the tab",
  close_tab: "Closed",
  go: "Went back or forward",
  look: "Looked at the screen",
  point: "Pointed at",
  show_screen: "Opened a screen",
  find_models: "Looked for models",
  set_model: "Changed the model",
  add_model: "Added the model",
  search: "Searched for",
  read: "Read a page",
};
/** What it did in the app itself. These end in "Saved" and the like. */
const inApp = ["find", "remember", "forget", "save_skill", "add_task", "set_agent", "set_rule", "new_tab", "list_tabs", "switch_tab", "close_tab", "go", "point", "show_screen", "find_models", "set_model", "add_model"];
const went = (step: PastTask["steps"][number]) => step.result === "Done" || (inApp.includes(step.action) && step.verdict !== "never" && step.approved !== false);

const START_RULE = "Planner/Start those by itself";

const workStates: Record<Work["state"], string> = {
  working: "Working",
  "needs-ok": "Needs your OK",
  done: "Finished",
  stopped: "You stopped it",
  failed: "Didn't finish",
};

/** Something going on in a tab, or done in a tab that was closed. */
function WorkRow({ tab, work }: { tab: Tab; work: Work }) {
  const going = isGoing(work);
  return (
    <div className="row">
      <div className="c f">
        <span className="b read-name">{work.text}</span>
        <span className={work.state === "needs-ok" ? "ask-text" : going ? "agent-text" : "mute"}>
          {workStates[work.state]}, {tab.title || "new page"}
        </span>
        {!going && work.result && <span className="read-text gap8">{work.result}</span>}
      </div>
      <button className="btn small" onClick={() => void window.browserAPI.selectTab(tab.id)}>
        Show
      </button>
      {(going || tab.background) && (
        <button
          className="btn line small"
          onClick={() => void window.browserAPI.removeTab(tab.id)}
          title={going ? "Stop it and close its tab" : "Take it off this list"}
        >
          {going ? "Stop" : "Clear"}
        </button>
      )}
    </div>
  );
}

function PastTaskRow({ task, onRemove }: { task: PastTask; onRemove: () => void }) {
  return (
    <details className="past-task">
      <summary className="row">
        <span className="c f">
          <span className="b read-name">{task.goal}</span>
          <span className="sm mute">
            {new Date(task.time).toLocaleString()}, {task.steps.length}{" "}
            {task.steps.length === 1 ? "step" : "steps"}
          </span>
        </span>
        <span className="mute past-end">{task.end}</span>
        <Icon name="chevron-down" size={17} />
      </summary>
      {task.answer && <p className="read-text">{task.answer}</p>}
      {task.steps.map((step, index) => (
        <div key={index} className="r g12 sm past-step">
          <span className="f">
            {went(step) ? verbs[step.action] : `Tried to ${step.action.replace("_", " ")}`}
            {step.target && ` "${step.target}"`}
            {step.site && !inApp.includes(step.action) && <span className="mute"> on {step.site}</span>}
          </span>
          <span className="mute past-end">
            {step.approved === true && "You said yes. "}
            {step.result === "Done" ? "" : step.result}
          </span>
        </div>
      ))}
      <button className="link gap8" onClick={onRemove}>
        Delete this one
      </button>
    </details>
  );
}

/** Tasks that start at a set time. */
function TimedTasks({ timed }: { timed: TimedTask[] }) {
  const [goal, setGoal] = useState("");
  const [time, setTime] = useState("08:00");
  const [days, setDays] = useState<TimedTask["days"]>("daily");
  const [error, setError] = useState("");

  async function add() {
    const result = await window.browserAPI.addTimed({ goal, time, days });
    setError(result.error ?? "");
    if (!result.error) setGoal("");
  }

  return (
    <>
      <h2 className="section">At a set time</h2>
      <p className="mute">
        These only read, on the sites you name. They can't type, send or sign in. The browser has to be open.
      </p>
      {timed.map((task) => (
        <div key={task.id} className="row">
          <div className="c f">
            <span className="b read-text">{task.goal}</span>
            <span className="mute">
              {task.days === "daily" ? "Every day" : "Monday to Friday"} at {task.time}
            </span>
          </div>
          <button className="btn line small" onClick={() => void window.browserAPI.removeTimed(task.id)}>
            Remove
          </button>
        </div>
      ))}
      <form
        className="timed-form gap8"
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <input
          className="field f"
          value={goal}
          maxLength={500}
          aria-label="Task for a set time"
          placeholder="What is new on nodejs.org?"
          onChange={(event) => setGoal(event.target.value)}
        />
        <input className="field" type="time" required value={time} aria-label="Time" onChange={(event) => setTime(event.target.value)} />
        <select
          className="field"
          value={days}
          aria-label="Days"
          onChange={(event) => setDays(event.target.value as TimedTask["days"])}
        >
          <option value="daily">Every day</option>
          <option value="weekdays">Monday to Friday</option>
        </select>
        <button className="btn" disabled={!goal.trim()}>
          Add
        </button>
      </form>
      {error && (
        <p className="ask-text gap8" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

export function Tasks(props: {
  work: [Tab, Work][];
  onNewTask: () => void;
  onExample: () => void;
}) {
  const going = props.work.filter(([, work]) => isGoing(work)).length;
  const knowledge = useKnowledge();
  const todo = knowledge?.todo ?? [];
  const [past, setPast] = useState<PastTask[]>([]);
  const [sure, setSure] = useState(false);

  useEffect(() => {
    let current = true;
    void window.browserAPI.listTasks().then((tasks) => {
      if (current) setPast(tasks);
    });
    return () => {
      current = false;
    };
    // A task that just ended is in the log now.
  }, [going]);

  return (
    <div className="cont">
      <div className="r sb">
        <h1>Tasks</h1>
        <button className="btn agent" onClick={props.onNewTask}>
          <Icon name="plus" size={17} />
          New task
        </button>
      </div>

      {props.work.length > 0 && (
        <>
          <h2 className="section">Now</h2>
          {props.work.map(([tab, work]) => (
            <WorkRow key={tab.id} tab={tab} work={work} />
          ))}
        </>
      )}

      <div className="r sb section">
        <h2>Up next</h2>
        <span className="r g12">
          <span className="mute">Start these by themselves</span>
          <Switch
            label="Start these by themselves"
            on={knowledge?.rules[START_RULE] === "allow"}
            onChange={(on) => void window.browserAPI.setRule(START_RULE, on ? "allow" : "ask")}
          />
        </span>
      </div>
      {todo.length === 0 && (
        <div className="row mute">Nothing waiting. Agents put tasks here when there is more to do.</div>
      )}
      {todo.map(({ id, goal, running, tries = 0 }) => (
        <div key={id} className="row">
          <span className="c f">
            <span className="b read-text">{goal}</span>
            {(running || tries > 0) && <span className="mute">{running ? "Working on it" : "It didn't finish. You can start it again."}</span>}
          </span>
          <button className="btn small" disabled={running} onClick={() => void window.browserAPI.startTodo(id)}>
            Start
          </button>
          <button className="btn line small" onClick={() => void window.browserAPI.removeTodo(id)}>
            Remove
          </button>
        </div>
      ))}

      <TimedTasks timed={knowledge?.timed ?? []} />
      <WatchedPages />

      <div className="hero">
        <div className="r g8 b agent-text">
          <Icon name="play" />
          Example
        </div>
        <span className="hero-title">Compare open-source AI operating systems</span>
        <span className="mute">
          Walk through a made-up task to see how you watch, approve and stop an agent.
        </span>
        <div className="r">
          <button className="btn agent" onClick={props.onExample}>
            See the example
          </button>
        </div>
      </div>

      <div className="r sb section">
        <h2>Earlier</h2>
        {past.length > 0 && (
          <button
            className="link"
            onBlur={() => setSure(false)}
            onClick={() => {
              if (sure) void window.browserAPI.clearTasks().then(() => setPast([]));
              setSure(!sure);
            }}
          >
            {sure ? "Yes, delete all of them" : "Clear the list"}
          </button>
        )}
      </div>
      {past.length === 0 ? (
        <div className="row mute">
          Nothing here yet. Finished and stopped tasks are listed here, with every step.
        </div>
      ) : (
        <>
          <p className="mute">Kept on this laptop for 30 days. The answers are saved too, but not what the agent typed.</p>
          {past.map((task) => (
            <PastTaskRow
              key={task.id}
              task={task}
              onRemove={() => {
                void window.browserAPI.removeTask?.(task.id).then(() => setPast((all) => all.filter(({ id }) => id !== task.id)));
              }}
            />
          ))}
        </>
      )}
    </div>
  );
}
