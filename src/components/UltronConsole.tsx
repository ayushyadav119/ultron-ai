"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Brain,
  MessageSquareText,
  Mic,
  MicOff,
  Radio,
  Send,
  SlidersHorizontal,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useVoiceAssistant } from "@/hooks/useVoiceAssistant";
import type {
  ChatMessage,
  ChatResponseBody,
  CoreState,
  IntegrationStatus,
  MemoryFact,
  MemoryStorageMode,
} from "@/lib/types";
import { UltronCore } from "./UltronCore";
import { ToolCard } from "./ToolCard";
import { TranscriptDrawer } from "./TranscriptDrawer";
import { MemoryDrawer } from "./MemoryDrawer";
import { SystemsDrawer } from "./SystemsDrawer";

type DrawerKey = "none" | "transcript" | "memory" | "systems";

const QUICK_PROMPTS = [
  { label: "Channel stats", prompt: "What are my YouTube channel stats?" },
  { label: "Latest comments", prompt: "Read my latest YouTube comments." },
  { label: "Upload ideas", prompt: "Suggest my next YouTube upload ideas." },
  { label: "Upcoming meetings", prompt: "List my upcoming calendar meetings." },
  { label: "NVDA quote", prompt: "Give me a stock quote and short analysis for NVDA." },
];

