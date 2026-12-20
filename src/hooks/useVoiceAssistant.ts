"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

const WAKE_REGEX = /\b(?:hey|ok|okay|yo|hi)\s+(?:ultron|altron|ulton|ultran|old\s+tron|eltron)\b[,:.\s]*/i;

function playWakeChime(audioCtx: AudioContext) {
  try {
    const now = audioCtx.currentTime;
    const osc1 = audioCtx.createOscillator();
    const osc2 = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc1.type = "sine";
    osc2.type = "triangle";
    osc1.frequency.setValueAtTime(340, now);
    osc1.frequency.exponentialRampToValueAtTime(680, now + 0.14);
    osc2.frequency.setValueAtTime(510, now + 0.06);
    osc2.frequency.exponentialRampToValueAtTime(880, now + 0.22);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(audioCtx.destination);
    osc1.start(now);
    osc2.start(now + 0.06);
    osc1.stop(now + 0.28);
    osc2.stop(now + 0.3);
  } catch {
    // Ignore audio context autoplay errors
  }
}

export interface UseVoiceAssistantOptions {
  onCommand: (text: string, via: "wake" | "ptt") => void;
  muted: boolean;
  wakeEnabled: boolean;
}

const emptySubscribe = () => () => {};

export function useVoiceAssistant({
  onCommand,
  muted,
  wakeEnabled,
}: UseVoiceAssistantOptions) {
  const speechSupported = useSyncExternalStore(
    emptySubscribe,
    () => Boolean(getSpeechRecognitionCtor()),
    () => false
  );
  const [isWakeListening, setIsWakeListening] = useState(false);
  const [isPttActive, setIsPttActive] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [lastVoiceSource, setLastVoiceSource] = useState<
    "elevenlabs" | "browser" | "muted" | null
  >(null);

  // Refs shared directly with the 60fps canvas core
  const audioLevelRef = useRef<number>(0);
  const frequencyBinsRef = useRef<Uint8Array | null>(null);

  const onCommandRef = useRef(onCommand);
  const mutedRef = useRef(muted);
  const wakeEnabledRef = useRef(wakeEnabled);
  const isSpeakingRef = useRef(false);
  const isPttActiveRef = useRef(false);
  const awaitingCommandAfterWakeRef = useRef(false);
  const wakeTimeoutRef = useRef<number | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const startWakeLoopRef = useRef<() => void>(() => {});
  const pttBufferRef = useRef<string>("");
  const restartTimerRef = useRef<number | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const currentAudioElRef = useRef<HTMLAudioElement | null>(null);
  const currentAudioUrlRef = useRef<string | null>(null);
  const analyserRafRef = useRef<number>(0);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micRafRef = useRef<number>(0);
  const synthPulseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    onCommandRef.current = onCommand;
  }, [onCommand]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    wakeEnabledRef.current = wakeEnabled;
  }, [wakeEnabled]);

  const ensureAudioContext = useCallback(() => {
    if (!audioCtxRef.current && typeof window !== "undefined") {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AC) {
        audioCtxRef.current = new AC();
      }
    }
    if (audioCtxRef.current?.state === "suspended") {
      audioCtxRef.current.resume().catch(() => undefined);
    }
    return audioCtxRef.current;
  }, []);

  const stopMicMeter = useCallback(() => {
    if (micRafRef.current) {
      cancelAnimationFrame(micRafRef.current);
      micRafRef.current = 0;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (!isSpeakingRef.current) {
      audioLevelRef.current = 0;
      frequencyBinsRef.current = null;
    }
  }, []);

  const startMicMeter = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      return;
    }
    try {
      stopMicMeter();
      const ctx = ensureAudioContext();
      if (!ctx) return;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);
      const bins = new Uint8Array(analyser.frequencyBinCount);
      frequencyBinsRef.current = bins;

      const tick = () => {
        if (!micStreamRef.current) return;
        analyser.getByteFrequencyData(bins);
        let sum = 0;
        for (let i = 0; i < bins.length; i++) sum += bins[i];
        audioLevelRef.current = Math.min(1, (sum / (bins.length * 145)));
        micRafRef.current = requestAnimationFrame(tick);
      };
      micRafRef.current = requestAnimationFrame(tick);
    } catch {
      // STT may still work without separate analyser meter
    }
  }, [ensureAudioContext, stopMicMeter]);

  const stopSpeaking = useCallback(() => {
    if (analyserRafRef.current) {
      cancelAnimationFrame(analyserRafRef.current);
      analyserRafRef.current = 0;
    }
    if (synthPulseTimerRef.current) {
      window.clearInterval(synthPulseTimerRef.current);
      synthPulseTimerRef.current = null;
    }
    if (currentAudioElRef.current) {
      currentAudioElRef.current.pause();
      currentAudioElRef.current.src = "";
      currentAudioElRef.current = null;
    }
    if (currentAudioUrlRef.current) {
      URL.revokeObjectURL(currentAudioUrlRef.current);
      currentAudioUrlRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    isSpeakingRef.current = false;
    setIsSpeaking(false);
    audioLevelRef.current = 0;
    frequencyBinsRef.current = null;
  }, []);

  const speakWithBrowserFallback = useCallback(
    (text: string): Promise<"browser" | "muted"> => {
      return new Promise((resolve) => {
        if (typeof window === "undefined" || !("speechSynthesis" in window)) {
          resolve("muted");
          return;
        }
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.rate = 1.02;
        utter.pitch = 0.88;

        const voices = window.speechSynthesis.getVoices();
        const preferred = voices.find(
          (v) =>
            /en/i.test(v.lang) &&
            /(daniel|google uk english male|alex|fred|arthur|david|mark)/i.test(v.name)
        );
        if (preferred) utter.voice = preferred;

        let t = 0;
        const startPulse = () => {
          isSpeakingRef.current = true;
          setIsSpeaking(true);
          setLastVoiceSource("browser");
          if (synthPulseTimerRef.current) {
            window.clearInterval(synthPulseTimerRef.current);
          }
          synthPulseTimerRef.current = window.setInterval(() => {
            t += 0.28;
            const cadence =
              0.38 +
              0.28 * Math.abs(Math.sin(t * 2.3)) +
              0.2 * Math.abs(Math.cos(t * 5.1));
            audioLevelRef.current = Math.min(1, cadence);
          }, 55);
        };

        const done = () => {
          if (synthPulseTimerRef.current) {
            window.clearInterval(synthPulseTimerRef.current);
            synthPulseTimerRef.current = null;
          }
          isSpeakingRef.current = false;
          setIsSpeaking(false);
          audioLevelRef.current = 0;
          resolve("browser");
        };

        utter.onstart = startPulse;
        utter.onend = done;
        utter.onerror = done;

        startPulse();
        window.speechSynthesis.speak(utter);
      });
    },
    []
  );

  const speak = useCallback(
    async (text: string): Promise<"elevenlabs" | "browser" | "muted"> => {
      stopSpeaking();
      if (mutedRef.current || !text.trim()) {
        setLastVoiceSource("muted");
        return "muted";
      }

      try {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        });

        const contentType = res.headers.get("Content-Type") || "";
        if (!res.ok || !contentType.includes("audio")) {
          return await speakWithBrowserFallback(text);
        }

        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        currentAudioUrlRef.current = url;

        const audio = new Audio(url);
        audio.crossOrigin = "anonymous";
        currentAudioElRef.current = audio;

        const ctx = ensureAudioContext();
        let analyser: AnalyserNode | null = null;
        let bins: Uint8Array<ArrayBuffer> | null = null;

        if (ctx) {
          try {
            const source = ctx.createMediaElementSource(audio);
            analyser = ctx.createAnalyser();
            analyser.fftSize = 128;
            analyser.smoothingTimeConstant = 0.72;
            source.connect(analyser);
            analyser.connect(ctx.destination);
            bins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
            frequencyBinsRef.current = bins;
          } catch {
            // If analyser wiring fails, fall back to plain playback with procedural pulse
          }
        }

        isSpeakingRef.current = true;
        setIsSpeaking(true);
        setLastVoiceSource("elevenlabs");

        let pulseClock = 0;
        const pump = () => {
          if (!isSpeakingRef.current) return;
          if (analyser && bins) {
            analyser.getByteFrequencyData(bins);
            let sum = 0;
            for (let i = 0; i < bins.length; i++) sum += bins[i];
            audioLevelRef.current = Math.min(1, sum / (bins.length * 115));
          } else {
            pulseClock += 0.08;
            audioLevelRef.current = 0.4 + 0.4 * Math.abs(Math.sin(pulseClock * 3.1));
          }
          analyserRafRef.current = requestAnimationFrame(pump);
        };
        analyserRafRef.current = requestAnimationFrame(pump);

        return await new Promise<"elevenlabs" | "browser" | "muted">((resolve) => {
          const cleanup = () => {
            if (analyserRafRef.current) {
              cancelAnimationFrame(analyserRafRef.current);
              analyserRafRef.current = 0;
            }
            if (currentAudioUrlRef.current === url) {
              URL.revokeObjectURL(url);
              currentAudioUrlRef.current = null;
            }
            currentAudioElRef.current = null;
            isSpeakingRef.current = false;
            setIsSpeaking(false);
            audioLevelRef.current = 0;
            frequencyBinsRef.current = null;
          };

          audio.onended = () => {
            cleanup();
            resolve("elevenlabs");
          };
          audio.onerror = async () => {
            cleanup();
            resolve(await speakWithBrowserFallback(text));
          };
          audio.play().catch(async () => {
            cleanup();
            resolve(await speakWithBrowserFallback(text));
          });
        });
      } catch {
        return await speakWithBrowserFallback(text);
      }
    },
    [ensureAudioContext, speakWithBrowserFallback, stopSpeaking]
  );

  // Stop existing recognition cleanly
  const stopRecognition = useCallback(() => {
    if (restartTimerRef.current) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (wakeTimeoutRef.current) {
      window.clearTimeout(wakeTimeoutRef.current);
      wakeTimeoutRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.stop();
      } catch {
        // Already stopped
      }
      recognitionRef.current = null;
    }
    setIsWakeListening(false);
  }, []);

  // Wake phrase continuous recognition loop
  const startWakeLoop = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor || !wakeEnabledRef.current || isPttActiveRef.current) return;

    stopRecognition();
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = "en-US";
    rec.maxAlternatives = 1;

    rec.onresult = (event) => {
      if (isSpeakingRef.current) return;

      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const chunk = event.results[i][0]?.transcript ?? "";
        const isFinal = event.results[i].isFinal;

        if (!isFinal) {
          interim += chunk;
          continue;
        }

        const cleaned = chunk.trim();
        if (!cleaned) continue;

        if (awaitingCommandAfterWakeRef.current) {
          awaitingCommandAfterWakeRef.current = false;
          if (wakeTimeoutRef.current) {
            window.clearTimeout(wakeTimeoutRef.current);
            wakeTimeoutRef.current = null;
          }
          setInterimTranscript("");
          onCommandRef.current(cleaned, "wake");
          continue;
        }

        const match = cleaned.match(WAKE_REGEX);
        if (match && match.index !== undefined) {
          const ctx = ensureAudioContext();
          if (ctx) playWakeChime(ctx);
          const trailing = cleaned
            .slice(match.index + match[0].length)
            .trim();
          if (trailing.length >= 2) {
            setInterimTranscript("");
            onCommandRef.current(trailing, "wake");
          } else {
            awaitingCommandAfterWakeRef.current = true;
            setInterimTranscript("Listening for your command…");
            if (wakeTimeoutRef.current) window.clearTimeout(wakeTimeoutRef.current);
            wakeTimeoutRef.current = window.setTimeout(() => {
              awaitingCommandAfterWakeRef.current = false;
              setInterimTranscript("");
            }, 7000);
          }
        }
      }

      if (interim) {
        if (awaitingCommandAfterWakeRef.current) {
          setInterimTranscript(interim.trim());
        } else if (WAKE_REGEX.test(interim)) {
          setInterimTranscript("Wake phrase detected…");
        }
      }
    };

    rec.onerror = (ev) => {
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        setVoiceError("Microphone permission denied. Enable mic access in your browser.");
        setIsWakeListening(false);
        return;
      }
      if (ev.error !== "no-speech" && ev.error !== "aborted") {
        setVoiceError(`Speech recognition notice: ${ev.error}`);
      }
    };

    rec.onend = () => {
      setIsWakeListening(false);
      if (wakeEnabledRef.current && !isPttActiveRef.current) {
        restartTimerRef.current = window.setTimeout(() => {
          startWakeLoopRef.current();
        }, 450);
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
      setIsWakeListening(true);
      setVoiceError(null);
    } catch {
      // Browser may reject rapid restarts; retry briefly
      restartTimerRef.current = window.setTimeout(() => {
        if (wakeEnabledRef.current && !isPttActiveRef.current) {
          startWakeLoopRef.current();
        }
      }, 900);
    }
  }, [ensureAudioContext, stopRecognition]);

  useEffect(() => {
    startWakeLoopRef.current = startWakeLoop;
  }, [startWakeLoop]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (wakeEnabled && !isPttActive) {
        startWakeLoop();
      } else if (!wakeEnabled && !isPttActive) {
        stopRecognition();
        setInterimTranscript("");
      }
    }, 0);
    return () => {
      window.clearTimeout(timer);
      if (!isPttActiveRef.current) {
        stopRecognition();
      }
    };
  }, [wakeEnabled, isPttActive, startWakeLoop, stopRecognition]);

  const startPushToTalk = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError(
        "Web Speech API is not supported in this browser. Use Chrome/Edge or type commands below."
      );
      return;
    }

    stopSpeaking();
    stopRecognition();
    ensureAudioContext();

    pttBufferRef.current = "";
    isPttActiveRef.current = true;
    setIsPttActive(true);
    setVoiceError(null);
    setInterimTranscript("Listening…");
    startMicMeter();

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = "en-US";
    rec.maxAlternatives = 1;

    rec.onresult = (event) => {
      let fullFinal = "";
      let interim = "";
      for (let i = 0; i < event.results.length; i++) {
        const piece = event.results[i][0]?.transcript ?? "";
        if (event.results[i].isFinal) {
          fullFinal += `${piece} `;
        } else {
          interim += piece;
        }
      }
      const combined = `${fullFinal}${interim}`.trim();
      pttBufferRef.current = combined;
      setInterimTranscript(combined || "Listening…");
    };

    rec.onerror = (ev) => {
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        setVoiceError("Microphone access blocked. Allow microphone permission to use push-to-talk.");
      }
    };

    rec.onend = () => {
      if (!isPttActiveRef.current) return;
      const captured = pttBufferRef.current.trim();
      isPttActiveRef.current = false;
      setIsPttActive(false);
      stopMicMeter();
      setInterimTranscript("");
      if (captured) {
        onCommandRef.current(captured, "ptt");
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
    } catch {
      isPttActiveRef.current = false;
      setIsPttActive(false);
      stopMicMeter();
      setInterimTranscript("");
    }
  }, [ensureAudioContext, startMicMeter, stopMicMeter, stopRecognition, stopSpeaking]);

  const stopPushToTalk = useCallback(() => {
    if (!isPttActiveRef.current) return;
    const captured = pttBufferRef.current.trim();
    isPttActiveRef.current = false;
    setIsPttActive(false);
    stopMicMeter();
    stopRecognition();
    setInterimTranscript("");

    if (captured) {
      onCommandRef.current(captured, "ptt");
    }

    if (wakeEnabledRef.current) {
      window.setTimeout(() => startWakeLoop(), 300);
    }
  }, [startWakeLoop, stopMicMeter, stopRecognition]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopSpeaking();
      stopMicMeter();
      stopRecognition();
    };
  }, [stopMicMeter, stopRecognition, stopSpeaking]);

  return {
    speechSupported,
    isWakeListening,
    isPttActive,
    isSpeaking,
    interimTranscript,
    voiceError,
    setVoiceError,
    lastVoiceSource,
    audioLevelRef,
    frequencyBinsRef,
    speak,
    stopSpeaking,
    startPushToTalk,
    stopPushToTalk,
  };
}
