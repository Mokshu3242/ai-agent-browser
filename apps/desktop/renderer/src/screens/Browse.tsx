import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { toUrl } from "../address";
import type { SavedPage, Tab } from "../api";
import { useProviders, useStored } from "../hooks";
import { SaveJob } from "./SaveJob";
import { isJobPage } from "../sites";
import { Icon } from "../icons";
import { providerFor, providersInUse, useModelChoices, usePrivacy, whereItGoes } from "../jobs";
import { TalkPanel } from "../task/TalkPanel";
import { TaskView } from "../task/TaskView";
import { TeamView } from "../task/TeamBoard";
import { useTask } from "../task/useTask";
import { addTurn, showResult } from "../talk";
import type { Work } from "../work";
import { FindBar } from "./FindBar";
import { AskPage } from "./AskPage";
import { NewTask } from "./NewTask";
import { SiteInfo } from "./SiteInfo";
import { PageReader } from "./PageReader";

/** Marks the spot where Electron draws the real web page. */
function PageArea({ busy }: { busy: boolean }) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = ref.current!;

    function report() {
      const { x, y, width, height } = element.getBoundingClientRect();
      void window.browserAPI.setPageArea({ x, y, width, height });
    }

    // The body is watched too, because a notice can move the page
    // down and a wider window can move it without changing its size.
    const observer = new ResizeObserver(report);
    observer.observe(element);
    observer.observe(document.body);

    return () => {
      observer.disconnect();
      void window.browserAPI.setPageArea(null);
    };
  }, []);

  return (
    <div className={busy ? "view" : "view idle"}>
      <div className="view-area" ref={ref} />
    </div>
  );
}

