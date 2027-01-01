import { useState } from "react";
import { Icon } from "../icons";
import { AboutPage, FormPage } from "./ExamplePages";
import { Report } from "./Report";
import { ApprovalPanel, TaskPanel } from "./TaskPanel";

export type Stage = "working" | "paused" | "stopped" | "approval" | "report";

/**
 * A made-up task that shows every stage of the design. Nothing here is real,
 * and the bar at the top always says so.
 */
export function ExampleTask(props: { onClose: () => void }) {
  const [stage, setStage] = useState<Stage>("working");
  const [formSent, setFormSent] = useState(false);

  function finish(sent: boolean) {
    setFormSent(sent);
    setStage("report");
  }

  const address =
    stage === "approval" ? "openbench.example/request" : "fernway.example/about";

  return (
    <>
      <div className="example-bar">
        <span className="chip agent">Example</span>
        <span className="f">These sites and results are made up. No AI is running.</span>
        {stage === "working" && (
          <button className="btn agent small" onClick={() => setStage("approval")}>
            Next step
            <Icon name="arrow-right" />
          </button>
        )}
        <button className="btn line small" onClick={props.onClose}>
          Close example
        </button>
      </div>

      {stage === "report" ? (
        <Report formSent={formSent} onRunAgain={() => setStage("working")} />
      ) : (
        <>
          <div className="bar">
            <div className="url">
              <Icon name="lock" size={15} />
              <span>{address}</span>
            </div>
          </div>
          <div className="split">
            {stage === "approval" ? (
              <FormPage />
            ) : (
              <AboutPage
                stage={stage}
                onTakeOver={() => setStage("paused")}
                onHandBack={() => setStage("working")}
              />
            )}
            {stage === "approval" ? (
              <ApprovalPanel
                onSend={() => finish(true)}
                onRefuse={() => finish(false)}
                onStop={() => setStage("stopped")}
              />
            ) : (
              <TaskPanel
                stage={stage}
                onPause={() => setStage("paused")}
                onResume={() => setStage("working")}
                onStop={() => setStage("stopped")}
              />
            )}
          </div>
        </>
      )}
    </>
  );
}
