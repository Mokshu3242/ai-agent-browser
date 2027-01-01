import { useEffect, useState } from "react";
import type { PastTask } from "../api";
import { useOllama, useStored } from "../hooks";
import { Icon, type IconName } from "../icons";
import { askRules, places } from "../task/useTask";
import { Talk } from "../task/Talk";

function Choice(props: {
  icon: IconName;
  label: string;
  note: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="box choice">
      <span className="r g8 mute">
        <Icon name={props.icon} size={17} />
        {props.label}
      </span>
      <span className="select">
        <select value={props.value} onChange={(event) => props.onChange(event.target.value)}>
          {props.options.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
        <Icon name="chevron-down" size={17} />
      </span>
      <span className="sm mute">{props.note}</span>
    </label>
  );
}


export function NewTask(props: {
  onStart: (goal: string, byVoice: boolean) => void;
  onExample: () => void;
  onSettings: () => void;
  onTalk: () => void;
}) {
  const [ollama] = useOllama();
  const [goal, setGoal] = useState("");
  const [past, setPast] = useState<PastTask[]>([]);
  const [place, setPlace] = useStored("task.place", places[0]);
  const [askRule, setAskRule] = useStored("task.askRule", askRules[0]);

  useEffect(() => {
    let current = true;
    void window.browserAPI.listTasks().then((tasks) => {
      if (current) setPast(tasks.slice(0, 3));
    });
    return () => {
      current = false;
    };
  }, []);

  function start() {
    if (!goal.trim()) return;
    props.onStart(goal.trim(), false);
    setGoal("");
  }

  return (
    <div className="cont new-task">
      <div className="new-task-body">
        <h1>What should the agent do?</h1>

        <div className="goal">
          <textarea
            data-tell
            value={goal}
            onChange={(event) => setGoal(event.target.value)}
            maxLength={2000}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              start();
            }}
            aria-label="What should the agent do?"
            placeholder="For example: compare three open-source databases and tell me which one is easiest to set up."
          />
          <div className="r sb g16">
            <span className="sm mute">
              Name a site to start on, or open a page first and use the Do tab.
            </span>
            <span className="f" />
            <button className="btn line" onClick={props.onTalk}>
              Chat with me
            </button>
            <Talk onText={(text) => props.onStart(text, true)} />
            <button
              className="btn agent"
              disabled={!goal.trim()}
              onClick={start}
            >
              Start task
              <Icon name="arrow-right" size={17} />
            </button>
          </div>
        </div>

        {ollama?.starting && (
          <div className="box gap16" role="status">
            <p className="b">Starting Ollama...</p>
            <p className="mute gap8">It runs the models on your laptop. This takes a few seconds.</p>
          </div>
        )}
        {ollama && !ollama.starting && (!ollama.running || ollama.models.length === 0) && (
          <div className="box gap16" role="note">
            <p className="b">{ollama.running ? "There is no model on this laptop yet" : "Ollama isn't running"}</p>
            <p className="mute gap8">
              {ollama.running
                ? "Open a terminal and run: ollama pull qwen2.5:7b. It is about 5 GB."
                : "Ollama runs the models on your laptop. Start it from the Start menu, or install it from ollama.com. You can also add a cloud key in Settings."}
            </p>
          </div>
        )}

        <div className="choices">
          <Choice
            icon="globe"
            label="Where it can go"
            value={place}
            options={places}
            onChange={setPlace}
            note={
              place === places[0]
                ? "It asks before it opens an address it made up."
                : "It stays on the sites in your task."
            }
          />
          <Choice
            icon="hand"
            label="When it asks you"
            value={askRule}
            options={askRules}
            onChange={setAskRule}
            note="It never pays or types passwords."
          />
          <button className="box choice" onClick={props.onSettings}>
            <span className="r g8 mute">
              <Icon name="cpu" size={17} />
              Which models
            </span>
            <span className="r sb choice-value">
              One for each job
              <Icon name="arrow-right" size={17} />
            </span>
            <span className="sm mute">
              {ollama && !ollama.running
                ? ollama.starting ? "Starting Ollama..." : "Ollama isn't running right now."
                : "The control model hands out the work."}
            </span>
          </button>
        </div>

        <div className="r sb resume">
          <h3>Pick up where you left off</h3>
          <button className="link" onClick={props.onExample}>
            See an example task
          </button>
        </div>
        {past.length === 0 && <div className="row mute">You haven't run any tasks yet.</div>}
        {past.map((task) => (
          <div key={task.id} className="row">
            <span className="c f">
              <span className="b read-name">{task.goal}</span>
              <span className="mute read-name">{task.end}</span>
            </span>
            {/* Only fills in the box, so nothing starts by accident. */}
            <button className="btn small" onClick={() => setGoal(task.goal)}>
              Use again
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
