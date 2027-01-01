import type { ReactNode } from "react";
import { Icon, type IconName } from "../icons";
import { formFields, taskName } from "./example";
import type { Stage } from "./ExampleTask";

function Step(props: {
  title: string;
  state: "done" | "active" | "waiting";
  last?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="step">
      <div className="step-line">
        <span className={`ring ${props.state}`}>
          {props.state === "done" && <Icon name="check" size={13} />}
          {props.state === "active" && <span className="dot agent" />}
        </span>
        {!props.last && <span className="stem" />}
      </div>
      <div className="c f g4 step-body">
        <span className={props.state === "waiting" ? "mute" : "b"}>{props.title}</span>
        {props.children}
      </div>
    </div>
  );
}

function Site(props: { icon: IconName; text: string; when: string }) {
  return (
    <div className="r g8 sm mute">
      <Icon name={props.icon} size={15} />
      <span className="f">{props.text}</span>
      <span>{props.when}</span>
    </div>
  );
}

export function TaskPanel(props: {
  stage: Stage;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
}) {
  const { stage } = props;
  const working = stage === "working";

  return (
    <aside className="side">
      <div className="pad c f scroll">
        <div className={working ? "r g8 agent-text" : "r g8"}>
          {working ? (
            <span className="dot agent" />
          ) : (
            <Icon name={stage === "paused" ? "pause" : "octagon-x"} />
          )}
          <span className="b">
            {working ? "Working" : stage === "paused" ? "Paused" : "Stopped"}
          </span>
          <span className="mute">step 2 of 4</span>
        </div>
        <h2 className="gap8">{taskName}</h2>

        {stage === "stopped" ? (
          <>
            <div className="c g4 gap16">
              <span className="b">Nothing else will run</span>
              <span className="mute">
                The 4 facts it already saved are still here. It didn't send or download
                anything.
              </span>
            </div>
            <button className="btn agent gap16" onClick={props.onResume}>
              Pick up from step 2
            </button>
          </>
        ) : (
          <div className="r g8 gap16">
            {working ? (
              <button className="btn f" onClick={props.onPause}>
                <Icon name="pause" />
                Pause
              </button>
            ) : (
              <button className="btn agent f" onClick={props.onResume}>
                <Icon name="play" />
                Resume
              </button>
            )}
            <button className="btn line f" onClick={props.onStop}>
              <Icon name="octagon-x" />
              Stop task
            </button>
          </div>
        )}

        <div className="steps">
          <Step title="Plan the comparison" state="done">
            <span className="sm mute">Four things to check for each project</span>
          </Step>
          <Step title="Read each project's own site" state={working ? "active" : "waiting"}>
            <div className="c g8 step-sites">
              <Site icon="check" text="Latch: 4 facts saved" when="10:26" />
              {working ? (
                <Site icon="scan-text" text="Fernway OS: reading the licence" when="now" />
              ) : (
                <Site icon="circle-dashed" text="Fernway OS: not finished" when="10:27" />
              )}
              <Site icon="circle-dashed" text="Openbench OS" when="next" />
            </div>
          </Step>
          <Step title="Compare and check every claim" state="waiting" />
          <Step title="Write the report" state="waiting" last />
        </div>

        <div className="f" />
        <div className="r g8 sm mute">
          <Icon name="shield-check" />
          <span className="f">
            It can read and click links. It asks before it sends, downloads or signs in.
          </span>
        </div>
      </div>
    </aside>
  );
}

export function ApprovalPanel(props: {
  onSend: () => void;
  onRefuse: () => void;
  onStop: () => void;
}) {
  return (
    <aside className="side scroll">
      <div className="approval">
        <div className="r g8 b">
          <Icon name="hand" size={17} />
          The agent needs your OK
        </div>
        <h2>Send this form to openbench.example?</h2>
        <span className="sm">This is all it will send:</span>
        <dl>
          {formFields.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <button className="btn solid" onClick={props.onSend}>
          Send it once
        </button>
        <button className="btn outline" onClick={props.onRefuse}>
          Don't send
        </button>
      </div>
      <div className="pad c f g16">
        <div className="c g4">
          <span className="b">Why it's asking</span>
          <span className="mute">
            The hardware results sit behind this form. If you say no, the report leaves them
            out and says so.
          </span>
        </div>
        <div className="c g4">
          <span className="b">Everything else is on hold</span>
          <span className="mute">Nothing on this page has been sent yet.</span>
        </div>
        <div className="f" />
        <div className="c">
          <span className="b">{taskName}</span>
          <span className="sm mute">Step 2 of 4, waiting</span>
        </div>
        <button className="btn line" onClick={props.onStop}>
          <Icon name="octagon-x" />
          Stop task
        </button>
      </div>
    </aside>
  );
}
