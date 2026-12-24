"use client";
// Voice in and out using what the phone already has (free, works on-device on Android Chrome).

const LOCALE = { hi: "hi-IN", en: "en-IN" } as const;

export function pickVoice(lang: "hi" | "en"): SpeechSynthesisVoice | null {
  if (typeof speechSynthesis === "undefined") return null;
  const voices = speechSynthesis.getVoices();
  return voices.find((v) => v.lang === LOCALE[lang]) ?? voices.find((v) => v.lang.toLowerCase().startsWith(lang)) ?? null;
}

export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window;

/** Speak a sentence. Resolves false if there is no voice for the language (UI then shows big text + vibrates). */
export function speak(text: string, lang: "hi" | "en"): Promise<boolean> {
  return new Promise((resolve) => {
    if (!canSpeak()) return resolve(false);
    const go = () => {
      const voice = pickVoice(lang);
      if (!voice && lang === "hi") {
        navigator.vibrate?.([300, 150, 300]);
        return resolve(false);
      }
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = LOCALE[lang];
      if (voice) u.voice = voice;
      u.rate = 0.9; // a little slower for elderly listeners
      u.onend = () => resolve(true);
      u.onerror = () => resolve(false);
      speechSynthesis.speak(u);
    };
    if (speechSynthesis.getVoices().length) go();
    else {
      speechSynthesis.onvoiceschanged = () => go();
      setTimeout(go, 800); // some browsers never fire voiceschanged
    }
  });
}

type SR = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  onresult: ((e: { results: { 0: { transcript: string } }[] & ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

export const canListen = () =>
  typeof window !== "undefined" && ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);

/** One utterance via the Web Speech API. Rejects if unsupported or nothing heard. */
export function listenOnce(lang: "hi" | "en", timeoutMs = 8000): Promise<string> {
  return new Promise((resolve, reject) => {
    const Ctor = (window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }).SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition;
    if (!Ctor) return reject(new Error("unsupported"));
    const rec = new Ctor();
    rec.lang = LOCALE[lang];
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    let done = false;
    const timer = setTimeout(() => {
      if (!done) rec.stop();
    }, timeoutMs);
    rec.onresult = (e) => {
      done = true;
      clearTimeout(timer);
      resolve(e.results[0][0].transcript);
    };
    rec.onerror = (e) => {
      done = true;
      clearTimeout(timer);
      reject(new Error(e.error));
    };
    rec.onend = () => {
      clearTimeout(timer);
      if (!done) reject(new Error("no-speech"));
    };
    rec.start();
  });
}

/** Fallback when the Web Speech API is missing: record a short clip for server-side (Gemini) understanding. */
export async function recordClip(ms = 4000): Promise<Blob> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mime = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : MediaRecorder.isTypeSupported("audio/mp4") ? "audio/mp4" : "";
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => chunks.push(e.data);
  const stopped = new Promise<void>((r) => (rec.onstop = () => r()));
  rec.start();
  await new Promise((r) => setTimeout(r, ms));
  rec.stop();
  await stopped;
  stream.getTracks().forEach((t) => t.stop());
  return new Blob(chunks, { type: rec.mimeType || "audio/webm" });
}
