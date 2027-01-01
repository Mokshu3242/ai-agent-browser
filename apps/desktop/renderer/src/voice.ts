import { useCallback, useEffect, useRef, useState } from "react";
import type { Privacy } from "./api";

const SAMPLE_RATE = 16_000;
const MAX_MS = 60_000;
/** It stops by itself after this much silence, once there was speech. */
const SILENCE_MS = 1_500;
/** In a conversation, waiting feels longer. */
const SHORT_SILENCE_MS = 900;
const NO_SPEECH_MS = 8_000;
const LOUD = 0.02;
/** A door or a cough is shorter than this many tenths of a second. */
const FEWEST_LOUD = 3;

/** A WAV file with one channel. */
function toWav(samples: Float32Array) {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const write = (at: number, text: string) =>
    [...text].forEach((letter, index) => view.setUint8(at + index, letter.charCodeAt(0)));
  write(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  write(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, index) =>
    view.setInt16(44 + index * 2, Math.max(-1, Math.min(1, sample)) * 0x7fff, true),
  );
  return new Uint8Array(view.buffer);
}

async function toSpeech(recording: Blob) {
  const context = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const audio = await context.decodeAudioData(await recording.arrayBuffer());
  const mixed = new OfflineAudioContext(1, Math.ceil(audio.duration * SAMPLE_RATE), SAMPLE_RATE);
  const source = mixed.createBufferSource();
  source.buffer = audio;
  source.connect(mixed.destination);
  source.start();
  return toWav((await mixed.startRendering()).getChannelData(0));
}

/** Who has the microphone right now. Only one part of the app listens at a time. */
let mic: { inTalk: boolean; cancel: () => void } | null = null;
let isTalking = false;
/** Whether the user is in the middle of a sentence. */
export const isUserTalking = () => isTalking;
export const isMicBusy = () => mic !== null;

/** Goes quiet at once, and forgets what the conversation was hearing. */
export function dropSpeech() {
  speechSynthesis.cancel();
  if (mic?.inTalk) mic.cancel();
}

/** Resolves when the user stops talking. `heard` is false if there was only silence. */
function record(stream: MediaStream, stop: AbortSignal, onTick: () => void, { silenceMs = SILENCE_MS, fewestLoud = 1 } = {}) {
  const recorder = new MediaRecorder(stream);
  const parts: Blob[] = [];
  recorder.ondataavailable = ({ data }) => parts.push(data);

  const context = new AudioContext();
  const meter = context.createAnalyser();
  context.createMediaStreamSource(stream).connect(meter);
  const wave = new Float32Array(meter.fftSize);
  const start = Date.now();
  let lastLoud = 0;
  let loud = 0;

  return new Promise<{ recording: Blob; heard: boolean }>((resolve) => {
    const finish = () => {
      if (recorder.state === "recording") recorder.stop();
    };
    const timer = setInterval(() => {
      meter.getFloatTimeDomainData(wave);
      const now = Date.now();
      onTick();
      if (Math.hypot(...wave) / Math.sqrt(wave.length) > LOUD) {
        loud += 1;
        if (loud >= fewestLoud) lastLoud = now;
      }
      isTalking = lastLoud > 0;
      const quiet = lastLoud ? now - lastLoud > silenceMs : now - start > NO_SPEECH_MS;
      if (quiet || now - start > MAX_MS) finish();
    }, 100);
    stop.addEventListener("abort", finish, { once: true });
    recorder.onstop = () => {
      clearInterval(timer);
      isTalking = false;
      void context.close();
      resolve({ recording: new Blob(parts, { type: recorder.mimeType }), heard: lastLoud > 0 });
    };
    recorder.start();
  });
}