export function Browse(props: {
  tab: Tab;
  /** Whether the user sees this tab. The others stay alive behind it. */
  active: boolean;
  /** Whether the voice belongs to this tab. An agent's tab leaves that to the tab with its task. */
  hasVoice: boolean;
  onWork: (id: number, work: Work | null) => void;
  onNavigate: () => void;
  onSay: (text: string) => void;
  onExample: () => void;
  onSettings: () => void;
}) {
  const { tab, active, onWork } = props;
  const [address, setAddress] = useState(tab.url);
  const [panel, setPanel] = useState<"talk" | "ask" | "task" | "reader">("talk");
  /** The conversation next to the start page. */
  const [talkOpen, setTalkOpen] = useState(false);
  /** The conversation next to an AI chat site. Only there when the user asks for it. */
  const [besideAi, setBesideAi] = useState(false);
  const [panelOpen, setPanelOpen] = useStored("panel.open", true);
  const [siteOpen, setSiteOpen] = useState(false);
  const [finding, setFinding] = useState(false);
  const [findWords, setFindWords] = useState("");
  const [suggestions, setSuggestions] = useState<SavedPage[]>([]);
  const input = useRef<HTMLInputElement>(null);
  useEffect(
    () => window.browserAPI.onFind?.((tabId) => tabId === tab.id && setFinding(true)),
    [tab.id],
  );
  useEffect(
    () =>
      window.browserAPI.onFindWords(({ tabId, words }) => {
        if (tabId !== tab.id) return;
        setFindWords(words);
        setFinding(true);
      }),
    [tab.id],
  );

  async function suggest(words: string) {
    if (words.trim().length < 2) return setSuggestions([]);
    const found = await window.browserAPI.findPages?.(words, 6);
    if (!found) return;
    const all = [...found.bookmarks, ...found.history];
    setSuggestions(all.filter(({ url }, index) => all.findIndex((item) => item.url === url) === index).slice(0, 6));
  }
  const [choices] = useModelChoices();
  const [privacy, setPrivacy] = usePrivacy();
  const [providers] = useProviders();
  const inUse = providersInUse(choices, privacy, providers);
  const control = providerFor("control", choices, privacy, providers);
  const controlOnly = control ? [control] : [];
  const approve = (ids: string[]) =>
    setPrivacy({ ...privacy, approved: [...privacy.approved, ...ids] });
  // A closed panel must never hide a question.
  const showTask = useCallback(() => {
    // The conversation shows the questions of the agent too.
    setPanel((current) => (current === "talk" ? current : "task"));
    setPanelOpen(true);
  }, [setPanelOpen]);
  const [task, runTask] = useTask({ tabId: tab.id, choices, privacy, onApprove: approve, onAsk: showTask });
  /** The board of a team, instead of the page. Without a page it is always there. */
  const [boardOpen, setBoardOpen] = useState(false);
  const board = tab.url === "" || boardOpen ? task?.team : null;
  const box = useRef<HTMLDivElement>(null);
  const hasPage = tab.url !== "" || tab.loading || task !== null;
  const sideOpen = tab.aiChat ? besideAi : panelOpen && !tab.helping;
  const openChat = useCallback(() => {
    setPanel("talk");
    if (!hasPage) setTalkOpen(true);
    else if (tab.aiChat) setBesideAi(true);
    else setPanelOpen(true);
  }, [hasPage, tab.aiChat, setPanelOpen]);
  useEffect(
    () =>
      window.browserAPI.onTellAgent?.(({ tabId, byVoice, chat }) => {
        if (tabId !== tab.id) return;
        // The start page has a box of its own.
        const [words, voice] = hasPage || chat ? ["[data-chat]", "[data-voice]"] : ["[data-tell]", "[data-talk]"];
        if (chat || (hasPage && !tab.aiChat)) openChat();
        // The box is only there once the panel is open.
        setTimeout(() => box.current?.querySelector<HTMLElement>(words)?.focus(), 100);
        if (byVoice) setTimeout(() => box.current?.querySelector<HTMLElement>(`${voice}:not([hidden] *)`)?.click(), 150);
      }),
    [tab.id, tab.aiChat, hasPage, openChat],
  );
  useEffect(
    () =>
      window.browserAPI.onFocusAddress?.((tabId) => {
        if (tabId === tab.id) input.current?.select();
      }),
    [tab.id],
  );
  const busy = task?.state === "working";
  const names = inUse.map((provider) => provider.name);

  useEffect(() => {
    // Leave the text alone while the user is typing in the address bar.
    const typing = document.hasFocus() && document.activeElement === input.current;
    if (!typing) setAddress(tab.url);
  }, [tab.url, tab.loading]);

  const report = useCallback((work: Work) => onWork(tab.id, work), [onWork, tab.id]);
  const reportAsk = useCallback(
    (work: Work) => {
      report(work);
      if (work.state !== "needs-ok") return;
      setPanel("ask");
      setPanelOpen(true);
    },
    [report, setPanelOpen],
  );
  useEffect(() => {
    if (!task) return;
    const asks = task.approval !== null || task.card !== null;
    report({
      kind: "task",
      text: task.goal,
      state: asks ? "needs-ok" : task.state,
      result: task.error || task.answer,
    });
  }, [task, report]);
  // A tab that was opened for a task on the list starts it. Main hands it out once.
  const { start } = runTask;
  const startRef = useRef(start);
  useEffect(() => {
    startRef.current = start;
  });
  useEffect(() => {
    if (!tab.todo) return;
    void window.browserAPI.takeTodo(tab.id).then((todo) => {
      if (todo) void startRef.current(todo.goal, { context: todo.context });
    });
  }, [tab.id, tab.todo]);
  useEffect(() => () => onWork(tab.id, null), [onWork, tab.id]);

  function navigate() {
    const text = address.trim();
    if (!text) return;

    input.current?.blur();
    props.onNavigate();
    void window.browserAPI.navigate(toUrl(text));
  }

  const warm = () => void window.browserAPI.warmModels?.(choices);
  const talkPanel = (
    <TalkPanel
      tabId={tab.id}
      task={task}
      actions={runTask}
      choices={choices}
      privacy={privacy}
      onApprove={approve}
      footer={whereItGoes(controlOnly, privacy)}
      hasPage={tab.url !== ""}
      shown={active && panel === "talk" && (hasPage ? sideOpen : talkOpen)}
      front={props.hasVoice}
      onOpen={() => (active ? openChat() : void window.browserAPI.openTalk(false))}
      onLongAnswer={showTask}
    />
  );

  return (
    <div className="browse" hidden={!active} ref={box}>
      <div className="bar">
        <button
          className="ib"
          title="Back"
          aria-label="Back"
          disabled={!tab.canGoBack}
          onClick={() => window.browserAPI.back()}
        >
          <Icon name="arrow-left" size={18} />
        </button>
        <button
          className="ib"
          title="Forward"
          aria-label="Forward"
          disabled={!tab.canGoForward}
          onClick={() => window.browserAPI.forward()}
        >
          <Icon name="arrow-right" size={18} />
        </button>
        {tab.loading ? (
          <button
            className="ib"
            title="Stop"
            aria-label="Stop"
            onClick={() => window.browserAPI.stop()}
          >
            <Icon name="x" size={18} />
          </button>
        ) : (
          <button
            className="ib"
            title="Reload"
            aria-label="Reload"
            disabled={!tab.url}
            onClick={() => window.browserAPI.reload()}
          >
            <Icon name="rotate-cw" size={17} />
          </button>
        )}

        <form
          className="url"
          onSubmit={(event) => {
            event.preventDefault();
            navigate();
          }}
        >
          {tab.url ? (
            <button
              type="button"
              className={siteOpen ? "site-button on" : "site-button"}
              title="Site info"
              aria-expanded={siteOpen}
              onClick={() => setSiteOpen(!siteOpen)}
            >
              <Icon name={tab.url.startsWith("https:") ? "lock" : "globe"} size={15} />
            </button>
          ) : (
            <Icon name="search" size={15} />
          )}
          <input
            ref={input}
            value={address}
            onChange={(event) => {
              setAddress(event.target.value);
              void suggest(event.target.value);
            }}
            list={`pages-${tab.id}`}
            onFocus={(event) => event.target.select()}
            onKeyDown={(event) => {
              if (event.key !== "Escape") return;
              setAddress(tab.url);
              requestAnimationFrame(() => input.current?.select());
            }}
            // Half an address next to the lock would look like the page's own.
            // Changing to another app keeps what was typed.
            onBlur={() => document.hasFocus() && setAddress(tab.url)}
            placeholder="Search or type an address"
            aria-label="Address"
            spellCheck={false}
          />
          {/* Windows draws this list itself, so the page can't cover it. */}
          <datalist id={`pages-${tab.id}`}>
            {suggestions.map(({ url, title }) => (
              <option key={url} value={url}>
                {title}
              </option>
            ))}
          </datalist>
          {tab.zoom !== undefined && tab.zoom !== 100 && (
            <button type="button" className="mute small" title="Back to normal size" onClick={() => void window.browserAPI.zoom?.(0)}>
              {tab.zoom}%
            </button>
          )}
          {tab.url && (
            <button
              type="button"
              className={tab.bookmarked ? "site-button on" : "site-button"}
              title={tab.bookmarked ? "Remove this bookmark" : "Bookmark this page"}
              aria-pressed={tab.bookmarked === true}
              onClick={() => void window.browserAPI.toggleBookmark?.()}
            >
              <Icon name="bookmark" size={15} />
            </button>
          )}
        </form>

        {!tab.aiChat && !tab.helping && isJobPage(tab.url) && <SaveJob tabId={tab.id} onSay={props.onSay} />}
        {/* No model of this app sees these sites. */}
        {tab.aiChat ? null : inUse.length > 0 ? (
          <button className="chip cloud" title={names.join(", ")} onClick={props.onSettings}>
            <Icon name="globe" size={15} />
            {inUse.length === 1 ? `Uses ${names[0]}` : `Uses ${inUse.length} cloud providers`}
          </button>
        ) : (
          <button className="chip ok" onClick={props.onSettings}>
            <Icon name="hard-drive" size={15} />
            Local only
          </button>
        )}
        {hasPage && (tab.aiChat ? besideAi : !tab.helping) && (
          <button
            className={sideOpen ? "ib panel-button on" : "ib panel-button"}
            title={sideOpen ? "Close the side panel" : "Open the side panel"}
            aria-label="Side panel"
            aria-expanded={sideOpen}
            onClick={() => (tab.aiChat ? setBesideAi(false) : setPanelOpen(!panelOpen))}
          >
            <Icon name="panel-right" size={18} />
            {busy && !sideOpen && <span className="dot agent" />}
          </button>
        )}
      </div>

      {finding && active && hasPage && (
        <FindBar
          key={findWords}
          tabId={tab.id}
          start={findWords}
          onClose={() => {
            setFinding(false);
            setFindWords("");
          }}
        />
      )}
      {hasPage ? (
        <div className="split">
          {/* Beside the page, because the page is always drawn on top of the UI. */}
          {active && siteOpen && tab.url && (
            <SiteInfo
              key={URL.canParse(tab.url) ? new URL(tab.url).host : ""}
              url={tab.url}
              onClose={() => setSiteOpen(false)}
              onSettings={props.onSettings}
            />
          )}
          {task && board ? <TeamView task={task} board={board} /> : active && <PageArea busy={busy || Boolean(tab.helping)} />}
          <aside className="side" hidden={!sideOpen}>
            <div hidden={tab.aiChat} className="seg side-tabs" role="group" aria-label="Side panel">
              <button
                aria-pressed={panel === "talk"}
                className={panel === "talk" ? "never" : ""}
                onClick={() => setPanel("talk")}
              >
                Chat
              </button>
              <button
                aria-pressed={panel === "ask"}
                className={panel === "ask" ? "never" : ""}
                onClick={() => setPanel("ask")}
              >
                Ask
              </button>
              <button
                aria-pressed={panel === "task"}
                className={panel === "task" ? "never" : ""}
                onClick={() => setPanel("task")}
              >
                Do
              </button>
              <button
                aria-pressed={panel === "reader"}
                className={panel === "reader" ? "never" : ""}
                onClick={() => setPanel("reader")}
              >
                What it sees
              </button>
            </div>
            <div className="side-panel" hidden={panel !== "talk"}>{talkPanel}</div>
            {/* These stay alive, so each keeps going while you look at another. */}
            <div className="side-panel" hidden={panel !== "ask"}>
              <AskPage
                tab={tab}
                choices={choices}
                privacy={privacy}
                onApprove={approve}
                onWork={reportAsk}
                inUse={inUse}
              />
            </div>
            <div className="side-panel" hidden={panel !== "task"}>
              <TaskView
                task={task}
                actions={runTask}
                footer={whereItGoes(controlOnly, privacy)}
                loading={tab.loading}
                onFocus={warm}
                board={{ isOpen: Boolean(board), onToggle: tab.url === "" ? null : () => setBoardOpen(!boardOpen) }}
              />
            </div>
            <div className="side-panel pad" hidden={panel !== "reader"}>
              <PageReader tab={tab} />
            </div>
          </aside>
        </div>
      ) : (
        <div className="split">
        <NewTask
          onTalk={() => {
            setPanel("talk");
            setPanelOpen(true);
            setTalkOpen(!talkOpen);
          }}
          onStart={async (goal, byVoice) => {
            const done = await window.browserAPI.command({ words: goal, busy: false });
            if (done) {
              // "Open the settings" isn't a task. The conversation shows what came of it.
              addTurn({ from: "you", text: goal });
              showResult(done);
              setPanel("talk");
              setPanelOpen(true);
              setTalkOpen(true);
              return;
            }
            setPanel("task");
            setPanelOpen(true);
            void runTask.start(goal, { byVoice });
          }}
          onExample={props.onExample}
          onSettings={props.onSettings}
        />
        <aside className="side" hidden={!talkOpen}><div className="side-panel">{talkPanel}</div></aside>
        </div>
      )}
    </div>
  );
}
