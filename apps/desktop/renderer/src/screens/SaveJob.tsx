import { useState } from "react";
import { Icon } from "../icons";

/** Puts the job on the open page on the user's list. */
export function SaveJob({ tabId, onSay }: { tabId: number; onSay: (text: string) => void }) {
  const [isBusy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const { done, error } = await window.browserAPI.savePageJob(tabId);
    setBusy(false);
    onSay(done ?? error ?? "");
  };
  return (
    <button type="button" className="chip save-job" disabled={isBusy} title="Read this job and put it on your list" onClick={() => void save()}>
      <Icon name="briefcase" size={15} />
      {isBusy ? "Reading it" : "Save this job"}
    </button>
  );
}
