import { useEffect, useRef, useState } from "react";
import type { Job, Privacy, Provider, Tab, UsedModel } from "../api";
import { Icon } from "../icons";
import { jobName, whereItGoes, type Choices } from "../jobs";
import type { Work } from "../work";
import { CloudApproval } from "./CloudApproval";

type Step = { job: Job; task: string; state: "waiting" | "working" | "done" } & UsedModel;

type Turn = {
  /** The page it was about. */
  url: string;
  page: string;
  question: string;
  /** Providers waiting for a yes or no. */
  approval: { id: string; name: string }[] | null;
  control: UsedModel | null;
  steps: Step[];
  answer: string;
  shortened: boolean;
  state: "working" | "done" | "stopped" | "failed";
  error: string;
};

function StepRow(props: { state: Step["state"]; text: string; note: string }) {
  const icons = { waiting: "circle-dashed", working: "scan-text", done: "check" } as const;
  return (
    <div className={props.state === "working" ? "r g8 sm agent-text" : "r g8 sm mute"}>
      <Icon name={icons[props.state]} size={15} />
      <span className="f read-name">{props.text}</span>
      <span>{props.note}</span>
    </div>
  );
}

const where = (used: UsedModel | null) =>
  used ? (used.provider ? `${used.model}, ${used.provider}` : used.model) : "";

function TurnView(props: {
  turn: Turn;
  /** The tab shows another page now. */
  moved: boolean;
  onDecide: (allowed: boolean) => void;
}) {
  const { turn, moved, onDecide } = props;
  const planned = turn.steps.length > 0;
  const working = turn.state === "working";
  const allDone = planned && turn.steps.every((step) => step.state === "done");

  return (
    <article className="turn">
      <p className="b">{turn.question}</p>
      {moved && <p className="sm mute read-name">About {turn.page}</p>}
      <div className="turn-steps">
        {((working && !turn.approval) || planned) && (
          <StepRow
            state={planned ? "done" : "working"}
            text={planned ? "Planned the work" : "Reading the page and planning"}
            note={where(turn.control)}
          />
        )}
        {turn.steps.map((step) => (
          <StepRow
            key={step.job}
            state={step.state === "working" && !working ? "waiting" : step.state}
            text={`${jobName(step.job)}: ${step.task}`}
            note={where(step)}
          />
        ))}
        {working && allDone && turn.steps.length > 1 && (
          <StepRow state="working" text="Putting it together" note={where(turn.control)} />
        )}
      </div>
      {working && turn.approval && (
        <CloudApproval names={turn.approval.map(({ name }) => name)} onDecide={onDecide} />
      )}
      {turn.answer && <p className="read-text">{turn.answer}</p>}
      {turn.state === "stopped" && <p className="mute">You stopped this.</p>}
      {turn.state === "failed" && (
        <p className="ask-text" role="alert">
          {turn.error}
        </p>
      )}
      {turn.shortened && (
        <p className="sm mute">This page is long, so only the first part was used.</p>
      )}
    </article>
  );
}

