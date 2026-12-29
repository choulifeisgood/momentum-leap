import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { transcribeDictation } from "@/lib/coach.functions";

type State = "idle" | "listening" | "transcribing";

// Minimal typing for the browser's built-in speech recognition.
type SpeechRec = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

function speechCtor(): (new () => SpeechRec) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const MAX_SECONDS = 180;

function micError(e: unknown): string {
  const name = (e as { name?: string })?.name ?? "";
  if (name === "NotAllowedError" || name === "SecurityError") return "Microphone access is blocked. Allow it for this site in your browser settings, then try again.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No microphone was found on this device.";
  if (name === "NotReadableError" || name === "AbortError") return "The microphone is in use by another app. Close it and try again.";
  return "Couldn't start the microphone.";
}

/**
 * Dictation that only ever produces text for the user to edit. It starts on a
 * tap, never sends anything by itself, releases the microphone when it ends
 * and keeps no audio. With `useServer` it records and transcribes with the AI
 * model; otherwise (or if that fails) it uses the device's own speech recognition.
 */
export function useDictation(opts: { useServer: boolean; onText: (text: string) => void }) {
  const transcribe = useServerFn(transcribeDictation);
  const [state, setState] = useState<State>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [engine, setEngine] = useState<"ai" | "device">("device");

  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recRef = useRef<SpeechRec | null>(null);
  const finalRef = useRef("");
  const cancelledRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const serverFailedRef = useRef(false);
  const onTextRef = useRef(opts.onText);
  onTextRef.current = opts.onText;

  const release = useCallback(() => {
    if (timerRef.current != null) window.clearInterval(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    recorderRef.current = null;
    chunksRef.current = [];
  }, []);

  const startTimer = useCallback((onLimit: () => void) => {
    const began = Date.now();
    setElapsed(0);
    timerRef.current = window.setInterval(() => {
      const s = Math.floor((Date.now() - began) / 1000);
      setElapsed(s);
      if (s >= MAX_SECONDS) onLimit();
    }, 250);
  }, []);

  const stop = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
    else if (recRef.current) recRef.current.stop();
  }, []);

  const cancel = useCallback(() => {
    cancelledRef.current = true;
    if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
    else if (recRef.current) recRef.current.abort();
    else {
      release();
      setState("idle");
    }
  }, [release]);

  const startDevice = useCallback((): boolean => {
    const Ctor = speechCtor();
    if (!Ctor) return false;
    const rec = new Ctor();
    rec.lang = navigator.language || "en-US";
    rec.continuous = true;
    rec.interimResults = true;
    finalRef.current = "";
    rec.onresult = (e) => {
      let live = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const t = r?.[0]?.transcript ?? "";
        if (r?.isFinal) finalRef.current = `${finalRef.current} ${t}`.trim();
        else live += t;
      }
      setInterim(`${finalRef.current} ${live}`.trim());
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") setError("Microphone or speech recognition is blocked. Allow it for this site in your browser settings.");
      else if (e.error === "no-speech") setError("I didn't hear anything. Try again a little closer to the microphone.");
      else if (e.error === "audio-capture") setError("No microphone was found on this device.");
      else if (e.error !== "aborted") setError("Speech recognition stopped unexpectedly. What was heard so far is kept.");
    };
    rec.onend = () => {
      const text = finalRef.current.trim();
      recRef.current = null;
      release();
      setInterim("");
      setState("idle");
      if (!cancelledRef.current && text) onTextRef.current(text);
    };
    try {
      rec.start();
    } catch {
      return false;
    }
    recRef.current = rec;
    setEngine("device");
    setState("listening");
    startTimer(() => rec.stop());
    return true;
  }, [release, startTimer]);

  const start = useCallback(async () => {
    if (state !== "idle") return;
    setError(null);
    setInterim("");
    cancelledRef.current = false;

    const canRecord = typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
    if (!opts.useServer || serverFailedRef.current || !canRecord) {
      if (!startDevice()) {
        setError(
          opts.useServer
            ? "Voice typing isn't supported in this browser. Use the microphone key on your keyboard instead."
            : "The AI transcriber is offline and this browser has no built-in speech recognition. Use the microphone key on your keyboard instead.",
        );
      }
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/aac"].find((m) => MediaRecorder.isTypeSupported(m));
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || mime || "audio/webm" });
        release();
        if (cancelledRef.current) {
          setState("idle");
          return;
        }
        if (blob.size < 1024) {
          setState("idle");
          setError("That was too short to hear. Try again.");
          return;
        }
        setState("transcribing");
        try {
          const b64 = await blobToBase64(blob);
          const res = await transcribe({ data: { audioBase64: b64, mime: blob.type || "audio/webm" } });
          if (res.ok) {
            if (res.text) onTextRef.current(res.text);
            else setError("I didn't hear any words. Try again.");
          } else {
            serverFailedRef.current = true;
            setError(
              speechCtor()
                ? "The AI transcriber didn't respond, so nothing was transcribed. Tap the microphone again to use your device's speech recognition."
                : "The AI transcriber didn't respond, so nothing was transcribed. Please type instead.",
            );
          }
        } catch {
          setError("Transcription failed. Your recording was discarded — please try again or type.");
        } finally {
          setState("idle");
        }
      };
      // A call, another app or the system taking the microphone ends the take cleanly.
      stream.getAudioTracks().forEach((t) => {
        t.onended = () => {
          if (recorder.state !== "inactive") recorder.stop();
        };
      });
      recorder.start();
      recorderRef.current = recorder;
      setEngine("ai");
      setState("listening");
      startTimer(() => {
        if (recorder.state !== "inactive") recorder.stop();
      });
    } catch (e) {
      release();
      setState("idle");
      setError(micError(e));
    }
  }, [opts.useServer, release, startDevice, startTimer, state, transcribe]);

  // Leaving the tab (or iOS backgrounding Safari) ends listening and keeps what was heard.
  useEffect(() => {
    const onHide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [stop]);

  useEffect(
    () => () => {
      cancelledRef.current = true;
      try {
        recRef.current?.abort();
        if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
      } catch {
        // already stopped
      }
      release();
    },
    [release],
  );

  return { state, elapsed, interim, error, engine, start, stop, cancel, clearError: () => setError(null) };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(r.error);
    r.onloadend = () => resolve(String(r.result));
    r.readAsDataURL(blob);
  });
}
