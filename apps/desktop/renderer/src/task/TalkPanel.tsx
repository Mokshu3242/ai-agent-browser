import { useCallback, useEffect, useRef, useState } from "react";
import type { Privacy } from "../api";
import { Icon } from "../icons";
import { useVoiceApproval, type Choices } from "../jobs";
import { CloudApproval } from "../screens/CloudApproval";
import { addTurn, attention, changeTalk, goalFrom, heardNow, hintFrom, mayHear, nameNow, quietMs, readTalk, readYesNo, setVoice, showResult, useTalk } from "../talk";
import { createSpeaker, isUserTalking, useSpeaking, useVoice } from "../voice";
import { ActionApproval, PlanView, QuestionView, StepRow } from "./TaskView";
import type { Task, TaskActions } from "./useTask";

const STOP = /^(please )?(stop|cancel|stop it|stop the task|never ?mind)[.!]?$/i;
/** Whisper hears these in silence. */
const NOISE = /^(thank you|thanks for watching|you|bye|\.+)[.!]?$/i;
/**
 * With nobody talking to it for this long, the microphone goes off. A company would
 * hear the whole room, so then it is short.
 */
const SLEEP_MS = 45_000;
const SLEEP_HERE_MS = 600_000;
const HERE = "laptop";
const NEWS_MS = 10_000;
/** A yes that comes sooner was meant for something else. */
const READ_MS = 2_500;
const TYPE_IT = "This one is serious, so please press the button or type yes.";
const HOW_IS_IT = /^(what are you doing|how is it going|how's it going|where are you|what's happening|what is happening)\b/i;
/** These need an answer. Anything else during a task changes the task. */
const NEEDS_ANSWER = /\?\s*$|^(what|how|why|who|where|when|which|is|are|do|does|did|can|could|have|hi|hello|hey|thanks|thank you|ok|okay|nice|good|great|cool)\b/i;

/** Where the agent is right now, in one or two sentences. */
function progress({ plan, steps, thinking }: Task) {
  const now = steps.findLast(({ state }) => state !== "said");
  return [
    plan ? `I'm at part ${plan.now} of ${plan.parts.length}: ${plan.parts[plan.now - 1]}.` : "",
    now ? `${now.state === "working" ? "Right now" : "My last step"}: ${now.title}.` : `${thinking || "I'm reading the page"}.`,
  ].filter(Boolean).join(" ");
}

/** A short text about what the agent is doing, for "how is it going?". */
function describe(task: Task | null) {
  if (task?.state !== "working") return "";
  const steps = task.steps.slice(-4).map(({ title, state, result }) => `- ${title}: ${state === "working" ? "now" : result}`);
  return [`Task: ${task.goal}`, ...steps].join("\n").slice(0, 600);
}

