import { useState } from "react";
import type { Tab } from "../api";

/** The page has a place for a résumé, and the user's own can go in with one press. */
export function ResumeOffer({ tab, resumes, onSay }: { tab: Tab; resumes: { key: string; label: string }[]; onSay: (text: string) => void }) {
  const [picked, setPicked] = useState("");
  const [isBusy, setBusy] = useState(false);
  const key = resumes.some((item) => item.key === picked) ? picked : resumes[0].key;
  const host = new URL(tab.url).host.replace(/^www\./, "");
  const put = async () => {
    setBusy(true);
    const { done, error } = await window.browserAPI.attachResume(tab.id, key, host);
    setBusy(false);
    onSay(done ?? error ?? "");
  };
  return (
    <div className="notice working offer" role="status">
      <span>{host} wants your résumé</span>
      <select className="field" value={key} aria-label="Which résumé" disabled={isBusy} onChange={(event) => setPicked(event.target.value)}>
        {resumes.map((item) => (
          <option key={item.key} value={item.key}>
            {item.label}
          </option>
        ))}
      </select>
      <button className="btn agent small" disabled={isBusy} onClick={() => void put()}>
        {isBusy ? "Putting it in" : "Put it in the form"}
      </button>
      <button className="btn line small" disabled={isBusy} onClick={() => void window.browserAPI.noAttach(tab.id)}>
        Not now
      </button>
    </div>
  );
}