export function UltronConsole() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [facts, setFacts] = useState<MemoryFact[]>([]);
  const [storageMode, setStorageMode] = useState<MemoryStorageMode>("local-json");
  const [status, setStatus] = useState<IntegrationStatus | null>(null);
  const [input, setInput] = useState("");
  const [isThinking, setIsThinking] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [wakeEnabled, setWakeEnabled] = useState(false);
  const [muted, setMuted] = useState(false);
  const [activeDrawer, setActiveDrawer] = useState<DrawerKey>("none");
  const [notice, setNotice] = useState<string | null>(null);

  const messagesRef = useRef<ChatMessage[]>([]);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const loadMemories = useCallback(async () => {
    try {
      const res = await fetch("/api/memory", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        facts: MemoryFact[];
        storageMode: MemoryStorageMode;
      };
      setFacts(data.facts ?? []);
      setStorageMode(data.storageMode ?? "local-json");
    } catch {
      // Ignore silent background fetch failure
    }
  }, []);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/status", { cache: "no-store" });
      if (!res.ok) return;
      setStatus((await res.json()) as IntegrationStatus);
    } catch {
      // Ignore silent background fetch failure
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [memRes, statRes] = await Promise.all([
          fetch("/api/memory", { cache: "no-store" }),
          fetch("/api/status", { cache: "no-store" }),
        ]);
        if (!active) return;
        if (memRes.ok) {
          const data = (await memRes.json()) as {
            facts: MemoryFact[];
            storageMode: MemoryStorageMode;
          };
          setFacts(data.facts ?? []);
          setStorageMode(data.storageMode ?? "local-json");
        }
        if (statRes.ok) {
          setStatus((await statRes.json()) as IntegrationStatus);
        }
      } catch {
        // Ignore silent initial fetch failure
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const sendMessageRef = useRef<(text: string) => Promise<void>>(async () => {});

  const voice = useVoiceAssistant({
    muted,
    wakeEnabled,
    onCommand: (spokenText) => {
      void sendMessageRef.current(spokenText);
    },
  });

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || isThinking) return;

      voice.stopSpeaking();
      setHasError(false);
      setNotice(null);
      setInput("");

      const userMsg: ChatMessage = {
        id: `u_${Date.now()}`,
        role: "user",
        content: text,
        createdAt: new Date().toISOString(),
      };

      const historyPayload = messagesRef.current.slice(-10).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      setMessages((prev) => [...prev, userMsg]);
      setIsThinking(true);

      try {
        const tz =
          Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: text,
            history: historyPayload,
            timeZone: tz,
          }),
        });

        const rawBody = await res.text();
        let data: (ChatResponseBody & { error?: string }) | null = null;
        try {
          data = JSON.parse(rawBody) as ChatResponseBody & { error?: string };
        } catch {
          throw new Error(
            res.ok
              ? "Received unexpected non-JSON response from server."
              : `Request failed (HTTP ${res.status}): ${rawBody.slice(0, 120) || "empty response"}`
          );
        }
        if (!res.ok) {
          throw new Error(data.error || `Request failed (${res.status})`);
        }

        if (data.notice) setNotice(data.notice);

        const assistantId = `a_${Date.now()}`;
        const assistantMsg: ChatMessage = {
          id: assistantId,
          role: "assistant",
          content: data.reply,
          createdAt: new Date().toISOString(),
          mode: data.mode,
          toolCalls: data.toolCalls,
          memoryUpdates: data.memoryUpdates,
        };

        setMessages((prev) => [...prev, assistantMsg]);
        setIsThinking(false);

        if (
          data.memoryUpdates?.length > 0 ||
          data.toolCalls?.some((t) => t.name === "forget_fact" || t.name === "remember_fact")
        ) {
          void loadMemories();
          void loadStatus();
        }

        const source = await voice.speak(data.reply);
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, voiceSource: source } : m))
        );
      } catch (err) {
        const errText =
          err instanceof Error
            ? err.message
            : "Something went wrong reaching Ultron.";
        setHasError(true);
        setIsThinking(false);
        setMessages((prev) => [
          ...prev,
          {
            id: `e_${Date.now()}`,
            role: "assistant",
            content: errText,
            createdAt: new Date().toISOString(),
          },
        ]);
      }
    },
    [isThinking, loadMemories, loadStatus, voice]
  );

  useEffect(() => {
    sendMessageRef.current = sendMessage;
  }, [sendMessage]);

  // Keyboard shortcuts: Escape closes drawers / stops voice; hold Space for PTT outside inputs
  useEffect(() => {
    const isEditable = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (voice.isSpeaking) voice.stopSpeaking();
        else if (voice.isPttActive) voice.stopPushToTalk();
        else if (activeDrawer !== "none") setActiveDrawer("none");
        return;
      }

      if (e.code === "Space" && !e.repeat && !isEditable(e.target) && activeDrawer === "none") {
        e.preventDefault();
        if (!voice.isPttActive && !isThinking) {
          voice.startPushToTalk();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space" && voice.isPttActive) {
        e.preventDefault();
        voice.stopPushToTalk();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [activeDrawer, isThinking, voice]);

  const coreState: CoreState = useMemo(() => {
    if (voice.isSpeaking) return "speaking";
    if (voice.isPttActive) return "listening";
    if (isThinking) return "thinking";
    if (hasError) return "error";
    return "idle";
  }, [hasError, isThinking, voice.isPttActive, voice.isSpeaking]);

  const statusHeadline = useMemo(() => {
    switch (coreState) {
      case "speaking":
        return "Vocalizing";
      case "listening":
        return "Listening";
      case "thinking":
        return "Processing";
      case "error":
        return "Anomaly Detected";
      default:
        return voice.isWakeListening ? "Armed — Say \"Hey Ultron\"" : "Standby";
    }
  }, [coreState, voice.isWakeListening]);

  const lastAssistantMsg = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant") return messages[i];
    }
    return null;
  }, [messages]);

  const latestToolCall = lastAssistantMsg?.toolCalls?.[lastAssistantMsg.toolCalls.length - 1] ?? null;

  const handleCoreClick = () => {
    if (voice.isSpeaking) {
      voice.stopSpeaking();
    } else if (voice.isPttActive) {
      voice.stopPushToTalk();
    } else {
      voice.startPushToTalk();
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const voiceBadgeText = useMemo(() => {
    if (muted) return "Audio output muted";
    if (voice.lastVoiceSource === "elevenlabs") return "Voice: ElevenLabs neural stream";
    if (voice.lastVoiceSource === "browser") return "Voice: Browser SpeechSynthesis fallback";
    if (status?.elevenlabs.configured && status?.elevenlabs.voiceConfigured) {
      return "Voice ready: ElevenLabs TTS";
    }
    return "Voice ready: Browser fallback (add ELEVENLABS_KEY + VOICE_ID)";
  }, [muted, status, voice.lastVoiceSource]);

  return (
    <div className="ultron-shell">
      <header className="hud-header">
        <div className="brand-group">
          <div className="brand-mark" aria-hidden="true" />
          <div className="brand-text">
            <h1 className="brand-title">ULTRON</h1>
            <span className="brand-sub">Personal Neural Voice Assistant</span>
          </div>
        </div>

        <div className="hud-state-strip" aria-live="polite">
          <span className="state-indicator" data-state={coreState} />
          <span>{statusHeadline}</span>
        </div>

        <nav className="hud-nav" aria-label="HUD Panels">
          <button
            type="button"
            id="open-transcript-btn"
            className="nav-btn"
            data-active={activeDrawer === "transcript"}
            onClick={() =>
              setActiveDrawer(activeDrawer === "transcript" ? "none" : "transcript")
            }
          >
            <MessageSquareText size={14} />
            <span className="nav-label">Transcript</span>
            {messages.length > 0 && (
              <span className="nav-count">{messages.length}</span>
            )}
          </button>

          <button
            type="button"
            id="open-memory-btn"
            className="nav-btn"
            data-active={activeDrawer === "memory"}
            onClick={() =>
              setActiveDrawer(activeDrawer === "memory" ? "none" : "memory")
            }
          >
            <Brain size={14} />
            <span className="nav-label">Memory</span>
            <span className="nav-count">{facts.length}</span>
          </button>

          <button
            type="button"
            id="open-systems-btn"
            className="nav-btn"
            data-active={activeDrawer === "systems"}
            onClick={() => {
              setActiveDrawer(activeDrawer === "systems" ? "none" : "systems");
              void loadStatus();
            }}
          >
            <SlidersHorizontal size={14} />
            <span className="nav-label">Systems</span>
          </button>
        </nav>
      </header>

      <main className="stage-layout">
        <section className="core-zone" aria-label="Ultron Voice Core">
          <UltronCore
            state={coreState}
            audioLevelRef={voice.audioLevelRef}
            frequencyBinsRef={voice.frequencyBinsRef}
            onClick={handleCoreClick}
            ariaLabel={
              voice.isSpeaking
                ? "Stop Ultron speaking"
                : voice.isPttActive
                  ? "Stop listening and send command"
                  : "Tap to speak to Ultron"
            }
          />

          <div className="core-status-readout" aria-live="polite">
            <div className="core-state-label">{statusHeadline}</div>

            {voice.interimTranscript ? (
              <div className="core-interim">&ldquo;{voice.interimTranscript}&rdquo;</div>
            ) : lastAssistantMsg ? (
              <p className="core-subtitle">{lastAssistantMsg.content}</p>
            ) : (
              <p className="core-subtitle">
                Awaiting your command. Arm the wake phrase for &ldquo;Hey
                Ultron&rdquo;, hold push-to-talk, or type below.
              </p>
            )}

            {voice.voiceError && (
              <div className="error-banner" style={{ marginTop: "0.25rem" }}>
                {voice.voiceError}
              </div>
            )}

            {notice && !voice.voiceError && (
              <div className="tool-note" style={{ color: "var(--status-demo)" }}>
                {notice}
              </div>
            )}
          </div>

          <div className="voice-controls">
            <button
              type="button"
              id="wake-word-toggle"
              className="ctrl-btn"
              data-active={wakeEnabled}
              onClick={() => setWakeEnabled((v) => !v)}
              disabled={!voice.speechSupported}
              title={
                voice.speechSupported
                  ? 'Toggle continuous "Hey Ultron" wake phrase'
                  : "Web Speech API unavailable in this browser"
              }
            >
              <Radio size={15} />
              <span>{wakeEnabled ? "Wake Armed" : "Wake Phrase"}</span>
            </button>

            <button
              type="button"
              id="push-to-talk-btn"
              className="ctrl-btn primary-ptt"
              data-active={voice.isPttActive}
              onClick={() => {
                if (voice.isSpeaking) voice.stopSpeaking();
                else if (voice.isPttActive) voice.stopPushToTalk();
                else voice.startPushToTalk();
              }}
              disabled={isThinking}
            >
              {voice.isSpeaking ? (
                <>
                  <Square size={14} fill="currentColor" />
                  <span>Stop Voice</span>
                </>
              ) : voice.isPttActive ? (
                <>
                  <MicOff size={16} />
                  <span>Send Speech</span>
                </>
              ) : (
                <>
                  <Mic size={16} />
                  <span>Push to Talk</span>
                </>
              )}
            </button>

            <button
              type="button"
              id="mute-toggle-btn"
              className="ctrl-btn"
              data-active={!muted}
              onClick={() => {
                if (!muted) voice.stopSpeaking();
                setMuted((m) => !m);
              }}
              aria-label={muted ? "Unmute Ultron voice" : "Mute Ultron voice"}
            >
              {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
              <span>{muted ? "Muted" : "Voice On"}</span>
            </button>
          </div>

          <div className="voice-source-hint">{voiceBadgeText}</div>

          {latestToolCall && (
            <div className="inline-result-peek">
              <ToolCard record={latestToolCall} />
            </div>
          )}
        </section>

        <section className="command-dock" aria-label="Command Input">
          <div className="quick-chips">
            {QUICK_PROMPTS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                className="chip-btn"
                onClick={() => void sendMessage(chip.prompt)}
                disabled={isThinking}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <form className="command-form" onSubmit={handleFormSubmit}>
            <input
              id="ultron-command-input"
              type="text"
              className="command-input"
              placeholder='Ask Ultron or say "Remember…"'
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={isThinking}
              autoComplete="off"
            />
            <button
              type="submit"
              id="ultron-send-btn"
              className="send-btn"
              disabled={isThinking || !input.trim()}
              aria-label="Send command"
            >
              <Send size={16} />
            </button>
          </form>
        </section>
      </main>

      <TranscriptDrawer
        open={activeDrawer === "transcript"}
        onClose={() => setActiveDrawer("none")}
        messages={messages}
        onClear={() => setMessages([])}
      />

      <MemoryDrawer
        open={activeDrawer === "memory"}
        onClose={() => setActiveDrawer("none")}
        facts={facts}
        storageMode={storageMode}
        onRefresh={async () => {
          await loadMemories();
          await loadStatus();
        }}
      />

      <SystemsDrawer
        open={activeDrawer === "systems"}
        onClose={() => setActiveDrawer("none")}
        status={status}
        onRefresh={() => {
          void loadStatus();
        }}
        wakeEnabled={wakeEnabled}
        onToggleWake={() => setWakeEnabled((v) => !v)}
        muted={muted}
        onToggleMute={() => {
          if (!muted) voice.stopSpeaking();
          setMuted((m) => !m);
        }}
        speechSupported={voice.speechSupported}
      />
    </div>
  );
}
