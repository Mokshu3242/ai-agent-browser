export type Screen = "tasks" | "agents" | "skills" | "memory" | "library" | "jobs" | "settings" | "example";

export type SitePermission = "downloads" | "camera" | "microphone" | "notifications" | "clipboard";

export type SiteInfo = {
  host: string;
  secure: boolean;
  /** Empty when the site can't be trusted with any. */
  permissions: { id: SitePermission; on: boolean }[];
  cookies: number;
};

export type Rule = "allow" | "ask" | "never";

export type Note = { id: string; text: string; by: "you" | "agent"; site: string; time: string };

export type Skill = {
  id: string;
  name: string;
  when: string;
  steps: string;
  on: boolean;
  by: "app" | "you" | "agent";
};

/** A task that an agent put on the list. */
export type Todo = { id: string; goal: string; time: string; running?: boolean; tries?: number };

/** What the agents know and may do. They can change it too. */
export type Knowledge = {
  notes: Note[];
  skills: Skill[];
  todo: Todo[];
  /** Tasks at a set time. They only read. */
  timed?: TimedTask[];
  /** Agents that are turned off. */
  off: string[];
  /** What the user or an agent set, such as "Navigator/Open public sites". */
  rules: Record<string, Rule>;
};

export type Tab = {
  id: number;
  title: string;
  url: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  /** A site such as claude.ai, where agents stay out. */
  aiChat: boolean;
  /** One of the app's own screens, or null for a web page. */
  screen: Screen | null;
  /** Closed by the user while something was still working on it. */
  background: boolean;
  /** Opened for a task that was on the list. */
  todo: boolean;
  /** An agent works here for a task that was started in another tab. */
  helping: { runId: string; tabId: number } | null;
  /** Not in older versions of the app. */
  bookmarked?: boolean;
  /** Résumés to put into the form on this page, the best one first. Null if it doesn't want one. */
  resumes?: { key: string; label: string }[] | null;
  /** In percent. */
  zoom?: number;
};

export type LoginId = "google" | "github";

export type BrowserState = { activeId: number | null; tabs: Tab[] };
export type PageArea = { x: number; y: number; width: number; height: number };

/** What the page reader returns. All of it was written by the page, so don't trust it. */
export type Observation = {
  title: string;
  url: string;
  readAt: string;
  viewport: { width: number; height: number; scrollY: number; pageHeight: number };
  text: string;
  elements: {
    id: string;
    role: string;
    name: string;
    type: string | null;
    url: string | null;
    filled: boolean | null;
    checked: string | null;
    disabled: boolean;
    box: [x: number, y: number, width: number, height: number];
    inView: boolean;
  }[];
  outline: {
    depth: number;
    role: string;
    name: string;
    level: number | null;
    id: string | null;
  }[];
  screenshot: string | null;
  truncated: { text: boolean; elements: boolean };
};

export type Job = "control" | "read" | "quick" | "look";
export type Model = { name: string; size: number; vision: boolean };
export type Ollama = {
  running: boolean;
  /** The app has just started it, and it doesn't answer yet. */
  starting?: boolean;
  models: Model[];
  /** What each job uses when the user hasn't set a model. */
  picks: Record<Job, string | null>;
};

/** A cloud company the user can add with an API key. */
export type Provider = {
  id: string;
  name: string;
  about: string;
  needsAccount: boolean;
  /** The last characters of the saved key. Null if there is none. */
  keyEnd: string | null;
  signedIn: boolean;
  canSignIn: boolean;
};
/** A model on Hugging Face. */
export type FoundModel = { id: string; downloads: number };

export type ModelVersions = {
  versions: { tag: string; size: number; fits: boolean }[];
  best: string | null;
  vision: boolean;
};

export type Download = {
  name: string;
  state: "working" | "done" | "stopped" | "failed";
  done: number;
  total: number;
  error: string;
};

export type CloudModel = { ref: string; label: string; vision: boolean; free: boolean };

/** `approved` holds the providers the user said yes to. The others get asked about first. */
export type Privacy = { cloudOn: boolean; approved: string[] };

/** The provider is null for a model on this laptop. */
export type UsedModel = { model: string; provider: string | null };

export type AnswerEvent = { runId: string } & (
  | { type: "approval"; providers: { id: string; name: string }[] }
  | {
      type: "plan";
      control: UsedModel;
      steps: ({ job: Job; task: string } & UsedModel)[];
    }
  | { type: "step"; index: number; state: "working" | "done" }
  | { type: "text"; text: string }
  /** A model failed, so the next one starts this job again. */
  | ({ type: "switch"; job: Job | "control"; from: string } & UsedModel)
);

