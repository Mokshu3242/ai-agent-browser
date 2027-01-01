import { useCallback, useEffect, useState } from "react";
import type { BrowserState, Screen } from "./api";
import { Icon, type IconName } from "./icons";
import { Agents } from "./screens/Agents";
import { ResumeOffer } from "./screens/ResumeOffer";
import { Browse } from "./screens/Browse";
import { Jobs } from "./screens/Jobs";
import { Library } from "./screens/Library";
import { Memory } from "./screens/Memory";
import { Settings } from "./screens/Settings";
import { Skills } from "./screens/Skills";
import { Tasks } from "./screens/Tasks";
import { ScreenTalk } from "./task/ScreenTalk";
import { Steer } from "./task/Steer";
import { ExampleTask } from "./task/ExampleTask";
import { VoiceLogo } from "./task/VoiceLogo";
import { chooseModel } from "./jobs";
import { changeTalk, showTip } from "./talk";
import { isGoing, type Work, type WorkByTab } from "./work";
import "./App.css";

const nav: [Screen, string, IconName][] = [
  ["tasks", "Tasks", "list-checks"],
  ["agents", "Agents", "bot"],
  ["skills", "Skills", "puzzle"],
  ["memory", "Memory", "quote"],
  ["jobs", "Jobs", "briefcase"],
  ["library", "History", "bookmark"],
];

const settings: (typeof nav)[number] = ["settings", "Settings", "settings"];

const screenIcon = (screen: Screen) =>
  [...nav, settings].find(([id]) => id === screen)?.[2] ?? "play";

const shortcuts = [
  ["claude", "Claude", "asterisk", "claude.ai"],
  ["chatgpt", "ChatGPT", "message-circle", "chatgpt.com"],
] as const;

