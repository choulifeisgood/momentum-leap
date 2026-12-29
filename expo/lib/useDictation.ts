import { useCallback, useEffect, useRef, useState } from "react";

import { Speech, useSpeechRecognitionEvent } from "./speech";

export type DictationState = "idle" | "listening";

/**
 * On-device dictation into editable text. Starts only when the person taps the mic, never sends anything,
 * keeps no audio, and releases the microphone on stop, cancel, an error or leaving the screen.
 */
export function useDictation(onText: (text: string, final: boolean) => void) {
  const [state, setState] = useState<DictationState>("idle");
  const [seconds, setSeconds] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const cancelled = useRef(false);
  const cb = useRef(onText);
  cb.current = onText;

  useSpeechRecognitionEvent("result", (e) => {
    if (cancelled.current) return;
    const text = e.results[0]?.transcript ?? "";
    if (text) cb.current(text, e.isFinal);
  });
  useSpeechRecognitionEvent("end", () => setState("idle"));
  useSpeechRecognitionEvent("error", (e) => {
    setState("idle");
    if (cancelled.current || e.error === "aborted") return;
    setProblem(
      e.error === "not-allowed" || e.error === "service-not-allowed"
        ? "Microphone access is off. Allow it in Settings, or type instead."
        : e.error === "no-speech"
          ? "Nothing was heard. Try again, or type instead."
          : "Dictation stopped. What you said so far is kept; you can type the rest.",
    );
  });

  useEffect(() => {
    if (state !== "listening") return;
    setSeconds(0);
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [state]);

  // Leaving the screen releases the microphone.
  useEffect(() => () => Speech?.ExpoSpeechRecognitionModule.abort(), []);

  const start = useCallback(async () => {
    setProblem(null);
    if (!Speech) {
      setProblem("Dictation isn't available on this phone yet. Type instead.");
      return;
    }
    try {
      const perm = await Speech.ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!perm.granted) {
        setProblem("Microphone access is off. Allow it in Settings, or type instead.");
        return;
      }
      cancelled.current = false;
      setState("listening");
      Speech.ExpoSpeechRecognitionModule.start({ lang: "en-US", interimResults: true, continuous: true, addsPunctuation: true });
    } catch {
      setState("idle");
      setProblem("Dictation couldn't start. Type instead.");
    }
  }, []);

  /** Keep the text heard so far. */
  const stop = useCallback(() => {
    Speech?.ExpoSpeechRecognitionModule.stop();
    setState("idle");
  }, []);

  /** Throw away what was heard in this take. */
  const cancel = useCallback(() => {
    cancelled.current = true;
    Speech?.ExpoSpeechRecognitionModule.abort();
    setState("idle");
  }, []);

  return { state, seconds, problem, clearProblem: () => setProblem(null), start, stop, cancel, available: !!Speech };
}
