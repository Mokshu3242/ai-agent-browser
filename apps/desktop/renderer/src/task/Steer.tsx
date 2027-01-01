import { useState } from "react";
import { Icon } from "../icons";
import { Talk } from "./Talk";

/** Lets the user change the course without stopping the task. After it, this starts the next one. */
export function Steer({ onSay, isNew = false, isQuestion = false, start = "" }: { onSay: (text: string) => void; isNew?: boolean; isQuestion?: boolean; start?: string }) {
  const label = isNew ? "What should it do next here?" : isQuestion ? "Your answer" : "Add something or change the plan";
  const [text, setText] = useState(start);
  return (
    <form
      className="steer"
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim()) return;
        onSay(text.trim());
        setText("");
      }}
    >
      <input
        data-tell
        className="field f"
        value={text}
        maxLength={isNew ? 2000 : 500}
        aria-label={label}
        placeholder={label}
        onChange={(event) => setText(event.target.value)}
      />
      <Talk onText={onSay} />
      <button className="ib" title={isNew ? "Start" : "Tell the agent"} aria-label={isNew ? "Start this task" : "Tell the agent"} disabled={!text.trim()}>
        <Icon name="arrow-right" size={17} />
      </button>
    </form>
  );
}
