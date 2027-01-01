import { useCallback, useEffect, useState } from "react";
import type { DataItem } from "../api";

const names: Record<DataItem["id"], [string, string]> = {
  history: ["History", "Pages you opened. Goes away after 90 days."],
  bookmarks: ["Bookmarks", "Remove them on the History screen."],
  tasks: ["Earlier tasks", "Goals, steps and answers. They go away after 30 days."],
  notes: ["Notes", "What you and the agents wrote down."],
  skills: ["Your skills", "Remove them on the Skills screen."],
  jobs: ["Jobs", "Your résumé, matches and applications. Windows encrypts them."],
  cookies: ["Logins and site data", "Deleting this signs you out of every site."],
  cache: ["Copies of pages", "Makes pages load faster. Safe to delete."],
};
const canClear: DataItem["id"][] = ["history", "tasks", "notes", "jobs", "cookies", "cache"];

/** Everything this app keeps, in one place. */
export function YourData() {
  const [items, setItems] = useState<DataItem[]>([]);
  const [sure, setSure] = useState<DataItem["id"] | null>(null);
  const load = useCallback(() => void window.browserAPI.listData?.().then(setItems), []);
  useEffect(load, [load]);

  async function clear(id: DataItem["id"]) {
    if (sure !== id) return setSure(id);
    setSure(null);
    await window.browserAPI.clearData?.(id);
    load();
  }

  return (
    <>
      <h2>Your data</h2>
      <p className="lead">All of this is on your laptop. A cloud company only sees what you send it, after your yes.</p>
      <div className="gap16">
        {items.map(({ id, amount, isSize }) => (
          <div key={id} className="row model">
            <span className="c f">
              <span className="b">{names[id][0]}</span>
              <span className="mute">{names[id][1]}</span>
            </span>
            <span className="mute">{isSize ? `${(amount / 1e6).toFixed(0)} MB` : amount}</span>
            {canClear.includes(id) && (
              <button className="btn line small" disabled={amount === 0} onBlur={() => setSure(null)} onClick={() => void clear(id)}>
                {sure === id ? "Yes, delete it" : "Delete"}
              </button>
            )}
          </div>
        ))}
      </div>
      <p className="mute gap16">API keys are under Models and privacy. Windows encrypts them.</p>
    </>
  );
}
