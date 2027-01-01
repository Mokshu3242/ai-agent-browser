import { Icon } from "../icons";
import { formFields } from "./example";
import type { Stage } from "./ExampleTask";

export function AboutPage(props: {
  stage: Stage;
  onTakeOver: () => void;
  onHandBack: () => void;
}) {
  const working = props.stage === "working";

  return (
    <div className={working ? "view" : "view idle"}>
      <div className="page">
        <div className="page-head">
          <span className="r g12">
            <span className="page-logo" />
            Fernway OS
          </span>
          <span className="page-links">
            <span>Docs</span>
            <span>Releases</span>
            <span>Community</span>
          </span>
        </div>
        <h1>About Fernway</h1>
        <p>
          Fernway is an operating system where agents are ordinary programs. They get their
          own files, their own permissions and a log you can read.
        </p>
        <h2>Licence</h2>
        <div className={working ? "reading on" : "reading"}>
          <p>
            The kernel and the agent runtime are released under Apache 2.0. Example agents
            are MIT.
          </p>
          {working && (
            <span className="tag">
              <Icon name="scan-text" size={15} />
              Reading this now
            </span>
          )}
        </div>
        <h2>Running models</h2>
        <p>
          Models run on your own machine by default. Remote models are off until you add a
          key and pick which agents may use it.
        </p>
        <h2>Asking first</h2>
        <p>An agent has to ask before it sends, buys or deletes anything.</p>
      </div>

      {props.stage !== "stopped" && (
        <div className="page-pill">
          <span className={working ? "dot agent" : "dot"} />
          <span className="f">
            {working ? "The agent is using this tab" : "You're using this tab"}
          </span>
          <button
            className="btn small"
            onClick={working ? props.onTakeOver : props.onHandBack}
          >
            <Icon name={working ? "hand" : "play"} />
            {working ? "Take over" : "Hand back"}
          </button>
        </div>
      )}
    </div>
  );
}

export function FormPage() {
  return (
    <div className="view ask">
      <div className="page">
        <div className="page-head">
          <span className="page-brand">openbench</span>
          <span className="page-links">
            <span>Results</span>
            <span>Method</span>
            <span>Join</span>
          </span>
        </div>
        <h1>Get the hardware results</h1>
        <p>Tell us who you are and we'll open the full tables.</p>
        {formFields.map(([label, value]) => (
          <div key={label} className="page-field">
            <span>{label === "Use" ? "What will you use it for?" : label}</span>
            <div>{value}</div>
          </div>
        ))}
        <div className="r g16 page-send">
          <span className="page-target">
            <span>Send request</span>
          </span>
          <span className="tag ask">
            <Icon name="hand" size={15} />
            Waiting for you
          </span>
        </div>
      </div>
    </div>
  );
}