/** A conversation with the browser. It answers, and starts tasks when the user wants something done. */
export function TalkPanel(props: {
  tabId: number;
  task: Task | null;
  actions: TaskActions;
  choices: Choices;
  privacy: Privacy;
  onApprove: (ids: string[]) => void;
  footer: string;
  hasPage: boolean;
  /** Whether the user sees this panel. */
  shown: boolean;
  /** Whether the voice belongs here. Only one panel at a time has this. */
  front: boolean;
  /** Called when the user has to see this panel. */
  onOpen: () => void;
  /** Called when the rest of an answer is only on the screen. */
  onLongAnswer?: () => void;
}) {
  const { task, actions, privacy, shown, front, onOpen } = props;
  const { turns, handsFree, hello, ideas: tips, ask: waiting } = useTalk();
  // With the voice on, the conversation goes on while the panel is closed.
  const live = shown || (front && handsFree);
  const isLive = useRef(live);
  useEffect(() => {
    isLive.current = live;
  }, [live]);
  const [words, setWords] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [approval, setApproval] = useState<{ id: string; name: string }[] | null>(null);
  const [asking, setAsking] = useState<{ id: string; name: string } | null>(null);
  const [voiceOk, setVoiceOk] = useVoiceApproval();
  const [who, setWho] = useState<string | null>(null);
  const runId = useRef("");
  const speaker = useRef<ReturnType<typeof createSpeaker> | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const isShown = () => box.current !== null && box.current.offsetParent !== null;
  const speaking = useSpeaking();
  const working = task?.state === "working";
  /** When the card with the question came up. */
  const cardAt = useRef(0);
  const card = task?.card ?? null;
  useEffect(() => {
    cardAt.current = Date.now();
  }, [card]);

  /** When it began to listen for what it heard last. */
  const listenedAt = useRef(0);
  /** Whether the last thing it heard was for it, or it asked for something. */
  const inTalk = useRef(false);
  const latest = useRef({ hear: (_text: string) => {} });
  const { state, problem, setProblem, listen, finish, cancel } = useVoice(
    useCallback((text: string) => latest.current.hear(text), []),
    useCallback(() => isLive.current, []),
  );

  function speak(text: string) {
    if (!readTalk().handsFree) return;
    // It doesn't talk over the user.
    if (isUserTalking()) return void setTimeout(() => speak(text), 300);
    speaker.current = createSpeaker();
    speaker.current.add(`${text} `);
    speaker.current.finish();
  }

  function tell(result: Awaited<ReturnType<typeof window.browserAPI.command>>) {
    if (!result) return;
    showResult(result);
    speak("error" in result ? result.error : result.say);
  }

  function reply(text: string) {
    addTurn({ from: "it", text });
    speak(text);
  }

  /** Yes, no or something else to a card. Returns whether that was all. */
  function answerCard(said: string, byVoice: boolean) {
    if (!task?.card && !task?.approval) return false;
    const yes = readYesNo(said);
    const isEarly = byVoice && Date.now() - cardAt.current < READ_MS;
    if (yes === true && byVoice && (task.approval || task.card?.serious)) reply(TYPE_IT);
    else if (yes === true && isEarly) reply("That was quick. Do you mean yes to this?");
    else if (yes !== null) {
      actions.decide(yes);
      reply(yes ? "OK, I do it." : "OK, I leave it.");
    } else if (task.approval) reply("Please say no, or press or type yes.");
    else if (/\?\s*$/.test(said)) return false;
    else {
      // It hears this first, so it knows what to do after the no.
      actions.say(said.slice(0, 500));
      actions.decide(false);
      reply("OK, I change that.");
    }
    return true;
  }

  async function send(text: string, { byVoice = false } = {}) {
    const said = text.trim().slice(0, 1000);
    if (!said) return;
    speaker.current?.stop();
    if (runId.current) void window.browserAPI.stopAnswer(runId.current);
    // The card with the question goes away, so it moves into the conversation.
    if (working && task.question) addTurn({ from: "it", text: task.question });
    addTurn({ from: "you", text: said });
    // These don't need a model.
    changeTalk(() => ({ ideas: [] }));
    if (working && STOP.test(said)) return actions.stop();
    const { ask } = readTalk();
    if (ask) {
      const yes = readYesNo(said);
      if (yes && byVoice && ask.serious) return reply(TYPE_IT);
      changeTalk(() => ({ ask: null }));
      if (yes === false) return reply("OK, I leave it.");
      if (yes) return tell(await window.browserAPI.command({ words: said, busy: working, sure: ask }));
    }
    if (working && answerCard(said, byVoice)) return;
    if (working && task.question) return actions.say(said);
    if (working && HOW_IS_IT.test(said)) return reply(progress(task));
    // "Close this tab" needs no thinking.
    const done = await window.browserAPI.command({ words: said, busy: working });
    if (done) return tell(done);
    if (working && !NEEDS_ANSWER.test(said)) {
      actions.say(said.slice(0, 500));
      return reply("Got it.");
    }

    const id = crypto.randomUUID();
    runId.current = id;
    speaker.current = readTalk().handsFree ? createSpeaker() : null;
    setAnswer("");
    const result = await window.browserAPI.talk({
      tabId: props.tabId,
      runId: id,
      words: said,
      history: readTalk().turns.slice(-9, -1),
      work: describe(task),
      choices: props.choices,
      privacy,
    });
    if (runId.current !== id) return;
    runId.current = "";
    setAnswer(null);
    setApproval(null);
    if ("stopped" in result) return;
    if ("error" in result) {
      addTurn({ from: "it", text: result.error });
      return speak(result.error);
    }
    speaker.current?.finish();
    showResult(result);
    if (result.do === "stop") actions.stop();
    if (result.do === "tell") actions.say(said.slice(0, 500));
    if (result.do === "task") {
      const all = readTalk().turns.slice(0, -1);
      void actions.start(goalFrom(all, said), { context: hintFrom(readTalk().turns) });
    }
  }

  // What was heard goes to the newest version of this panel.
  useEffect(() => {
    latest.current.hear = (text) => {
      if (NOISE.test(text.trim()) && !task?.question) return;
      const said = attention.take(text, nameNow(), listenedAt.current);
      inTalk.current = said !== null;
      if (said === null) return;
      heardNow();
      if (!said) return reply("Yes?");
      void send(said, { byVoice: true });
    };
  });

  useEffect(
    () =>
      window.browserAPI.onTask((event) => {
        if (event.runId !== runId.current || !runId.current) return;
        if (event.type === "approval") setApproval(event.providers);
        if (event.type === "talk-model") {
          // Another model starts the answer again.
          setAnswer("");
          if (speaker.current) {
            speaker.current.stop();
            speaker.current = createSpeaker();
          }
        }
        if (event.type === "talk-text") {
          setAnswer((current) => (current ?? "") + event.text);
          speaker.current?.add(event.text);
        }
      }),
    [],
  );
  useEffect(
    () => () => {
      if (runId.current) void window.browserAPI.stopAnswer(runId.current);
    },
    [],
  );

  // The agent tells what it needs, and how it went.
  const [told, setTold] = useState({ goal: "", state: "", need: "" });
  const details = card?.fields.slice(0, 3).map(({ label, value }) => `${label}: ${value.slice(0, 60)}`).join(". ");
  const need = task?.question || (task?.card ? `I need your OK. ${task.card.title} ${details}`.trim() : task?.approval ? "I need your OK on the screen." : "");
  const now = { goal: task?.goal ?? "", state: task?.state ?? "", need };
  if (told.goal !== now.goal || told.state !== now.state || told.need !== now.need) setTold(now);
  const before = useRef(now);
  useEffect(() => {
    const last = before.current;
    before.current = told;
    if (!live || !task) return;
    if (told.need && told.need !== last.need) {
      inTalk.current = true;
      attention.start();
      speak(told.need);
    }
    if (last.state === "working" && told.state !== "working") {
      // A team's answer has a table and sources. In the chat its conclusion is enough.
      const conclusion = task.team?.report?.direct?.text;
      const text = (conclusion && `${conclusion} The table and the sources are in its tab.`) || task.answer || task.error || "I stopped.";
      addTurn({ from: "it", text });
      const isLong = text.length > 350;
      speak(isLong ? `${text.slice(0, 350).replace(/\s+\S*$/, "")}. The rest is on the screen.` : text);
      if (isLong && !shown) props.onLongAnswer?.();
    }
    // Only when one of these changes.
  }, [told]); // eslint-disable-line react-hooks/exhaustive-deps

  const thought = task?.plan?.thought ?? "";
  useEffect(() => {
    if (thought && working && live) speak(thought);
    // Once for each plan.
  }, [thought]); // eslint-disable-line react-hooks/exhaustive-deps

  // During a long task it says now and then what it is doing.
  const step = task?.steps.findLast(({ state: at }) => at === "working")?.why ?? "";
  const news = useRef("");
  useEffect(() => {
    news.current = step;
  }, [step]);
  useEffect(() => {
    if (!working || !handsFree || !live) return;
    const timer = setInterval(() => {
      if (!speechSynthesis.speaking && !isUserTalking() && news.current) speak(news.current);
      news.current = "";
    }, NEWS_MS);
    return () => clearInterval(timer);
  }, [working, handsFree, live]);

  // It listens again by itself, but never while it talks, or it would hear itself.
  const isBusy = answer !== null || speaking || state !== "off";
  useEffect(() => {
    if (!handsFree || !who || !live || isBusy) return;
    const timer = setInterval(() => {
      if (speechSynthesis.speaking || speechSynthesis.pending) return;
      if ((!working || need) && quietMs() > (who === HERE ? SLEEP_HERE_MS : SLEEP_MS)) return setVoice(false);
      listenedAt.current = Date.now();
      void listen(who, { cloudOn: privacy.cloudOn, approved: voiceOk }, { inTalk: true });
    }, 300);
    return () => clearInterval(timer);
  }, [handsFree, who, live, isBusy, working, need, listen, privacy.cloudOn, voiceOk]);
  // The quiet time starts when it stops talking or working.
  const isAnswering = answer !== null;
  useEffect(() => {
    if (!handsFree || !live) return;
    heardNow();
    // For a moment the user can go on without its name.
    if (inTalk.current && !speaking && !isAnswering) attention.open();
  }, [speaking, isAnswering, working]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!handsFree) speaker.current?.stop();
  }, [handsFree]);
  const needsUser = problem !== "" || approval !== null || waiting != null;
  useEffect(() => {
    if (needsUser && live && !shown) onOpen();
    // Once for each time. The user may close it again.
  }, [needsUser]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // Without a microphone it can't go on by itself.
    if (problem) setVoice(false);
  }, [problem]);

  function begin(id: string) {
    setWho(id);
    setProblem("");
    setVoice(true);
  }
  async function press() {
    if (handsFree && speaking) return speaker.current?.stop();
    if (handsFree) {
      setVoice(false);
      speaker.current?.stop();
      return cancel();
    }
    const found = await window.browserAPI.whoHears();
    if (!isShown()) return;
    if (mayHear(found)) return begin(found.id);
    if (!privacy.cloudOn) return setProblem("You use only this laptop. To talk by voice, add a model that can hear in Ollama, such as gemma4:e2b. You can always type here.");
    if (!found) return setProblem("To talk by voice, add a Groq or Cloudflare key in Settings. You can always type here.");
    setAsking(found);
  }
  // Another tab of the conversation may have found out who listens.
  useEffect(() => {
    if (!handsFree || who || !live) return;
    let current = true;
    void window.browserAPI.whoHears().then((found) => {
      if (!current) return;
      if (mayHear(found)) setWho(found.id);
      else setProblem("Nothing can turn your voice into text right now. Press the microphone to see why.");
    });
    return () => {
      current = false;
    };
  }, [handsFree, who, live, setProblem]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [turns, answer, told, approval, task?.steps, task?.plan, shown]);

  // The ideas come from a model, so they only fill in the box.
  const ideas = working || answer !== null ? [] : tips.length > 0 ? [] : (task?.ideas ?? []);
  const quick = tips.length > 0 && answer === null
    ? tips
    : working
    ? ["What are you doing?", ...(need ? [] : ["Try another way"])]
    : answer !== null || ideas.length > 0
      ? []
      : props.hasPage
        ? ["Sum up this page", "What matters most here?"]
        : ["What can you do?"];

  const mood = !handsFree
    ? "Talk with me"
    : speaking
      ? "Cut in"
      : state === "listening"
        ? `Say ${nameNow()}`
        : answer !== null || state === "writing"
          ? "Thinking"
          : "One moment";
  return (
    <>
      <div className="turns" aria-live="polite" ref={box}>
        {turns.length === 0 && (
          <>
          {hello && <p className="bubble">{hello}</p>}
          <p className="mute">
            Hi! Talk or type, and I answer. Ask me anything, think out loud with me, or tell me what to do. I can see the
            page you have open, and I ask before anything is sent. You can also say things like "close this tab", "open YouTube" or "find jobs".
          </p>
          </>
        )}
        {turns.map(({ from, text }, index) => (
          <p key={index} className={from === "you" ? "bubble you" : "bubble"}>
            {text}
          </p>
        ))}
        {answer !== null && !approval && <p className="bubble">{answer || "Thinking..."}</p>}
        {approval && (
          <CloudApproval
            names={approval.map(({ name }) => name)}
            onDecide={(allowed) => {
              if (allowed) props.onApprove(approval.map(({ id }) => id));
              setApproval(null);
              void window.browserAPI.decide(runId.current, allowed);
            }}
          />
        )}
        {working && !need && (
          <div className="live">
            {task.plan && <PlanView plan={task.plan} done={false} />}
            {task.steps.slice(-3).map((step, index) => (
              <StepRow key={task.steps.length + index} step={step} stopped={false} />
            ))}
            {task.steps.at(-1)?.state !== "working" && (
              <p className="task-step agent-text">
                <Icon name="scan-text" size={15} />
                <span>{task.pause || task.thinking || "Reading the page"}</span>
              </p>
            )}
          </div>
        )}
        {task?.question && <QuestionView question={task.question} choices={task.choices} onSay={(text) => void send(text)} />}
        {task?.approval && <CloudApproval names={task.approval.map(({ name }) => name)} onDecide={actions.decide} />}
        {task?.card && <ActionApproval key={task.card.title} card={task.card} onDecide={actions.decide} onSay={actions.say} />}
        <div ref={end} />
      </div>
      {(problem || asking) && (
        <div className="talk-help sm" role="status">
          {asking ? (
            <>
              <p>Send what you say to {asking.name}, to turn it into text? You're only asked once. It goes on listening until you stop it.</p>
              <button
                className="btn small"
                onClick={() => {
                  setVoiceOk([...voiceOk, asking.id]);
                  begin(asking.id);
                  setAsking(null);
                }}
              >
                Yes
              </button>
              <button className="btn line small" onClick={() => setAsking(null)}>
                No
              </button>
            </>
          ) : (
            problem
          )}
        </div>
      )}
      <div className="quick" role="group" aria-label="Quick replies">
        {quick.map((name) => (
          <button key={name} type="button" className="btn line small" onClick={() => void send(name)}>
            {name}
          </button>
        ))}
        {ideas.map((idea) => (
          <button key={idea} type="button" className="btn line small" onClick={() => setWords(idea)}>
            {idea}
          </button>
        ))}
        {working && (
          <button type="button" className="btn line small" onClick={() => actions.takeOver(!task.taken)}>
            {task.taken ? "Go on" : "Take over"}
          </button>
        )}
      </div>
      <form
        className="say"
        onSubmit={(event) => {
          event.preventDefault();
          void send(words);
          setWords("");
        }}
      >
        <textarea
          data-chat
          value={words}
          maxLength={1000}
          rows={2}
          aria-label="Say something"
          placeholder={task?.question ? "Your answer" : "Say something"}
          onFocus={() => void window.browserAPI.warmModels?.(props.choices)}
          onChange={(event) => setWords(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }}
        />
        <div className="r sb g8">
          <span className="sm mute f">{props.footer}</span>
          {working && (
            <button type="button" className="btn line small" onClick={actions.stop}>
              Stop
            </button>
          )}
          <button
            type="button"
            data-voice
            className={handsFree ? "btn agent small talk-big on" : "btn agent small talk-big"}
            aria-pressed={handsFree}
            title={handsFree ? (speaking ? "Stop talking and listen" : "Stop the conversation") : "Talk with me by voice"}
            onClick={() => (handsFree && state === "listening" ? (setVoice(false), finish()) : void press())}
          >
            <Icon name="mic" size={15} />
            {mood}
          </button>
        </div>
      </form>
    </>
  );
}
