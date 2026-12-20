"use client";

import { RefreshCw, SlidersHorizontal, X } from "lucide-react";
import type { IntegrationStatus } from "@/lib/types";

interface SystemsDrawerProps {
  open: boolean;
  onClose: () => void;
  status: IntegrationStatus | null;
  onRefresh: () => void;
  wakeEnabled: boolean;
  onToggleWake: () => void;
  muted: boolean;
  onToggleMute: () => void;
  speechSupported: boolean;
}

export function SystemsDrawer({
  open,
  onClose,
  status,
  onRefresh,
  wakeEnabled,
  onToggleWake,
  muted,
  onToggleMute,
  speechSupported,
}: SystemsDrawerProps) {
  if (!open) return null;

  const rows = status
    ? [
        {
          name: "Gemini Brain",
          detail: status.gemini.configured
            ? `Model: ${status.gemini.model}`
            : "Set GEMINI_KEY for live tool-calling brain",
          live: status.gemini.configured,
          badge: status.gemini.configured ? "live" : "demo",
        },
        {
          name: "ElevenLabs Voice",
          detail:
            status.elevenlabs.configured && status.elevenlabs.voiceConfigured
              ? `Model: ${status.elevenlabs.model}`
              : "Set ELEVENLABS_KEY + VOICE_ID (browser TTS active)",
          live:
            status.elevenlabs.configured && status.elevenlabs.voiceConfigured,
          badge:
            status.elevenlabs.configured && status.elevenlabs.voiceConfigured
              ? "live"
              : "demo",
        },
        {
          name: "YouTube Data API",
          detail: status.youtube.configured
            ? "Stats, comments & upload ideas connected"
            : "Set YOUTUBE_API_KEY + YOUTUBE_CHANNEL_ID",
          live: status.youtube.configured,
          badge: status.youtube.configured ? "live" : "demo",
        },
        {
          name: "Google Calendar",
          detail: status.calendar.configured
            ? `Calendar: ${status.calendar.calendarId}`
            : "Set Google OAuth refresh token vars",
          live: status.calendar.configured,
          badge: status.calendar.configured ? "live" : "demo",
        },
        {
          name: "Stock Market Quotes",
          detail: `Provider: ${status.stocks.provider} (info only)`,
          live: status.stocks.configured,
          badge: "live",
        },
        {
          name: "Long-Term Memory",
          detail: `${status.memory.factCount} facts · ${status.memory.storageMode}`,
          live: true,
          badge: "live",
        },
      ]
    : [];

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <aside
        className="drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-label="System Diagnostics and Voice Settings"
      >
        <div className="drawer-header">
          <div className="drawer-title">
            <SlidersHorizontal size={16} color="#ff4455" />
            <span>Systems</span>
          </div>
          <button
            type="button"
            id="close-systems-drawer"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close systems drawer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="drawer-body">
          <div style={{ display: "flex", flexDirection: "column", gap: "0.55rem" }}>
            <div className="sys-row">
              <div>
                <div className="sys-name">Wake Phrase (&ldquo;Hey Ultron&rdquo;)</div>
                <div className="sys-detail">
                  {speechSupported
                    ? "Continuous Web Speech API listener"
                    : "Unsupported in this browser (use Chrome/Edge)"}
                </div>
              </div>
              <button
                type="button"
                className="btn-ghost"
                onClick={onToggleWake}
                disabled={!speechSupported}
              >
                {wakeEnabled ? "Armed" : "Off"}
              </button>
            </div>

            <div className="sys-row">
              <div>
                <div className="sys-name">Vocal Output</div>
                <div className="sys-detail">
                  ElevenLabs stream with SpeechSynthesis fallback
                </div>
              </div>
              <button type="button" className="btn-ghost" onClick={onToggleMute}>
                {muted ? "Muted" : "Active"}
              </button>
            </div>
          </div>

          <div
            className="tool-meta"
            style={{ marginTop: "0.5rem", letterSpacing: "0.14em" }}
          >
            INTEGRATION TELEMETRY
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "0.55rem" }}>
            {rows.map((r) => (
              <div key={r.name} className="sys-row">
                <div>
                  <div className="sys-name">{r.name}</div>
                  <div className="sys-detail">{r.detail}</div>
                </div>
                <span className="mode-tag" data-mode={r.badge}>
                  {r.live ? "Live" : "Preview"}
                </span>
              </div>
            ))}
          </div>

          <div className="tool-note">
            Shortcuts: Hold <strong>Space</strong> (outside text inputs) for
            push-to-talk, click the core or press <strong>Escape</strong> to
            silence Ultron immediately.
          </div>
        </div>

        <div className="drawer-footer">
          <span className="tool-meta">Keys remain server-side only</span>
          <button type="button" className="btn-ghost" onClick={onRefresh}>
            <RefreshCw size={13} />
            Refresh
          </button>
        </div>
      </aside>
    </>
  );
}
