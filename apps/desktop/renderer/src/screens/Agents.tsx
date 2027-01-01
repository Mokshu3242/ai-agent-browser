import { useState } from "react";
import type { Job, Rule } from "../api";
import { useKnowledge, useOllama, useProviders } from "../hooks";
import { Icon, type IconName } from "../icons";
import { cloudChoice, jobName, providerFor, useModelChoices, usePrivacy } from "../jobs";
import { RulePicker, Switch } from "../ui";

type Agent = {
  name: string;
  icon: IconName;
  summary: string;
  detail: string;
  job: Job;
  rules: [string, Rule][];
};

const groups: { name: string; note: string; acts?: boolean; agents: Agent[] }[] = [
  {
    name: "Plan",
    note: "Split the work up. Never touch a page.",
    agents: [
      {
        name: "Orchestrator",
        job: "control",
        icon: "network",
        summary: "Hands out the work",
        detail: "Gives each step to the right agent and keeps the task moving. It can also pick another model for a job.",
        rules: [["Change models", "allow"]],
      },
      {
        name: "Planner",
        job: "control",
        icon: "list-checks",
        summary: "Turns a goal into steps",
        detail: "Breaks your goal into small steps you can check, and lines up tasks for later.",
        rules: [
          ["Add tasks to your list", "allow"],
          ["Start those by itself", "ask"],
        ],
      },
      {
        name: "Memory Manager",
        job: "quick",
        icon: "bookmark",
        summary: "Keeps notes for the task",
        detail: "Keeps notes and skills that help with later tasks.",
        rules: [["Remember between tasks", "allow"]],
      },
    ],
  },
  {
    name: "Read",
    note: "Open and read pages. Can't change them.",
    agents: [
      {
        name: "Navigator",
        job: "quick",
        icon: "compass",
        summary: "Opens pages and links",
        detail: "Opens addresses and follows links on sites you've allowed.",
        rules: [
          ["Open public sites", "allow"],
          ["Open sites on this laptop", "ask"],
          ["Use your other tabs", "ask"],
        ],
      },
    ],
  },
  {
    name: "Act",
    note: "Change something. They ask you first.",
    acts: true,
    agents: [
      {
        name: "Interaction Agent",
        job: "read",
        icon: "mouse-pointer-click",
        summary: "Fills and sends forms",
        detail: "Clicks, types and sends forms. It never fills in passwords or card details, and only adds a file to a job form after your yes.",
        rules: [
          ["Click links", "allow"],
          ["Fill in fields", "allow"],
          ["Send forms", "ask"],
          ["Change accounts", "ask"],
          ["Pay for things", "never"],
        ],
      },
    ],
  },
];

const allAgents = groups.flatMap((group) => group.agents);

export function Agents(props: { onSettings: () => void }) {
  const [ollama] = useOllama();
  const [selectedName, setSelectedName] = useState("Interaction Agent");
  const knowledge = useKnowledge();
  const off = knowledge?.off ?? [];
  const rules = knowledge?.rules ?? {};
  const [choices] = useModelChoices();
  const [privacy] = usePrivacy();
  const [providers] = useProviders();

  const agent = allAgents.find((item) => item.name === selectedName)!;
  const cloud = cloudChoice(choices[agent.job]);
  const provider = providerFor(agent.job, choices, privacy, providers);
  const localModel = (!cloud && choices[agent.job]) || ollama?.picks[agent.job];
  const model = provider ? `${cloud!.model} at ${provider.name}` : localModel;

  return (
    <div className="split flush">
      <div className="cont list">
        <h1>Agents</h1>
        <p className="lead">Five parts of the agent, sorted by how much they can do. Every rule here counts, starting with the next task.</p>

        <div className="groups">
          {groups.map((group) => (
            <section key={group.name} className="group">
              <div className="group-name">
                <h2 className={group.acts ? "ask-text" : ""}>{group.name}</h2>
                <span className="sm mute">{group.note}</span>
              </div>
              <div className="group-agents">
                {group.agents.map((item) => (
                  <button
                    key={item.name}
                    className={item.name === selectedName ? "agent-card on" : "agent-card"}
                    aria-pressed={item.name === selectedName}
                    onClick={() => setSelectedName(item.name)}
                  >
                    <Icon name={item.icon} size={20} />
                    <span className="c f">
                      <span className="b">{item.name}</span>
                      <span className="sm mute">
                        {off.includes(item.name) ? "Turned off" : item.summary}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>

        <h2 className="section">What no rule can change</h2>
        <ul className="always mute">
          <li>It never types passwords, codes or card details. The only file it adds is your résumé, to a job form, after your yes.</li>
          <li>It stays out of login pages and AI chats like Claude and ChatGPT.</li>
          <li>Sending, paying and account changes always need your yes.</li>
          <li>Before it finishes a longer task, it checks its answer against what you asked.</li>
        </ul>
      </div>

      <aside className="side">
        <div className="pad c f scroll">
          <div className="r g12">
            <Icon name={agent.icon} size={24} />
            <h2 className="f">{agent.name}</h2>
            <Switch
              label={`Use the ${agent.name}`}
              on={!off.includes(agent.name)}
              onChange={(on) => void window.browserAPI.setAgent(agent.name, on)}
            />
          </div>
          <p className="mute gap8">{agent.detail}</p>

          <h3 className="side-title">What it may do</h3>
          {agent.rules.length === 0 && (
            <p className="mute">It never touches a page, so there is nothing to allow.</p>
          )}
          {agent.rules.map(([label, initial]) => {
            const key = `${agent.name}/${label}`;
            // Sending, paying and account changes always need a person.
            const strict = agent.name === "Interaction Agent" && initial !== "allow";
            return (
              <div key={label} className="rule">
                <span>{label}</span>
                <RulePicker
                  label={label}
                  value={strict && rules[key] === "allow" ? initial : (rules[key] ?? initial)}
                  noAllow={strict}
                  onChange={(rule) => void window.browserAPI.setRule(key, rule)}
                />
              </div>
            );
          })}

          <h3 className="side-title">Model</h3>
          <div className="r sb g12">
            <span>
              {jobName(agent.job)}
              <span className="mute"> uses {model ?? "no model yet"}</span>
            </span>
            <button className="link" onClick={props.onSettings}>
              Change
            </button>
          </div>

          <div className="f" />
          <p className="sm mute side-note">
            Agents can make a rule stricter by themselves. They have to ask you before they loosen one.
          </p>
        </div>
      </aside>
    </div>
  );
}