/** Listens to the user once at a time, and gives back what they said. */
export function useVoice(onText: (text: string) => void, isShown: () => boolean) {
  const [state, setState] = useState<"off" | "listening" | "writing">("off");
  const [problem, setProblem] = useState("");
  const stop = useRef<AbortController | null>(null);
  const cancelled = useRef(false);

  useEffect(
    () => () => {
      cancelled.current = true;
      stop.current?.abort();
    },
    [],
  );

  const listen = useCallback(
    async (providerId: string, privacy: Privacy, { inTalk = false } = {}) => {
      if (stop.current || (inTalk && mic)) return;
      // A press of another microphone button takes over from the conversation.
      mic?.cancel();
      const current = new AbortController();
      stop.current = current;
      cancelled.current = false;
      const own = {
        inTalk,
        cancel: () => {
          cancelled.current = true;
          current.abort();
        },
      };
      mic = own;
      setProblem("");
      speechSynthesis.cancel();
      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => {
          throw new Error("There is no microphone, or Windows blocks it for this app.");
        });
        if (cancelled.current || !isShown()) return;
        setState("listening");
        const { recording, heard } = await record(stream, current.signal, () => {
          // It must not take its own voice for the user's.
          if (!isShown() || (inTalk && speechSynthesis.speaking)) own.cancel();
        }, inTalk ? { silenceMs: SHORT_SILENCE_MS, fewestLoud: FEWEST_LOUD } : {});
        stream.getTracks().forEach((track) => track.stop());
        if (cancelled.current) return;
        // In a conversation it just goes on listening.
        if (!heard && inTalk) return;
        if (!heard) throw new Error("I didn't hear anything.");
        setState("writing");
        const result = await window.browserAPI.hear(providerId, await toSpeech(recording), privacy);
        if (cancelled.current) return;
        if ("error" in result) throw new Error(result.error);
        if (!result.text && inTalk) return;
        if (!result.text) throw new Error("I didn't understand that. Try again.");
        onText(result.text);
      } catch (error) {
        setProblem(error instanceof Error ? error.message : String(error));
      } finally {
        stream?.getTracks().forEach((track) => track.stop());
        stop.current = null;
        if (mic === own) mic = null;
        setState("off");
      }
    },
    [onText, isShown],
  );

  const cancel = useCallback(() => {
    cancelled.current = true;
    stop.current?.abort();
  }, []);

  return { state, problem, setProblem, listen, finish: () => stop.current?.abort(), cancel };
}

/** A voice on this laptop, so no company gets to read the words. */
const localVoice = () =>
  speechSynthesis
    .getVoices()
    .filter((item) => item.localService && item.lang.startsWith("en"))
    .sort((a, b) => Number(/natural/i.test(b.name)) - Number(/natural/i.test(a.name)) || Number(b.default) - Number(a.default))[0];

/** Speaks sentence by sentence, so it can start while the rest is still being written. */
export function createSpeaker() {
  let waiting = "";
  let isOver = false;
  const speak = (text: string) => {
    const voice = localVoice();
    if (!voice || !text.trim() || isOver) return;
    const words = new SpeechSynthesisUtterance(text.trim());
    words.voice = voice;
    words.rate = 1.08;
    speechSynthesis.speak(words);
  };
  return {
    add(text: string) {
      waiting += text;
      for (let end; (end = waiting.search(/[.!?]\s/)) >= 0; waiting = waiting.slice(end + 1)) speak(waiting.slice(0, end + 1));
    },
    finish() {
      speak(waiting);
      waiting = "";
    },
    stop() {
      isOver = true;
      speechSynthesis.cancel();
    },
  };
}

/** Reads the start of an answer out loud, with a voice on this laptop. */
export function say(text: string) {
  const voice = localVoice();
  if (!voice) return;
  const short = text.length > 300 ? `${text.slice(0, 300).replace(/\s+\S*$/, "")}. The rest is on the screen.` : text;
  const words = new SpeechSynthesisUtterance(short);
  words.voice = voice;
  speechSynthesis.cancel();
  speechSynthesis.speak(words);
}

/** Whether an answer is being read out right now. */
export function useSpeaking() {
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => {
    // Chromium has no event for this.
    const timer = setInterval(() => setSpeaking(speechSynthesis.speaking), 300);
    return () => clearInterval(timer);
  }, []);
  return speaking;
}
