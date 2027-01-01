import { useSyncExternalStore } from "react";
import type { Command, Tip } from "./api";
import { readStored } from "./hooks";
import { DEFAULT_NAME, createAttention } from "./name";
import { dropSpeech, isMicBusy, isUserTalking, say } from "./voice";

export type Said = { from: "you" | "it"; text: string };

type Talk = {
  /** Kept until the browser closes. Every tab shows the same conversation. */
  turns: Said[];
  /** The microphone opens again by itself after each answer. */
  handsFree: boolean;
  /** What it greets with, while nothing has been said yet. */
  hello: string;
  /** Things to say back, as buttons. They go away with the next words. */
  ideas: string[];
  /** A request that waits for a yes. */
  ask: Command["ask"] | null;
};

let talk: Talk = { turns: [], handsFree: false, hello: "", ideas: [], ask: null };
const listeners = new Set<() => void>();
const MOST_TURNS = 40;

export function changeTalk(change: (talk: Talk) => Partial<Talk>) {
  talk = { ...talk, ...change(talk) };
  talk.turns = talk.turns.slice(-MOST_TURNS);
  listeners.forEach((tell) => tell());
}
export const addTurn = (turn: Said) => changeTalk(({ turns }) => ({ turns: [...turns, turn] }));
/** What came of a plain request goes into the conversation. */
export function showResult(result: Command | { error: string }) {
  const isBad = "error" in result;
  addTurn({ from: "it", text: isBad ? result.error : result.say });
  changeTalk(() => ({ ask: isBad ? null : (result.ask ?? null), ideas: isBad ? [] : (result.ideas ?? []) }));
}

/** When there was last something to hear, from either side. */
let heardAt = 0;
export const heardNow = () => {
  heardAt = Date.now();
};
export const quietMs = () => Date.now() - heardAt;

export const attention = createAttention();
export const nameNow = () => readStored("voice.name", DEFAULT_NAME).trim() || DEFAULT_NAME;

/** Goes up with each change, so a slow start can tell that the user chose something else since. */
let voiceChanges = 0;
export function setVoice(on: boolean, { byItself = false } = {}) {
  voiceChanges += 1;
  if (on) heardNow();
  if (on && !byItself) attention.start();
  changeTalk(() => ({ handsFree: on }));
}

type Listener = Awaited<ReturnType<typeof window.browserAPI.whoHears>>;
/** This laptop may always hear the user. A company only after a yes, and never while the cloud is off. */
export function mayHear(who: Listener): who is NonNullable<Listener> {
  if (!who) return false;
  const isCloudOn = readStored("cloud.privacy", { mode: "local" }).mode !== "local";
  return who.isLocal === true || (isCloudOn && readStored<string[]>("voice.approved", []).includes(who.id));
}

/** Turns the voice on, or opens the conversation if that has to ask or explain something first. */
export async function turnVoiceOn() {
  const change = ++voiceChanges;
  const who = await window.browserAPI.whoHears().catch(() => null);
  if (change !== voiceChanges) return;
  if (mayHear(who)) setVoice(true);
  else void window.browserAPI.openTalk(true);
}

export function turnVoiceOff() {
  setVoice(false);
  dropSpeech();
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** Ollama may still be starting when the app opens. */
const START_TRIES = 6;
const START_PAUSE_MS = 5_000;
let isStarted = false;

function greeting() {
  const hour = new Date().getHours();
  return `Good ${hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}. Say ${nameNow()} when you need me.`;
}

/** Turns the voice on when the app opens. It never asks for anything, so it stays off if something is missing. */
export async function startVoice() {
  if (isStarted) return;
  isStarted = true;
  const change = voiceChanges;
  // A company the user says yes to a moment later is no reason to start by itself.
  const approved = readStored<string[]>("voice.approved", []);
  const isWanted = () => change === voiceChanges && !isMicBusy() && readStored("voice.start", true);
  for (let tries = 0; tries < START_TRIES && isWanted(); tries += 1) {
    if (tries > 0) await pause(START_PAUSE_MS);
    const who = await window.browserAPI.whoHears().catch(() => null);
    if (!mayHear(who) || !(who.isLocal || approved.includes(who.id))) continue;
    if (!isWanted()) return;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => null);
    stream?.getTracks().forEach((track) => track.stop());
    // The voices of the laptop load a moment later.
    for (let wait = 0; wait < 10 && speechSynthesis.getVoices().length === 0; wait += 1) await pause(200);
    if (!stream || !isWanted()) return;
    say(greeting());
    return setVoice(true, { byItself: true });
  }
}

const TIP_PAUSE_MS = 20_000;
let nextTip: Tip | null = null;
let tipAt = 0;
let waiting = 0;
/** One at a time, not too often, and never while the user is writing. The newest one wins. */
export function showTip(tip: Tip) {
  nextTip = tip;
  if (waiting) return;
  const isWriting = () => [...document.querySelectorAll<HTMLTextAreaElement>("textarea")].some((box) => box.value !== "" && box.offsetParent !== null) || speechSynthesis.speaking || isUserTalking();
  const tell = () => {
    waiting = 0;
    if (!nextTip) return;
    if (isWriting() || Date.now() - tipAt < TIP_PAUSE_MS) {
      waiting = window.setTimeout(tell, 2_000);
      return;
    }
    const { text, ideas } = nextTip;
    nextTip = null;
    tipAt = Date.now();
    addTurn({ from: "it", text });
    changeTalk(() => ({ ideas }));
    if (talk.handsFree) say(text);
  };
  tell();
}
export const readTalk = () => talk;

export function useTalk() {
  return useSyncExternalStore((tell) => {
    listeners.add(tell);
    return () => listeners.delete(tell);
  }, readTalk);
}

/** A plain yes or no, and nothing else. Anything more is an instruction. */
const PLAIN_YES = /^(yes|yeah|yep|yup|ok|okay|sure|go ahead|do it|send it|approve|confirm|allow)([ ,]+(yes|please|sure|ok|okay|go ahead|do it|do that|send it|that's fine))*[.!]?$/i;
const PLAIN_NO = /^(no|nope|nah|don'?t|no thanks|not now|deny)([ ,]+(no|thanks|thank you|please|don'?t|do it|do that|send it|not now))*[.!]?$/i;
export const readYesNo = (words: string) => (PLAIN_YES.test(words.trim()) ? true : PLAIN_NO.test(words.trim()) ? false : null);

const YES = /^(yes|yeah|yep|ok|okay|sure|please|go|do (it|that|this)|try (it|that)|sounds good|good idea)\b/i;
const FEW_WORDS = 5;
/**
 * What the agent should do, only in the words of the user. What the app said may
 * come from a page, so that only goes along as a hint.
 */
export function goalFrom(turns: Said[], words: string) {
  // "Yes, do that" says nothing without what came before.
  if (!YES.test(words) || words.split(/\s+/).length > FEW_WORDS) return words;
  const before = turns.filter(({ from }) => from === "you").at(-2)?.text;
  return before ? `${before}\n${words}` : words;
}

/** The last few turns, for the agent to understand "it" and "that one". */
export const hintFrom = (turns: Said[]) =>
  turns
    .slice(-5)
    .map(({ from, text }) => `${from === "you" ? "Person" : "You"}: ${text.slice(0, 250)}`)
    .join("\n");