/** An action the user has to say yes or no to. */
export type ActionCard = {
  title: string;
  /** Why the app is asking. */
  why: string;
  /** What the model says it wants this for. */
  reason: string;
  url: string | null;
  fields: { label: string; value: string }[];
  /** It can't be undone or costs money, so a yes that was only heard isn't enough. */
  serious?: boolean;
};

/** Something the app says by itself. The ideas are things to say back. */
export type Tip = { text: string; ideas: string[] };
/** What came of a plain request. `ask` is there when it needs a yes first. */
export type Command = { say: string; ideas?: string[]; ask?: { command: string; with: string; serious: boolean } };

/** `lines` has every way that each thing was put. `github` are the ones that came from there. */
export type DatabaseEntry = { id: string; name: string; section: string; dates: string; at: string; link: string; lines: string[][]; github: string[] };
export type GitHubProject = { url: string; name: string; about: string; language: string; entry: string };
/** What a project on GitHub says about itself, for the user to pick from. */
export type ProjectLines = { id: string; name: string; link: string; lines: string[]; note: string };
export type JobStage = "saved" | "filled" | "applied" | "interview" | "offer" | "closed";
export type FoundJob = {
  id: string;
  title: string;
  company: string;
  place: string;
  url: string;
  text: string;
  pay: string;
  time: number;
  /** The job board, which has to be named. */
  from: string;
  /** The key of where it comes from, see JobSource. */
  source: string;
  facts: {
    mode: JobMode | "";
    kind: JobKind | "";
    level: JobLevel | "";
    /** The least years of experience, or null if it doesn't say. */
    years: number | null;
    pay: { min: number; max: number; currency: string } | null;
    visa: "yes" | "no" | "";
    clearance: boolean;
    /** Only for US citizens or green card holders. */
    citizens: boolean;
    /** A green card isn't enough. */
    citizenOnly?: boolean;
    opt?: "yes" | "no" | "";
    verify?: boolean;
    /** It asks for a PhD. */
    phd: boolean;
    /** It says that new graduates can apply. */
    newGrad: boolean;
    agency: boolean;
  };
  /** Everywhere this same job was found. The first is the one in `source`, `from` and `url`. */
  seen: { source: string; id: string; url: string; from: string }[];
  /** Remote, but closed to the country the user named. */
  far?: boolean;
  /** It wasn't there at the look before. */
  isNew?: boolean;
  points: number;
  /** The reasons for the points. What speaks against the job comes first. */
  why: string[];
  /** The part of `why` that speaks against the job. Not there for a job from an earlier version. */
  against?: string[];
  /** Only for the job that is open: what it names, and whether any résumé or note does too. */
  keywords?: { matched: string[]; gaps: string[] };
  /** Only for the job that is open. */
  details?: JobDetails;
  /** Nobody can apply anymore. */
  isGone?: boolean;
  /** What a model on this laptop thinks after reading it. */
  closer?: { fit: number; good: string; missing: string };
};
/** One thing that is different in the résumé for a job. */
export type ResumeChange = { kind: "line" | "own" | "job" | "project" | "order" | "skills"; id: string; where: string; before: string; after: string; /** Lines that made room for a new job. */ out?: { where: string; text: string }[] };
export type JobResume = {
  /** The résumé it was made from. */
  from: string;
  name: string;
  because: string[];
  /** How well it fits now, and how well the one it was made from did. */
  fit: number;
  was: number;
  /** What the job names and this résumé has. */
  matched: string[];
  /** What the job names and none of the résumés or notes have. */
  gaps: string[];
  tex: string;
  changes: ResumeChange[];
  refused: { id: string; text: string; why: string }[];
  pages: number;
  /** The first sheet as a picture, or "". */
  picture: string;
  hasPdf: boolean;
  /** Nothing was changed in it. */
  isOwn: boolean;
  at: number;
  note: string;
};
export type Resume = { id: string; name: string; text: string; tex: string; hasPdf: boolean; addedAt: number };
export type AboutField = { id: string; group: "you" | "links" | "work" | "study" | "own"; label: string; options?: string[] };
export type SavedAnswer = { key: string; question: string; answer: string; company: string };
export type TrackedJob = FoundJob & {
  resume?: JobResume;
  stage: JobStage;
  since: number;
  /** The company took it off its list, so nobody can apply anymore. */
  isGone?: boolean;
  letter?: string;
  tips?: string[];
  /** Numbers in the letter that aren't in the résumé. */
  check?: string[];
};
export type JobMode = "remote" | "hybrid" | "office";
export type JobKind = "full" | "part" | "contract" | "intern";
export type JobLevel = "intern" | "entry" | "mid" | "senior" | "lead";
export type JobFilters = {
  words: string;
  sort: "fit" | "new" | "pay";
  /** Days, or 0 for any time. */
  posted: number;
  modes: JobMode[];
  levels: JobLevel[];
  kinds: JobKind[];
  /** Dollars a year at least, or 0. */
  pay: number;
  /** Years of experience at most, or 0. */
  years: number;
  visa: "any" | "not-no" | "yes";
  fit: number;
  /** Keys of sources. Empty means all. */
  from: string[];
  /** Hidden companies, by name. */
  companies: string[];
  sure: boolean;
  hideFar: boolean;
  hideAgencies: boolean;
  hideClearance: boolean;
  onlyNew: boolean;
  /** "only" keeps the ones for US citizens, "not-only" hides those, "not-need" also the ones that take a green card. */
  citizen: "any" | "not-only" | "not-need" | "only";
  opt: "any" | "not-no" | "yes";
  /** The highest degree that a job may ask for. */
  degree: "" | "none" | "bachelor" | "master";
  onlyVerify: boolean;
  onlyMoving: boolean;
  hideTravel: boolean;
  hideLanguage: boolean;
  /** Hides jobs in other countries, and for someone who needs a visa the ones that take nobody who does. */
  forMe: boolean;
};
type Said<T> = { value: T; quote: string };
/** What the posting says, each with its own sentence. */
export type JobDetails = {
  citizen: string;
  verify: string;
  opt: Said<string>;
  degree: Said<string>;
  language: Said<string>;
  travel: Said<number | null>;
  moving: Said<string>;
  deadline: Said<string>;
  start: Said<string>;
};
/** Where they look, and whether they need a visa there. "ask" means they haven't said. */
export type Situation = { visa: "needs" | "free" | "ask"; why: string; country: string; city: string; hidden: number };
export type JobSource = {
  key: string;
  name: string;
  site: string;
  about: string;
  /** "list" is one that people keep on GitHub, "own" one that the user added by its address. */
  group: "list" | "remote" | "board" | "own" | "company";
  isCompany: boolean;
  on: boolean;
  found: number;
  askedAt: number;
  problem: string;
};
export type JobsData = {
  /** A job the user asked for in the chat, or "" for the list. Said once. */
  show?: string | null;
  resumes: Resume[];
  /** By the id of the field, and "notes" for anything else. */
  person: Record<string, string>;
  /** The common questions of job forms, in order. */
  fields: AboutField[];
  /** What forms asked before, with what the user said. */
  answers: SavedAnswer[];
  /** All work and skills, from the résumés and from what the user added, each thing once with every way it was put. */
  library: { entries: DatabaseEntry[]; skills: string[] };
  wishes: { titles: string; places: string; remote: boolean; skip: string; daily: boolean; status: "" | "international" | "local" };
  companies: string[];
  /** Only what passes the filters. */
  found: FoundJob[];
  situation: Situation;
  /** How far it is with opening the postings, or null. */
  reading: { done: number; all: number } | null;
  /** The search on Google, and what came out of it. */
  search: { busy: boolean; say: string };
  /** How many there are without the filters. */
  all: number;
  filters: JobFilters;
  sources: JobSource[];
  tracked: TrackedJob[];
  lookedAt: number;
  /** What it is busy with, or "". */
  working: string;
  /** The résumé that is being made now, and since when. */
  making: { id: string; step: "pick" | "reword" | "print"; at: number } | null;
  problems: string[];
};