/** Asks the models about the page in this tab. */
export function AskPage(props: {
  tab: Tab;
  choices: Choices;
  privacy: Privacy;
  /** Cloud providers that may get something from this page. */
  inUse: Provider[];
  onApprove: (ids: string[]) => void;
  onWork: (work: Work) => void;
}) {
  const { tab, choices, privacy, inUse, onWork } = props;
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const runId = useRef("");
  const end = useRef<HTMLDivElement>(null);
  const working = turns.at(-1)?.state === "working";

  function changeLast(change: (turn: Turn) => Partial<Turn>) {
    setTurns((all) =>
      all.map((turn, index) =>
        index === all.length - 1 ? { ...turn, ...change(turn) } : turn,
      ),
    );
  }

  useEffect(() => {
    const unsubscribe = window.browserAPI.onAnswer((event) => {
      if (event.runId !== runId.current) return;

      if (event.type === "approval") {
        changeLast(() => ({ approval: event.providers }));
      } else if (event.type === "plan") {
        changeLast(() => ({
          control: event.control,
          steps: event.steps.map((step) => ({ ...step, state: "waiting" })),
        }));
      } else if (event.type === "step") {
        changeLast((turn) => ({
          steps: turn.steps.map((step, index) =>
            index === event.index ? { ...step, state: event.state } : step,
          ),
        }));
      } else if (event.type === "switch") {
        const { job, model, provider } = event;
        changeLast((turn) => ({
          answer: "",
          control: job === "control" && turn.control ? { model, provider } : turn.control,
          steps: turn.steps.map((step) => (step.job === job ? { ...step, model, provider } : step)),
        }));
      } else {
        changeLast((turn) => ({ answer: turn.answer + event.text }));
      }
    });

    return () => {
      unsubscribe();
      // The tab is gone for good, so nobody can read the answer.
      if (runId.current) void window.browserAPI.stopAnswer(runId.current);
    };
  }, []);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [turns]);

  const last = turns.at(-1);
  useEffect(() => {
    if (!last) return;
    onWork({
      kind: "question",
      text: last.question,
      state: last.approval ? "needs-ok" : last.state,
      result: last.error || last.answer,
    });
  }, [last, onWork]);

  async function ask() {
    const text = question.trim();
    if (!text || working || tab.loading) return;

    const id = crypto.randomUUID();
    const history = turns
      .filter((turn) => turn.state === "done" && turn.url === tab.url)
      .map(({ question, answer }) => ({ question, answer }));

    runId.current = id;
    setQuestion("");
    setTurns([
      ...turns,
      {
        url: tab.url,
        page: tab.title || tab.url,
        question: text,
        approval: null,
        control: null,
        steps: [],
        answer: "",
        shortened: false,
        state: "working",
        error: "",
      },
    ]);

    const result = await window.browserAPI.askPage({
      runId: id,
      question: text,
      history: history.slice(-2),
      choices,
      privacy,
    });
    if (runId.current !== id) return;

    runId.current = "";
    if ("answer" in result) {
      changeLast(() => ({
        state: "done",
        answer: result.answer || "The model didn't answer. Try asking another way.",
        shortened: result.shortened,
      }));
    } else if ("stopped" in result) {
      changeLast(() => ({ state: "stopped" }));
    } else {
      changeLast(() => ({ state: "failed", error: result.error }));
    }
  }

  function decide(allowed: boolean) {
    if (allowed) props.onApprove(turns.at(-1)!.approval!.map(({ id }) => id));
    changeLast(() => ({ approval: null }));
    void window.browserAPI.decide(runId.current, allowed);
  }

  return (
    <>
      <div className="turns" aria-live="polite">
        {turns.length === 0 && (
          <p className="mute">
            Ask anything about this page. The control model plans the work and hands it to the
            right model. The first answer can be slow while the model loads.
          </p>
        )}
        {turns.map((turn, index) => (
          <TurnView key={index} turn={turn} moved={turn.url !== tab.url} onDecide={decide} />
        ))}
        <div ref={end} />
      </div>

      <form
        className="say"
        onSubmit={(event) => {
          event.preventDefault();
          void ask();
        }}
      >
        <textarea
          value={question}
          maxLength={2000}
          rows={2}
          aria-label="Ask about this page"
          placeholder="Ask about this page"
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void ask();
            }
          }}
        />
        <div className="r sb">
          <span className="sm mute">
            {whereItGoes(inUse, privacy)}
          </span>
          {working ? (
            <button
              type="button"
              className="btn line small"
              onClick={() => window.browserAPI.stopAnswer(runId.current)}
            >
              <Icon name="octagon-x" />
              Stop
            </button>
          ) : (
            <button className="btn agent small" disabled={!question.trim() || tab.loading}>
              Ask
              <Icon name="arrow-right" />
            </button>
          )}
        </div>
      </form>
    </>
  );
}
