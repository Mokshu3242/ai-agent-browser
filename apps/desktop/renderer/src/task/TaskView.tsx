import { useEffect, useRef, useState } from "react";
import type { ActionCard } from "../api";
import { Icon } from "../icons";
import { CloudApproval } from "../screens/CloudApproval";
import { Steer } from "./Steer";
import { useSpeaking } from "../voice";
import { Talk } from "./Talk";
import { TeamLines } from "./TeamBoard";
import type { Task, TaskActions, TaskStep } from "./useTask";

export function ActionApproval(props: {
  card: ActionCard;
  onDecide: (allowed: boolean) => void;
  onSay: (text: string) => void;
}) {
  const [change, setChange] = useState<string | null>(null);
  const { title, why, reason, url, fields } = props.card;
  return (
    <section className="approval in-turn" aria-label="Needs your OK">
      <div className="r g8 b">
        <Icon name="hand" size={17} />
        The agent needs your OK
      </div>
      <h3 className="gap8">{title}</h3>
      {url && <p className="b">{url}</p>}
      {fields.length > 0 && (
        <dl>
          {fields.map(({ label, value }, index) => (
            <div key={index}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <p>{why}</p>
      {reason && <p>The agent says: {reason}</p>}
      <button className="btn solid" onClick={() => props.onDecide(true)}>
        Yes, this once
      </button>
      <button className="btn outline" onClick={() => props.onDecide(false)}>
        No
      </button>
      {change === null ? (
        <button className="btn outline" onClick={() => setChange("")}>
          No, change this
        </button>
      ) : (
        <form
          className="steer"
          onSubmit={(event) => {
            event.preventDefault();
            if (!change.trim()) return;
            // It hears this first, so it knows what to do after the no.
            props.onSay(change.trim());
            props.onDecide(false);
          }}
        >
          <input
            autoFocus
            className="field f"
            value={change}
            maxLength={500}
            aria-label="What should it do instead?"
            placeholder="What should it do instead?"
            onChange={(event) => setChange(event.target.value)}
          />
          <button className="btn solid" disabled={!change.trim()}>
            Tell it
          </button>
        </form>
      )}
    </section>
  );
}

export function QuestionView({ question, choices, onSay }: Pick<Task, "question" | "choices"> & { onSay: (text: string) => void }) {
  return (
    <section className="approval in-turn" aria-label="The agent asks you">
      <div className="r g8 b">
        <Icon name="message-circle" size={17} />
        I have a question
      </div>
      <h3 className="gap8">{question}</h3>
      <p>Write or say your answer below. Never type a password there.</p>
      {choices.map((choice) => (
        <button key={choice} className="btn outline" onClick={() => onSay(choice)}>
          {choice}
        </button>
      ))}
    </section>
  );
}

export function PlanView({ plan, done }: { plan: NonNullable<Task["plan"]>; done: boolean }) {
  return (
    <div className="plan gap8">
      {plan.thought && <p className="mute">{plan.thought}</p>}
      <ol>
        {plan.parts.map((part, index) => {
          const isOver = done || index + 1 < plan.now;
          return (
            <li key={index} className={isOver ? "mute" : index + 1 === plan.now ? "b" : ""}>
              <Icon name={isOver ? "check" : index + 1 === plan.now ? "arrow-right" : "circle-dashed"} size={14} />
              <span>{part}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function StepRow({ step, stopped }: { step: TaskStep; stopped: boolean }) {
  const state = step.state === "working" && stopped ? "failed" : step.state;
  const icons = { working: "scan-text", done: "check", failed: "x", said: "message-circle" } as const;
  return (
    <div className={state === "working" ? "task-step agent-text" : "task-step"}>
      <Icon name={icons[state]} size={15} />
      <div className="c f">
        <span>{step.title}</span>
        <span className="sm mute">
          {step.result && step.result !== "Done" ? step.result : step.site}
        </span>
      </div>
    </div>
  );
}

type BoardSwitch = { isOpen: boolean; /** Null when there is no page to go back to. */ onToggle: (() => void) | null };

function TaskProgress({ task, actions, board }: { task: Task; actions: TaskActions; board: BoardSwitch }) {
  const end = useRef<HTMLDivElement>(null);
  const speaking = useSpeaking();
  const [idea, setIdea] = useState("");
  const working = task.state === "working";
  const waiting = task.approval !== null || task.card !== null || task.question !== "";
  const thinking = working && !waiting && !task.steps.some(({ state }) => state === "working");
  const title = {
    working: waiting ? "Waiting for you" : "Working",
    done: task.isPartial ? "Finished in part" : "Finished",
    stopped: "You stopped it",
    failed: "Didn't finish",
  }[task.state];

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [task]);

  return (
    <>
      <div className="turns" aria-live="polite">
        <div className={working ? "r g8 agent-text" : "r g8"}>
          <span className={working ? "dot agent" : task.state === "done" ? "dot ok" : "dot"} />
          <span className="b f">{title}</span>
          <span className="sm mute">
            {task.model &&
              (task.model.provider
                ? `${task.model.model}, ${task.model.provider}`
                : task.model.model)}
          </span>
        </div>
        <h3 className="gap8 read-text">{task.goal}</h3>
        {task.plan && <PlanView plan={task.plan} done={task.state === "done" && !task.isPartial} />}
        {task.team && <TeamLines board={task.team} working={working} />}
        {task.team && board.onToggle && (
          <button className="btn line small gap8" onClick={board.onToggle}>
            {board.isOpen ? "Show the page" : "Show the whole board"}
          </button>
        )}
        <div className="gap16">
          {task.steps.map((step, index) => (
            <StepRow key={index} step={step} stopped={!working} />
          ))}
          {((thinking && (!task.team || task.pause)) || task.taken) && (
            <div className="task-step mute">
              <Icon name="circle-dashed" size={15} />
              {task.pause || task.thinking || "Reading the page and choosing the next step"}
            </div>
          )}
        </div>
        {task.approval && (
          <CloudApproval names={task.approval.map(({ name }) => name)} onDecide={actions.decide} />
        )}
        {task.card && <ActionApproval key={task.card.title} card={task.card} onDecide={actions.decide} onSay={actions.say} />}
        {task.question && <QuestionView question={task.question} choices={task.choices} onSay={actions.say} />}
        {task.answer && <p className="read-text gap16">{(board.isOpen && task.team?.report?.direct?.text) || task.answer}</p>}
        {board.isOpen && task.team?.report?.direct?.isChecked === false && <p className="sm ask-text">This doesn't say which facts it rests on, so check it against what they found.</p>}
        {speaking && (
          <button className="btn line small gap8" onClick={() => speechSynthesis.cancel()}>
            <Icon name="octagon-x" />
            Stop reading it out
          </button>
        )}
        {task.error && (
          <p className="ask-text gap16" role="alert">
            {task.error}
          </p>
        )}
        {!working && task.ideas.length > 0 && (
          <div className="ideas gap16">
            <span className="sm mute">I could also do this next</span>
            {/* Only fills in the box, so nothing starts by accident. */}
            {task.ideas.map((idea) => (
              <button key={idea} className="btn line small" onClick={() => setIdea(idea)}>
                {idea}
              </button>
            ))}
          </div>
        )}
        <div ref={end} />
      </div>
      <Steer key={`${working}${idea}`} start={idea} isQuestion={task.question !== ""} isNew={!working} onSay={working ? actions.say : (text) => void actions.start(text)} />
      <div className="task-end">
        {working ? (
          <>
            <span className="sm mute f">Esc twice stops it.</span>
            <button className="btn line small" onClick={() => actions.takeOver(!task.taken)}>
              <Icon name={task.taken ? "play" : "hand"} />
              {task.taken ? "Go on" : "Take over"}
            </button>
            <button className="btn line small" onClick={actions.stop}>
              <Icon name="octagon-x" />
              Stop task
            </button>
          </>
        ) : (
          <button className="btn f" onClick={actions.clear}>
            New task on this page
          </button>
        )}
      </div>
    </>
  );
}

/** Give the agent a task in this tab, then watch it work. */
export function TaskView(props: {
  task: Task | null;
  actions: TaskActions;
  /** Where the page may go. */
  footer: string;
  loading: boolean;
  onFocus?: () => void;
  board: BoardSwitch;
}) {
  const [goal, setGoal] = useState("");
  if (props.task) return <TaskProgress task={props.task} actions={props.actions} board={props.board} />;

  function start() {
    if (!goal.trim() || props.loading) return;
    void props.actions.start(goal.trim());
    setGoal("");
  }

  return (
    <>
      <div className="turns">
        <p className="mute">
          Tell the agent what to do on this page. It can click, type, scroll, and use other tabs.
        </p>
        <p className="mute gap8">
          It asks before it sends anything or changes an account. It never pays or types
          passwords.
        </p>
        <p className="mute gap8">Ctrl + Space brings you here from any page. Hold Shift too, and you can just talk.</p>
      </div>
      <form
        className="say"
        onSubmit={(event) => {
          event.preventDefault();
          start();
        }}
      >
        <textarea
          data-tell
          value={goal}
          maxLength={2000}
          rows={3}
          aria-label="What should the agent do here?"
          placeholder="What should the agent do here?"
          onFocus={props.onFocus}
          onChange={(event) => setGoal(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              start();
            }
          }}
        />
        <div className="r sb">
          <span className="sm mute">{props.footer}</span>
          <span className="f" />
          <Talk onText={(text) => void props.actions.start(text, { byVoice: true })} />
          <button className="btn agent small" disabled={!goal.trim() || props.loading}>
            Start
            <Icon name="arrow-right" />
          </button>
        </div>
      </form>
    </>
  );
}
