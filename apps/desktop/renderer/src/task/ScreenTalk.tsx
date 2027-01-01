import { useEffect, useRef } from "react";
import { useProviders, useStored } from "../hooks";
import { Icon } from "../icons";
import { providerFor, useModelChoices, usePrivacy, whereItGoes } from "../jobs";
import { TalkPanel } from "./TalkPanel";
import type { TaskActions } from "./useTask";

const nothing = () => {};
/** A task from here gets a tab of its own, because a screen has no page to work on. */
const actions: TaskActions = {
  start: async (goal, { context = "" } = {}) => {
    await window.browserAPI.startInTab({ goal, context });
  },
  stop: nothing,
  say: nothing,
  decide: nothing,
  takeOver: nothing,
  clear: nothing,
};

/** The conversation next to one of the app's own screens. */
export function ScreenTalk({ tabId }: { tabId: number }) {
  const [open, setOpen] = useStored("screen-talk.open", window.innerWidth >= 1280);
  const [choices] = useModelChoices();
  const [privacy, setPrivacy] = usePrivacy();
  const [providers] = useProviders();
  const control = providerFor("control", choices, privacy, providers);
  const box = useRef<HTMLElement>(null);

  useEffect(
    () =>
      window.browserAPI.onTellAgent(({ tabId: id, byVoice }) => {
        if (id !== tabId) return;
        setOpen(true);
        setTimeout(() => box.current?.querySelector<HTMLElement>(byVoice ? "[data-voice]" : "[data-chat]")?.[byVoice ? "click" : "focus"](), 100);
      }),
    [tabId, setOpen],
  );

  return (
    <>
    {!open && (
      <button className="ib screen-talk" title="Talk with me" aria-label="Open the conversation" onClick={() => setOpen(true)}>
        <Icon name="message-circle" size={18} />
      </button>
    )}
    <aside className="side" ref={box} hidden={!open}>
      <div className="r sb pad-top">
        <span className="b">Chat</span>
        <button className="ib" title="Close the conversation" aria-label="Close the conversation" onClick={() => setOpen(false)}>
          <Icon name="x" size={16} />
        </button>
      </div>
      <div className="side-panel">
        <TalkPanel
          tabId={tabId}
          task={null}
          actions={actions}
          choices={choices}
          privacy={privacy}
          onApprove={(ids) => setPrivacy({ ...privacy, approved: [...privacy.approved, ...ids] })}
          footer={whereItGoes(control ? [control] : [], privacy)}
          hasPage={false}
          shown={open}
          front
          onOpen={() => setOpen(true)}
        />
      </div>
    </aside>
    </>
  );
}
