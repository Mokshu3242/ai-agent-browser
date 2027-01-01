import { useRef, useState } from "react";
import { Icon } from "../icons";
import { usePrivacy, useVoiceApproval } from "../jobs";
import { useVoice } from "../voice";

/** A microphone button. Asks once before a company gets to hear the user. */
export function Talk({ onText }: { onText: (text: string) => void }) {
  const [approved, setApproved] = useVoiceApproval();
  const [asking, setAsking] = useState<{ id: string; name: string } | null>(null);
  const [{ cloudOn }] = usePrivacy();
  const button = useRef<HTMLButtonElement>(null);
  // Leaving the tab or the panel hides the button. Then it stops listening too.
  const isShown = () => button.current !== null && button.current.offsetParent !== null;
  const { state, problem, setProblem, listen, finish } = useVoice(onText, isShown);

  async function press() {
    if (state === "listening") return finish();
    if (state === "writing") return;
    const who = await window.browserAPI.whoHears();
    if (!isShown()) return;
    if (who?.isLocal) {
      void listen(who.id, { cloudOn, approved });
    } else if (!cloudOn) {
      setProblem("You use only this laptop. To talk here, add a model that can hear in Ollama, such as gemma4:e2b. Win + H also types what you say.");
    } else if (!who) {
      setProblem("To talk, add a Groq or Cloudflare key in Settings. Win + H also types what you say.");
    } else if (approved.includes(who.id)) {
      void listen(who.id, { cloudOn, approved });
    } else {
      setProblem("");
      setAsking(who);
    }
  }

  const note = state === "listening" ? "Listening" : state === "writing" ? "Writing it down" : problem;
  return (
    <>
      <button
        ref={button}
        type="button"
        data-talk
        className={state === "listening" ? "ib talk on" : "ib talk"}
        title={state === "listening" ? "Stop listening" : "Talk (Ctrl + Shift + Space)"}
        aria-label={state === "listening" ? "Stop listening" : "Talk"}
        aria-pressed={state === "listening"}
        disabled={state === "writing"}
        onClick={() => void press()}
      >
        <Icon name="mic" size={17} />
      </button>
      {(note || asking) && (
        <div className="talk-note sm" role="status">
          {asking ? (
            <>
              <span>Send what you say to {asking.name}, to turn it into text? You're only asked once.</span>
              <button
                type="button"
                className="btn small"
                onClick={() => {
                  setApproved([...approved, asking.id]);
                  setAsking(null);
                  void listen(asking.id, { cloudOn, approved: [asking.id] });
                }}
              >
                Yes
              </button>
              <button type="button" className="btn line small" onClick={() => setAsking(null)}>
                No
              </button>
            </>
          ) : (
            note
          )}
        </div>
      )}
    </>
  );
}