type TeamSentence = { text: string; /** Places in `sources`, from 1. */ sources: number[] };
/** The answer of a team, checked against what it found. */
export type TeamReport = {
  names: string[];
  direct: (TeamSentence & { isChecked: boolean }) | null;
  /** One cell for each name. Null when nothing was found. */
  rows: { point: string; cells: (TeamSentence | null)[] }[];
  points: TeamSentence[];
  unsure: string[];
  /** From the model itself. Nobody checked it. */
  general: string[];
  sources: { url: string; site: string; title: string }[];
};

/** What a team of agents shares while it finds something out. Nobody leads it. */
export type TeamBoard = {
  /** What happens right now, in words. */
  now: string;
  report: TeamReport | null;
  members: { id: string; role: string; state: "in" | "out"; doing: string; why: string; model: string; provider: string | null }[];
  parts: { id: string; text: string; state: "open" | "claimed" | "done" | "missing"; by: string | null }[];
  findings: { id: string; part: string; text: string; quote: string; url: string; title: string; by: string; doubts: { by: string; why: string }[] }[];
  notes: { by: string; text: string }[];
};

export type TaskEvent = { runId: string } & (
  /** Null when one agent goes on alone. */
  | { type: "team"; board: TeamBoard | null }
  | { type: "approval"; providers: { id: string; name: string }[] }
  | { type: "action-approval"; card: ActionCard }
  | ({ type: "model" } & UsedModel)
  | { type: "thinking"; about?: string }
  /** What it is going to do. Comes again when it moves on or changes its mind. */
  | { type: "plan"; thought: string; parts: string[]; now: number }
  /** It wants to know something. Empty once that is over. */
  | { type: "question"; text: string; choices?: string[] }
  /** What the user may want next. */
  | { type: "ideas"; ideas: string[] }
  | { type: "talk-text"; text: string }
  | ({ type: "talk-model" } & UsedModel)
  /** The provider is busy, and the agent tries again after this. */
  | { type: "waiting"; provider: string; seconds: number }
  /** The user works in the page, so the agent waits. */
  | { type: "paused" }
  /** The user took over, until they give the page back. */
  | { type: "taken" }
  /** The user told the agent something more. */
  | { type: "said"; text: string }
  | { type: "step"; title: string; why: string; site: string }
  | { type: "result"; ok: boolean; result: string }
);