function App() {
  const [browser, setBrowser] = useState<BrowserState>({ activeId: null, tabs: [] });
  const [notice, setNotice] = useState("");
  const [workByTab, setWorkByTab] = useState<WorkByTab>({});
  const onWork = useCallback((id: number, work: Work | null) => {
    setWorkByTab((all) => ({ ...all, [id]: work }));
  }, []);

  useEffect(() => {
    const stopState = window.browserAPI.onState(setBrowser);
    const stopNotice = window.browserAPI.onNotice(setNotice);
    // The window may be newer than the app behind it while developing.
    const stopChoices = window.browserAPI.onChooseModel?.(chooseModel);
    void window.browserAPI.getState().then(setBrowser);
    const stopTips = window.browserAPI.onTip(showTip);
    void window.browserAPI.brief().then(({ text, ideas }) => changeTalk(({ turns }) => (turns.length > 0 ? {} : { hello: text, ideas })));

    return () => {
      stopState();
      stopNotice();
      stopTips();
      stopChoices?.();
    };
  }, []);

  const newTab = () => void window.browserAPI.newTab();
  const openScreen = (screen: Screen) => void window.browserAPI.openScreen(screen);

  const activeTab = browser.tabs.find((tab) => tab.id === browser.activeId);
  const openHost = activeTab && URL.canParse(activeTab.url) ? new URL(activeTab.url).host : "";
  const shortcut = shortcuts.find((item) => item[3] === openHost)?.[0];
  const screen = activeTab?.screen;
  const activeNav = screen === "example" ? "tasks" : (screen ?? shortcut ?? "browse");

  const pages = browser.tabs.filter((tab) => !tab.screen);
  // What still goes on, and what finished in a tab that was closed.
  const work = pages.flatMap((tab): [typeof tab, Work][] => {
    const item = workByTab[tab.id];
    return item && (isGoing(item) || tab.background) ? [[tab, item]] : [];
  });
  const asking = work.find(([tab, item]) => item.state === "needs-ok" && tab.id !== browser.activeId);


  const navButton = ([id, label, icon]: (typeof nav)[number]) => (
    <button
      key={id}
      className={activeNav === id ? "nav on" : "nav"}
      aria-current={activeNav === id ? "page" : undefined}
      onClick={() => openScreen(id)}
    >
      <Icon name={icon} size={21} />
      {label}
      {id === "tasks" && work.length > 0 && <span className="dot agent" title="Work is going on" />}
    </button>
  );

  return (
    <div className="app">
      <header className="top">
        <VoiceLogo />
        <div className="tabs">
          {browser.tabs.filter((tab) => !tab.background).map((tab) => {
            const on = tab.id === browser.activeId;
            const title = tab.screen ? tab.title : tab.url ? tab.title || tab.url : "New task";
            const item = workByTab[tab.id];
            return (
              <div
                key={tab.id}
                className={on ? "tab on" : "tab"}
                // The middle button would start scrolling otherwise.
                onMouseDown={(event) => {
                  if (event.button === 1) event.preventDefault();
                }}
                onAuxClick={(event) => {
                  if (event.button === 1) void window.browserAPI.closeTab(tab.id);
                }}
              >
                <button
                  className="tab-title"
                  title={title}
                  aria-current={on ? "page" : undefined}
                  onClick={() => void window.browserAPI.selectTab(tab.id)}
                >
                  <Icon
                    name={
                      tab.screen
                        ? screenIcon(tab.screen)
                        : tab.loading
                          ? "circle-dashed"
                          : tab.url
                            ? "globe"
                            : "file-text"
                    }
                    size={15}
                  />
                  <span>{title}</span>
                  {isGoing(item) && (
                    <span className={item?.state === "needs-ok" ? "dot ask" : "dot agent"} />
                  )}
                </button>
                <button
                  className="tab-close"
                  aria-label={`Close ${title}`}
                  onClick={() => window.browserAPI.closeTab(tab.id)}
                >
                  <Icon name="x" size={14} />
                </button>
              </div>
            );
          })}
        </div>
        <button className="ib" title="New tab" aria-label="New tab" onClick={newTab}>
          <Icon name="plus" size={18} />
        </button>
      </header>

      <div className="main">
        <nav className="rail">
          <button
            className={activeNav === "browse" ? "nav on" : "nav"}
            aria-current={activeNav === "browse" ? "page" : undefined}
            onClick={() => void window.browserAPI.openPage()}
          >
            <Icon name="globe" size={21} />
            Browse
          </button>
          {nav.map(navButton)}
          <div className="rail-line" />
          {shortcuts.map(([id, label, icon]) => (
            <button
              key={id}
              className={activeNav === id ? "nav on" : "nav"}
              aria-current={activeNav === id ? "page" : undefined}
              title={`Open ${label} in a tab`}
              onClick={() => void window.browserAPI.openShortcut(id)}
            >
              <Icon name={icon} size={21} />
              {label}
            </button>
          ))}
          {navButton(settings)}
        </nav>

        <main className="work">
          {notice && (
            <div className="notice" role="alert">
              <span>{notice}</span>
              <button className="ib" aria-label="Dismiss" onClick={() => setNotice("")}>
                <Icon name="x" size={15} />
              </button>
            </div>
          )}

          {activeTab?.helping && !asking && (
            <div className="notice working" role="status">
              <span>Agent at work: {workByTab[activeTab.helping.tabId]?.text}</span>
              <Steer onSay={(text) => void window.browserAPI.sayToAgent(activeTab.helping!.runId, text)} />
              <button
                className="btn small"
                onClick={() => void window.browserAPI.selectTab(activeTab.helping!.tabId)}
              >
                Show task
              </button>
              <button
                className="btn line small"
                onClick={() => void window.browserAPI.stopAnswer(activeTab.helping!.runId)}
              >
                Stop
              </button>
            </div>
          )}
          {asking && (
            <div className="notice" role="alert">
              <span>The agent needs your OK: {asking[1].text}</span>
              <button
                className="btn small"
                onClick={() => void window.browserAPI.selectTab(asking[0].id)}
              >
                Show
              </button>
            </div>
          )}

          {activeTab?.resumes && !activeTab.helping && !asking && (
            <ResumeOffer key={`${activeTab.id} ${activeTab.url}`} tab={activeTab} resumes={activeTab.resumes} onSay={setNotice} />
          )}

          {pages.map((tab) => (
            <Browse
              key={tab.id}
              tab={tab}
              active={tab.id === browser.activeId}
              hasVoice={tab.id === (activeTab?.helping?.tabId ?? browser.activeId)}
              onWork={onWork}
              onNavigate={() => setNotice("")}
              onSay={setNotice}
              onExample={() => openScreen("example")}
              onSettings={() => openScreen("settings")}
            />
          ))}
          {screen && activeTab && (
            <div className="split beside">
              <div className="screen">
          {screen === "tasks" && (
            <Tasks work={work} onNewTask={newTab} onExample={() => openScreen("example")} />
          )}
          {screen === "example" && activeTab && (
            <ExampleTask onClose={() => void window.browserAPI.closeTab(activeTab.id)} />
          )}
          {screen === "agents" && <Agents onSettings={() => openScreen("settings")} />}
          {screen === "skills" && <Skills />}
          {screen === "memory" && <Memory />}
          {screen === "library" && <Library />}
          {screen === "jobs" && <Jobs />}
          {screen === "settings" && <Settings />}
              </div>
              <ScreenTalk tabId={activeTab.id} />
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
