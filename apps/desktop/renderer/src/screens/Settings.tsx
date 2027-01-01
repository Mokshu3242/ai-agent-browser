import { YourData } from "./YourData";
import { Switch } from "../ui";
import { useEffect, useState } from "react";
import type { CloudModel, Ollama, Provider } from "../api";
import { useOllama, useProviders, useStored } from "../hooks";
import { Icon } from "../icons";
import { permissionNames } from "../sites";
import { cloudChoice, jobs, useModelChoices, usePrivacy, type Choices } from "../jobs";
import { DEFAULT_NAME } from "../name";
import { CloudProviders } from "./CloudProviders";
import { Logins } from "./Logins";
import { MoreModels } from "./MoreModels";

const sections = ["Models and privacy", "Logins", "Browser", "Your data", "About"] as const;

const privacyModes = [
  [false, "Only this laptop", "Pages and tasks go to local models and nowhere else."],
  [true, "Cloud models too", "The app asks you once for each company, then remembers your yes."],
] as const;

type Loaded = Record<string, { models: CloudModel[] } | { error: string }>;

/** Models of every provider with a key. Asks nobody while the cloud is off. */
function useCloudModels(providers: Provider[] | null, on: boolean) {
  const [loaded, setLoaded] = useState<Loaded>({});

  useEffect(() => {
    if (!on) return;
    let current = true;
    for (const { id, keyEnd } of providers ?? []) {
      if (keyEnd === null) continue;
      void window.browserAPI.listProviderModels(id).then((result) => {
        if (current) setLoaded((others) => ({ ...others, [id]: result }));
      });
    }
    return () => {
      current = false;
    };
  }, [providers, on]);

  return loaded;
}

