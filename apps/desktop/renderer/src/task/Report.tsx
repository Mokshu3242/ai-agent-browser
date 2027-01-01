import { Icon, type IconName } from "../icons";

const projects = ["Fernway OS", "Latch", "Openbench OS"];

// One value per project. Null means the page didn't say.
const facts: [string, (string | null)[]][] = [
  ["Licence", ["Apache 2.0", "GPL 3.0", "MIT"]],
  ["Runs models locally", ["Yes, by default", "Yes, by default", "Needs setup"]],
  ["Asks before acting", ["Always", "Only for payments", null]],
  ["Latest release", ["November 2026", "August 2026", "October 2026"]],
];

const sources = [
  [
    "Fernway OS, About",
    "fernway.example",
    "An agent has to ask before it sends, buys or deletes anything.",
  ],
  ["Latch, Permissions", "latch.example", "Payments always need a person."],
  ["Openbench OS, Readme", "openbench.example", "Point it at a model server first."],
];

export function Report(props: { formSent: boolean; onRunAgain: () => void }) {
  const actions: [IconName, string, string][] = [
    ["list-checks", "Planned four checks", "10:24"],
    ["globe", "Read 3 sites", "10:25"],
    ["hand", `Asked to send a form. You said ${props.formSent ? "yes" : "no"}.`, "10:28"],
    ["shield-check", "Checked 12 facts, 1 not found", "10:29"],
    ["file-text", "Wrote this report", "10:30"],
  ];

  return (
    <div className="split">
      <div className="report">
        <div className="r g8">
          <span className="chip ok">
            <Icon name="check" size={15} />
            Report ready
          </span>
          <span className="mute">Took 6 minutes</span>
        </div>
        <h1>Fernway fits best if you want an agent that always asks first</h1>
        <p className="mute">
          All three are open source. Fernway and Latch run models on your machine from the
          start. Openbench doesn't say how it handles approvals.{" "}
          {props.formSent
            ? "You sent the Openbench form, so its hardware tables are saved with this report."
            : "Its hardware results are left out because you didn't send the form."}
        </p>

        <table>
          <thead>
            <tr>
              <td />
              {projects.map((project) => (
                <th key={project} scope="col">
                  {project}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {facts.map(([label, values]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                {values.map((value, index) => (
                  <td key={projects[index]}>
                    {value ? (
                      <>
                        {value} <span className="cite">{index + 1}</span>
                      </>
                    ) : (
                      <span className="b ask-text">Not found</span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>

        <div className="r">
          <button className="btn line" onClick={props.onRunAgain}>
            <Icon name="rotate-cw" size={15} />
            Run again
          </button>
        </div>
      </div>

      <aside className="side">
        <div className="pad c f scroll">
          <h2>Where this came from</h2>
          <span className="mute">11 of 12 facts checked against the page</span>
          <div className="c g12 gap16">
            {sources.map(([title, site, quote], index) => (
              <div key={site} className="source">
                <span className="r g8">
                  <span className="cite">{index + 1}</span>
                  <span className="b">{title}</span>
                </span>
                <span className="sm mute">{site}</span>
                <span className="sm">"{quote}"</span>
              </div>
            ))}
          </div>

          <h3 className="side-title">What the agent did</h3>
          <div className="c g12">
            {actions.map(([icon, text, when]) => (
              <div key={text} className="r g12">
                <Icon name={icon} size={17} />
                <span className="f">{text}</span>
                <span className="mute sm">{when}</span>
              </div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}
