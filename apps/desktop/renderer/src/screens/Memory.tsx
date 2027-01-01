import { useState } from "react";
import type { Note } from "../api";
import { useKnowledge } from "../hooks";
import { Icon } from "../icons";
import { RulePicker } from "../ui";

const RULE = "Memory Manager/Remember between tasks";

function NoteRow({ note }: { note: Note }) {
  const day = new Date(note.time).toLocaleDateString();
  return (
    <div className="row">
      <div className="c f g4">
        <span className="read-text">{note.text}</span>
        <span className="sm mute">{note.site ? `From ${note.site}, ${day}` : day}</span>
      </div>
      <button
        className="ib"
        title="Delete this note"
        aria-label="Delete this note"
        onClick={() => void window.browserAPI.removeNote(note.id)}
      >
        <Icon name="x" size={17} />
      </button>
    </div>
  );
}

export function Memory() {
  const knowledge = useKnowledge();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const notes = [...(knowledge?.notes ?? [])].reverse();
  const yours = notes.filter((note) => note.by === "you");
  const theirs = notes.filter((note) => note.by === "agent");

  async function add() {
    const result = await window.browserAPI.addNote(text);
    if ("error" in result) return setError(result.error);
    setError(result.added ? "" : "It already knows that.");
    setText("");
  }

  return (
    <div className="cont">
      <h1>Memory</h1>
      <p className="lead">
        What the agents remember between tasks. It's kept on this laptop. If a cloud model does the
        task, the notes that fit go to it too.
      </p>

      <div className="r sb g16 gap16">
        <span>
          <span className="b">Agents may change notes and skills</span>
          <span className="mute"> while they work, and after a task</span>
        </span>
        <RulePicker
          label="Agents may change notes and skills"
          value={knowledge?.rules[RULE] ?? "allow"}
          onChange={(rule) => void window.browserAPI.setRule(RULE, rule)}
        />
      </div>

      <h2 className="section">Things you told it</h2>
      <form
        className="r g12 note-form"
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <input
          className="field f"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="For example: I prefer short answers with prices in dollars"
          aria-label="New note"
          maxLength={300}
        />
        <button className="btn" disabled={!text.trim()}>
          Add
        </button>
      </form>
      {error && (
        <p className="ask-text note-error" role="alert">
          {error}
        </p>
      )}
      {yours.length === 0 && <div className="row mute">Nothing yet.</div>}
      {yours.map((note) => (
        <NoteRow key={note.id} note={note} />
      ))}

      <h2 className="section">Things it picked up</h2>
      {theirs.length > 0 && (
        <p className="mute">Agents wrote these, and some come from web pages. Delete what's wrong.</p>
      )}
      {theirs.length === 0 && (
        <div className="row mute">Nothing yet. Agents add notes here when they learn something new.</div>
      )}
      {theirs.map((note) => (
        <NoteRow key={note.id} note={note} />
      ))}
    </div>
  );
}