export type SavedPage = { url: string; title: string; time: number };
export type Library = { bookmarks: SavedPage[]; history: SavedPage[] };
export type PageFile = {
  id: number;
  name: string;
  state: "working" | "paused" | "done" | "stopped" | "failed";
  done: number;
  total: number;
  from: string;
};

export type WatchedPage = {
  id: string;
  url: string;
  every: "hour" | "day";
  /** Zero before the first look. */
  checked: number;
  changed: number;
  news: string[];
  problem: string;
};
export type DataItem = {
  id: "history" | "bookmarks" | "tasks" | "notes" | "skills" | "jobs" | "cookies" | "cache";
  amount: number;
  isSize?: boolean;
};

export type TimedTask = { id: string; goal: string; time: string; days: "daily" | "weekdays" };

export type PastTask = {
  id: string;
  goal: string;
  time: string;
  end: string;
  answer?: string;
  steps: {
    time: string;
    action: string;
    target: string;
    site: string;
    verdict: Rule;
    approved: boolean | null;
    result: string;
  }[];
};

declare global {
  interface Window {
    browserAPI: {
      getState: () => Promise<BrowserState>;
      onState: (callback: (state: BrowserState) => void) => () => void;
      onNotice: (callback: (message: string) => void) => () => void;
      /** Not in older versions of the app. */
      testMessage?: () => Promise<{ error?: string }>;
      removeTask?: (id: string) => Promise<void>;
      listWatched?: () => Promise<WatchedPage[]>;
      addWatched?: (page: { url: string; every: string }) => Promise<{ error?: string }>;
      removeWatched?: (id: string) => Promise<void>;
      onWatched?: (callback: (pages: WatchedPage[]) => void) => () => void;
      listData?: () => Promise<DataItem[]>;
      clearData?: (id: DataItem["id"]) => Promise<void>;
      about?: () => Promise<{ version: string; engine: string; chrome: string; newest?: string | null }>;
      findUpdate?: () => Promise<{ newest?: string | null; error?: string }>;
      findInPage?: (text: string, how?: { back?: boolean; again?: boolean }) => Promise<void>;
      stopFind?: () => Promise<void>;
      /** The user pressed Ctrl and F. */
      onFind?: (callback: (tabId: number) => void) => () => void;
      onFound?: (callback: (found: { tabId: number; current: number; total: number }) => void) => () => void;
      zoom?: (by: -1 | 0 | 1) => Promise<void>;
      printPage?: () => Promise<void>;
      toggleBookmark?: () => Promise<void>;
      findPages?: (words: string, most?: number) => Promise<Library>;
      removePage?: (kind: keyof Library, url: string) => Promise<void>;
      clearHistory?: () => Promise<void>;
      openInTab?: (url: string) => Promise<void>;
      onLibrary?: (callback: () => void) => () => void;
      listFiles?: () => Promise<PageFile[]>;
      stopFile?: (id: number) => Promise<void>;
      showFile?: (id: number) => Promise<void>;
      onFiles?: (callback: (files: PageFile[]) => void) => () => void;
      navigate: (url: string) => Promise<void>;
      back: () => Promise<void>;
      forward: () => Promise<void>;
      reload: () => Promise<void>;
      stop: () => Promise<void>;
      listLogins: () => Promise<{ id: LoginId; signedIn: boolean }[]>;
      signInTo: (id: LoginId) => Promise<void>;
      signOutOf: (id: LoginId) => Promise<void>;
      openScreen: (screen: Screen) => Promise<void>;
      /** Goes back to the last web page. */
      openPage: () => Promise<void>;
      /** Closes a tab for good, and stops the work in it. */
      removeTab: (id: number) => Promise<void>;
      /** About the page in front. Null when no page is open. */
      getSiteInfo: () => Promise<SiteInfo | null>;
      setSitePermission: (id: SitePermission, on: boolean) => Promise<void>;
      /** Deletes the cookies and saved data of the page in front, and reloads it. */
      clearSiteData: () => Promise<void>;
      listSites: () => Promise<{ site: string; allowed: SitePermission[] }[]>;
      resetSite: (site: string) => Promise<void>;
      openShortcut: (id: "claude" | "chatgpt") => Promise<void>;
      newTab: () => Promise<void>;
      selectTab: (id: number) => Promise<void>;
      closeTab: (id: number) => Promise<void>;
      setPageArea: (area: PageArea | null) => Promise<void>;
      observePage: () => Promise<Observation | { error: string }>;
      askPage: (input: {
        runId: string;
        question: string;
        history: { question: string; answer: string }[];
        choices: Partial<Record<Job, string>>;
        privacy: Privacy;
      }) => Promise<
        { answer: string; shortened: boolean } | { stopped: true } | { error: string }
      >;
      decide: (runId: string, allowed: boolean) => Promise<void>;
      startTask: (input: {
        tabId: number;
        runId: string;
        goal: string;
        /** What the app said just before, in the conversation. */
        context?: string;
        choices: Partial<Record<Job, string>>;
        privacy: Privacy;
        settings: {
          onlyNamedSites: boolean;
          askEveryTime: boolean;
          /** Whether a few agents may work together on research. */
          team?: boolean;
        };
      }) => Promise<{ answer: string; isPartial?: boolean; /** The short part to read out. */ spoken?: string } | { stopped: true } | { error: string }>;
      /** Tells a working agent something more. */
      sayToAgent: (runId: string, text: string) => Promise<void>;
      /** One turn of the conversation. The words come as "talk-text" while it thinks. */
      talk: (input: {
        tabId: number;
        runId: string;
        words: string;
        history: { from: "you" | "it"; text: string }[];
        /** What the agent is doing now. */
        work: string;
        choices: Partial<Record<Job, string>>;
        privacy: Privacy;
      }) => Promise<{ say: string; do: "nothing" | "task" | "tell" | "stop"; ideas?: string[]; ask?: Command["ask"] } | { stopped: true } | { error: string }>;
      command: (input: { words: string; busy: boolean; sure?: Command["ask"] }) => Promise<Command | { error: string } | null>;
      brief: () => Promise<Tip>;
      onTip: (callback: (tip: Tip) => void) => () => void;
      /** Starts a task in a new tab, from one of the app's own screens. */
      startInTab: (input: { goal: string; context: string }) => Promise<boolean>;
      /** The user asked for words on the page. */
      onFindWords: (callback: (target: { tabId: number; words: string }) => void) => () => void;
      /** Only the job with this id comes with its whole text, code and picture. */
      getJobs: (openId?: string) => Promise<JobsData>;
      onJobs: (callback: () => void) => () => void;
      /** Adds a résumé, as words or as LaTeX code. */
      setResume: (text: string, name?: string) => Promise<{ error?: string }>;
      copyText: (text: string) => Promise<void>;
      savePdf: (id: string) => Promise<{ error?: string }>;
      pickResume: () => Promise<{ error?: string }>;
      doJobs: (name: string, ...input: unknown[]) => Promise<{ error?: string; done?: unknown }>;
      /** Puts a résumé into the form on the page. `host` is the site that the user saw then. */
      savePageJob: (tabId: number) => Promise<{ done?: string; error?: string }>;
      attachResume: (tabId: number, key: string, host: string) => Promise<{ done?: string; error?: string }>;
      noAttach: (tabId: number) => Promise<void>;
      warmModels: (choices: Partial<Record<Job, string>>) => Promise<void>;
      /** Who would turn speech into text. Null without a key for one. */
      whoHears: () => Promise<{ id: string; name: string; isLocal?: boolean } | null>;
      /** The user works in the page themselves until they give it back. */
      takeOver: (runId: string, on: boolean) => Promise<{ error?: string }>;
      /** The user pressed Ctrl and L. */
      onFocusAddress: (callback: (tabId: number) => void) => () => void;
      hear: (providerId: string, wav: Uint8Array, privacy: Privacy) => Promise<{ text: string } | { error: string }>;
      /** The user pressed Ctrl and Space, or Ctrl, Shift and Space to talk. */
      onTellAgent: (callback: (target: { tabId: number; byVoice: boolean; chat: boolean }) => void) => () => void;
      /** Opens the conversation in the front tab. */
      openTalk: (byVoice: boolean) => Promise<void>;
      /** An agent picked a model for a job. */
      onChooseModel: (callback: (choice: { job: Job; model: string }) => void) => () => void;
      onTask: (callback: (event: TaskEvent) => void) => () => void;
      /** Keeps a copy of the UI's settings for when the UI moves to another address. */
      saveSettingsCopy: (settings: Record<string, string>) => Promise<void>;
      getSettingsCopy: () => Promise<Record<string, string>>;
      getKnowledge: () => Promise<Knowledge>;
      onKnowledge: (callback: (knowledge: Knowledge) => void) => () => void;
      importKnowledge: (old: { off?: unknown; rules?: unknown; skillsOn?: unknown }) => Promise<void>;
      addNote: (text: string) => Promise<{ added: boolean } | { error: string }>;
      removeNote: (id: string) => Promise<void>;
      saveSkill: (skill: Pick<Skill, "name" | "when" | "steps">) => Promise<{ saved: true } | { error: string }>;
      setSkill: (id: string, on: boolean) => Promise<void>;
      removeSkill: (id: string) => Promise<void>;
      setAgent: (name: string, on: boolean) => Promise<void>;
      setRule: (key: string, value: Rule) => Promise<void>;
      startTodo: (id: string) => Promise<void>;
      removeTodo: (id: string) => Promise<void>;
      /** The task this tab was opened for. Only answers once. */
      addTimed: (task: Pick<TimedTask, "goal" | "time" | "days">) => Promise<{ error?: string }>;
      removeTimed: (id: string) => Promise<void>;
      takeTodo: (tabId: number) => Promise<{ goal: string; context: string } | null>;
      listTasks: () => Promise<PastTask[]>;
      clearTasks: () => Promise<void>;
      stopAnswer: (runId: string) => Promise<void>;
      onAnswer: (callback: (event: AnswerEvent) => void) => () => void;
      listModels: () => Promise<Ollama>;
      listProviders: () => Promise<Provider[]>;
      listProviderModels: (id: string) => Promise<{ models: CloudModel[] } | { error: string }>;
      saveKey: (
        id: string,
        input: { key: string; account: string },
      ) => Promise<{ saved: true } | { error: string }>;
      removeKey: (id: string) => Promise<void>;
      signIn: () => Promise<{ saved: true } | { stopped: true } | { error: string }>;
      stopSignIn: () => Promise<void>;
      onSignInCode: (callback: (code: string) => void) => () => void;
      searchModels: (words: string) => Promise<{ found: FoundModel[] } | { error: string }>;
      listVersions: (id: string) => Promise<ModelVersions | { error: string }>;
      startDownload: (id: string, tag: string) => Promise<{ error?: string }>;
      /** The model that suits this app best on a laptop like this. */
      bestModel?: () => Promise<{ name: string; size: number }>;
      addBestModel?: () => Promise<{ error?: string }>;
      stopDownload: () => Promise<void>;
      getDownload: () => Promise<Download | null>;
      onDownload: (callback: (download: Download) => void) => () => void;
      openKeyPage: (id: string) => Promise<void>;
    };
  }
}
