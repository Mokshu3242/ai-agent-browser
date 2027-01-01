import { useEffect, useRef } from "react";
import { Logo } from "../Logo";
import { startVoice, turnVoiceOff, turnVoiceOn, useTalk } from "../talk";

/** How long a click waits for a second one. */
const SECOND_CLICK_MS = 250;

const setTo = (on: boolean) => (on ? void turnVoiceOn() : turnVoiceOff());

/** One click turns the voice on or off, two open the conversation. The ring shows that it listens. */
export function VoiceLogo() {
  const { handsFree } = useTalk();
  const timer = useRef(0);
  /** How it was before the first click, if that click has already done something. */
  const before = useRef<boolean | null>(null);

  useEffect(() => {
    void startVoice();
    return () => clearTimeout(timer.current);
  }, []);

  function click(count: number) {
    // From the keyboard there is no second click to wait for.
    if (count === 0) return setTo(!handsFree);
    if (count > 2) return;
    clearTimeout(timer.current);
    if (count === 1) {
      before.current = null;
      timer.current = window.setTimeout(() => {
        before.current = handsFree;
        setTo(!handsFree);
      }, SECOND_CLICK_MS);
      return;
    }
    // Windows also takes a slower pair for a double click. Then the first one is undone.
    if (before.current !== null) setTo(before.current);
    void window.browserAPI.openTalk(false);
  }

  return (
    <button
      type="button"
      className={handsFree ? "mark on" : "mark"}
      aria-label="Voice"
      aria-pressed={handsFree}
      title={`${handsFree ? "Voice is on. Click to turn it off" : "Voice is off. Click to talk"}, or double-click to chat`}
      onClick={(event) => click(event.detail)}
    >
      <Logo />
    </button>
  );
}