function JobModel(props: {
  job: (typeof jobs)[number];
  choices: Choices;
  onChoose: (value: string) => void;
  ollama: Ollama | null;
  /** Providers with a key. Empty while the cloud is off. */
  providers: Provider[];
  loaded: Loaded;
  cloudOn: boolean;
}) {
  const { job, ollama, providers, loaded } = props;
  const chosen = props.choices[job.id] ?? "";
  const pick = ollama?.picks[job.id];
  // Only a model that sees pictures can do the looking.
  const usable = (model: { vision: boolean }) => job.id !== "look" || model.vision;

  const local = (ollama?.models ?? []).filter(usable);
  const cloud = providers.map((provider) => {
    const result = loaded[provider.id];
    return { provider, models: result && "models" in result ? result.models.filter(usable) : [] };
  });

  const found =
    chosen === "" ||
    local.some((model) => model.name === chosen) ||
    cloud.some(({ models }) => models.some((model) => model.ref === chosen));
  const inCloud = cloudChoice(chosen);
  const waiting =
    inCloud && providers.some(({ id }) => id === inCloud.providerId) && !loaded[inCloud.providerId];
  const why = inCloud && !props.cloudOn ? "cloud is off" : waiting ? "loading" : "not found";

  return (
    <label className="row model">
      <span className="c f">
        <span className="b">{job.name}</span>
        <span className="mute">{job.about}</span>
      </span>
      <span className="select filled job-model">
        <select value={chosen} onChange={(event) => props.onChoose(event.target.value)}>
          <option value="">Automatic{pick ? ` (${pick})` : ""}</option>
          {!found && (
            <option value={chosen}>
              {inCloud?.model ?? chosen} ({why})
            </option>
          )}
          <optgroup label="This laptop">
            {local.map((model) => (
              <option key={model.name}>{model.name}</option>
            ))}
          </optgroup>
          {cloud.map(({ provider, models }) => (
            <optgroup key={provider.id} label={provider.name}>
              {models.map((model) => (
                <option key={model.ref} value={model.ref}>
                  {model.label}
                  {model.free ? " (free)" : ""}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <Icon name="chevron-down" size={17} />
      </span>
    </label>
  );
}

function ModelsAndPrivacy() {
  const [ollama, reloadModels] = useOllama();
  const [startsOllama, setStartsOllama] = useStored("ollama.start", true);
  const [choices, setChoices] = useModelChoices();
  const [privacy, setPrivacy] = usePrivacy();
  const [providers, reloadProviders] = useProviders();
  const [team, setTeam] = useStored("task.team", true);
  const { cloudOn } = privacy;
  const loaded = useCloudModels(providers, cloudOn);
  const withKey = cloudOn ? (providers ?? []).filter(({ keyEnd }) => keyEnd !== null) : [];

  return (
    <>
      <h2>Who can see your pages</h2>
      <div className="options" role="group" aria-label="Who can see your pages">
        {privacyModes.map(([cloud, title, note]) => {
          const on = cloudOn === cloud;
          return (
            <button
              key={title}
              aria-pressed={on}
              className={on ? "option on" : "option"}
              onClick={() => setPrivacy({ ...privacy, cloudOn: cloud })}
            >
              <span className={on ? "ring active" : "ring"}>
                {on && <span className="dot agent" />}
              </span>
              <span className="c f">
                <span className="b">{title}</span>
                <span className="mute">{note}</span>
              </span>
            </button>
          );
        })}
      </div>

      <h2 className="section">Who does what</h2>
      <p className="mute">
        The control model hands each step to the model for that job. Automatic only uses this
        laptop. It goes by size and abilities, so change it if another model does better. Models
        you add from Hugging Face are only used if you pick them here.
      </p>
      <div className="gap16">
        {jobs.map((job) => (
          <JobModel
            key={job.id}
            job={job}
            choices={choices}
            onChoose={(value) => setChoices({ ...choices, [job.id]: value })}
            ollama={ollama}
            providers={withKey}
            loaded={loaded}
            cloudOn={cloudOn}
          />
        ))}
      </div>
      <div className="row model">
        <span className="c f">
          <span className="b">Let a team work on research</span>
          <span className="mute">
            For questions with several parts, a few agents share the work and decide together who does what. They only search
            and read, without your logins. It can take a few minutes.
          </span>
        </span>
        <Switch label="Let a team work on research" on={team} onChange={setTeam} />
      </div>
      {withKey.map(({ id, name }) => {
        const result = loaded[id];
        return result && "error" in result ? (
          <p key={id} className="ask-text gap8" role="alert">
            Couldn't load the models from {name}. {result.error}
          </p>
        ) : null;
      })}

      <CloudProviders
        providers={providers}
        privacy={privacy}
        onPrivacy={setPrivacy}
        onChange={reloadProviders}
      />

      <div className="r sb section">
        <h2>Models on this laptop</h2>
        {ollama && (
          <span className={ollama.running ? "r g8 ok-text" : "r g8 mute"}>
            <span className={ollama.running ? "dot ok" : "dot"} />
            {ollama.running ? "Ollama is running" : ollama.starting ? "Starting Ollama..." : "Ollama isn't running"}
          </span>
        )}
      </div>
      {!ollama && <div className="row mute">Looking for Ollama...</div>}
      {ollama && !ollama.running && !ollama.starting && (
        <div className="row mute">Start Ollama, then open this page again.</div>
      )}
      {ollama?.running && ollama.models.length === 0 && (
        <div className="row mute">Ollama has no local chat models yet.</div>
      )}
      {ollama?.models.map((model) => (
        <div key={model.name} className="row model">
          <span className="b f">{model.name}</span>
          {model.vision && <span className="chip agent">Sees pictures</span>}
          <span className="mute">{(model.size / 1e9).toFixed(1)} GB</span>
        </div>
      ))}
      {ollama?.running && (
        <MoreModels installed={ollama.models.map(({ name }) => name)} onChange={reloadModels} />
      )}
      <div className="row model">
        <span className="c f">
          <span className="b">Start Ollama by itself</span>
          <span className="mute">When this app opens or needs a model, and Ollama isn't running yet. Only on Windows.</span>
        </span>
        <Switch label="Start Ollama by itself" on={startsOllama} onChange={setStartsOllama} />
      </div>
    </>
  );
}

const browserRules = [
  ["Camera, microphone, notifications and clipboard", "Off until you allow a site"],
  ["Downloads", "Off until you allow a site"],
  ["Location", "Always blocked"],
  ["Pop-up windows", "Open as a tab"],
];

type AllowedSite = Awaited<ReturnType<typeof window.browserAPI.listSites>>[number];

function AllowedSites() {
  const [sites, setSites] = useState<AllowedSite[]>([]);

  useEffect(() => {
    let current = true;
    void window.browserAPI.listSites().then((result) => {
      if (current) setSites(result);
    });
    return () => {
      current = false;
    };
  }, []);

  async function reset(site: string) {
    await window.browserAPI.resetSite(site);
    setSites(await window.browserAPI.listSites());
  }

  return (
    <>
      <h2 className="section">Sites you allowed something</h2>
      {sites.length === 0 && <div className="row mute">None yet.</div>}
      {sites.map(({ site, allowed }) => (
        <div key={site} className="row model">
          <span className="c f">
            <span className="b read-name">{new URL(site).host}</span>
            <span className="mute">{allowed.map((id) => permissionNames[id]).join(", ")}</span>
          </span>
          <button className="btn line small" onClick={() => void reset(site)}>
            Reset
          </button>
        </div>
      ))}
    </>
  );
}

const howToUpdate = (newest: string) =>
  `Electron ${newest} is out. Close this browser, then run these two in the project folder: npm install --save-dev electron@${newest}, and npm run install-app.`;

function About() {
  const [about, setAbout] = useState<{ version: string; engine: string; chrome: string; newest?: string | null } | null>(null);
  const [update, setUpdate] = useState("");
  useEffect(() => void window.browserAPI.about?.().then((found) => {
    setAbout(found);
    // The weekly look may have found one already.
    if (found.newest) setUpdate(howToUpdate(found.newest));
  }), []);

  async function look() {
    setUpdate("Looking...");
    const result = await window.browserAPI.findUpdate?.();
    setUpdate(
      result?.error ??
        (result?.newest
          ? howToUpdate(result.newest)
          : "You have the newest one."),
    );
  }

  if (!about) return null;
  return (
    <>
      <div className="row model">
        <span className="f">
          Version {about.version}, with Electron {about.engine} and Chrome {about.chrome}
        </span>
        <button className="btn line small" onClick={() => void look()}>
          Look for an update
        </button>
      </div>
      {update && <p className="mute" role="status">{update}</p>}
    </>
  );
}

function Voice() {
  const [atStart, setAtStart] = useStored("voice.start", true);
  const [name, setName] = useStored("voice.name", DEFAULT_NAME);
  return (
    <>
      <h2 className="section">Voice</h2>
      <div className="row model">
        <span className="c f">
          <span className="b">Listen when the app opens</span>
          <span className="mute">
            Only if this laptop does the listening, or you already said yes to a company. The microphone goes off
            when you don't talk to it for a while. Click the logo to turn it on or off, and double-click it to chat.
          </span>
        </span>
        <Switch label="Listen when the app opens" on={atStart} onChange={setAtStart} />
      </div>
      <div className="row model">
        <span className="c f">
          <span className="b">Its name</span>
          <span className="mute">
            It only answers when you say this name, so a TV or other people don't set it off. If a company does the
            listening, it still gets the sound for up to 45 seconds, to find the name in it.
          </span>
        </span>
        <input className="field raised" aria-label="Its name" value={name} maxLength={20} onChange={(event) => setName(event.target.value)} />
      </div>
    </>
  );
}

function Messages() {
  const [state, setState] = useState("");
  async function test() {
    setState("Sending...");
    const result = await window.browserAPI.testMessage?.();
    setState(
      result?.error ??
        "Windows took the message. If you didn't see it, open Windows Settings, System, Notifications. Turn off Do not disturb and turn on AI Agent Browser.",
    );
  }
  return (
    <>
      <h2 className="section">Windows messages</h2>
      <div className="row model">
        <span className="f">Get a message when an agent is done or needs you, if you're in another window.</span>
        <button className="btn line small" onClick={() => void test()}>
          Send a test
        </button>
      </div>
      {state && <p className="mute" role="status">{state}</p>}
    </>
  );
}

export function Settings() {
  const [section, setSection] = useState<(typeof sections)[number]>(sections[0]);

  return (
    <div className="cont">
      <h1>Settings</h1>
      <div className="settings">
        <nav className="settings-nav" aria-label="Settings">
          {sections.map((name) => (
            <button
              key={name}
              className={name === section ? "on" : ""}
              aria-current={name === section ? "page" : undefined}
              onClick={() => setSection(name)}
            >
              {name}
            </button>
          ))}
        </nav>

        <div className="settings-body">
          {section === "Models and privacy" && <ModelsAndPrivacy />}
          {section === "Logins" && <Logins />}
          {section === "Browser" && (
            <>
              <h2>What sites can do</h2>
              <p className="lead">
                To allow something, open the site and click the icon next to its address.
              </p>
              <div className="gap16">
                {browserRules.map(([label, value]) => (
                  <div key={label} className="row model">
                    <span className="b f">{label}</span>
                    <span className="mute">{value}</span>
                  </div>
                ))}
              </div>
              <AllowedSites />
              <Voice />
              <Messages />
            </>
          )}
          {section === "Your data" && <YourData />}
          {section === "About" && (
            <>
              <h2>AI Agent Browser</h2>
              <p className="lead">
                Preview version. You can browse, ask about a page, and give an agent small tasks.
              </p>
              <About />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
