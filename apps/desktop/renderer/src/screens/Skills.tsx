import { useState } from "react";
import type { Skill } from "../api";
import { useKnowledge } from "../hooks";
import { Icon, type IconName } from "../icons";
import { Switch } from "../ui";

const icons: Record<string, IconName> = {
  "web-research": "search",
  summarising: "file-text",
  citations: "quote",
  "data-extraction": "table",
  "document-questions": "book-open",
  "repeat-a-workflow": "workflow",
};

function NewSkill(props: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [when, setWhen] = useState("");
  const [steps, setSteps] = useState("");
  const [error, setError] = useState("");

  async function save() {
    const result = await window.browserAPI.saveSkill({ name, when, steps });
    if ("error" in result) setError(result.error);
    else props.onClose();
  }

  return (
    <form
      className="box c g12 gap16"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <input
        className="field raised"
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="Name"
        aria-label="Name"
        maxLength={60}
      />
      <input
        className="field raised"
        value={when}
        onChange={(event) => setWhen(event.target.value)}
        placeholder="When should an agent use it?"
        aria-label="When to use it"
        maxLength={300}
      />
      <textarea
        className="field raised"
        value={steps}
        onChange={(event) => setSteps(event.target.value)}
        placeholder="The steps, in your own words"
        aria-label="Steps"
        rows={4}
        maxLength={1500}
      />
      {error && (
        <p className="ask-text" role="alert">
          {error}
        </p>
      )}
      <div className="r g12">
        <button className="btn agent" disabled={!name.trim() || !steps.trim()}>
          Save skill
        </button>
        <button type="button" className="btn line" onClick={props.onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function SkillRow({ skill }: { skill: Skill }) {
  return (
    <details className="row skill">
      <summary className="r g16">
        <Icon name={icons[skill.id] ?? "puzzle"} size={24} />
        <span className="c f g4">
          <span className="r g8">
            <span className="b item">{skill.name}</span>
            {skill.by === "agent" && <span className="chip agent">Added by an agent</span>}
          </span>
          <span className="mute">{skill.when}</span>
        </span>
        <Icon name="chevron-down" size={17} />
        <Switch
          label={skill.name}
          on={skill.on}
          onChange={(on) => void window.browserAPI.setSkill(skill.id, on)}
        />
      </summary>
      <p className="skill-steps read-text">{skill.steps}</p>
      {skill.by !== "app" && (
        <button
          className="btn line small skill-steps"
          onClick={() => void window.browserAPI.removeSkill(skill.id)}
        >
          Delete skill
        </button>
      )}
    </details>
  );
}

export function Skills() {
  const knowledge = useKnowledge();
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);

  const words = search.trim().toLowerCase();
  const found = (knowledge?.skills ?? []).filter((skill) =>
    `${skill.name} ${skill.when} ${skill.steps}`.toLowerCase().includes(words),
  );
  const sections = [
    { title: "On", items: found.filter((skill) => skill.on) },
    { title: "Off", items: found.filter((skill) => !skill.on) },
  ];

  return (
    <div className="cont">
      <div className="r sb g16">
        <h1>Skills</h1>
        <div className="r g12">
          <label className="search">
            <Icon name="search" size={17} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search skills"
            />
          </label>
          <button className="btn agent" onClick={() => setAdding(true)}>
            <Icon name="plus" size={17} />
            New skill
          </button>
        </div>
      </div>
      <p className="lead">
        Ways of working that agents follow when a task fits. Agents add new ones after a task that
        went well. A skill never lets them do more than your rules do.
      </p>

      {adding && <NewSkill onClose={() => setAdding(false)} />}
      {knowledge && found.length === 0 && (
        <p className="section mute">No skill matches "{search}".</p>
      )}

      {sections.map(
        ({ title, items }) =>
          items.length > 0 && (
            <section key={title}>
              <h2 className="section">{title}</h2>
              {items.map((skill) => (
                <SkillRow key={skill.id} skill={skill} />
              ))}
            </section>
          ),
      )}
    </div>
  );
}
