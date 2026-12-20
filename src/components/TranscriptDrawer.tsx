"use client";

import { MessageSquareText, Trash2, X } from "lucide-react";
import type { ChatMessage } from "@/lib/types";
import { ToolCard } from "./ToolCard";

interface TranscriptDrawerProps {
  open: boolean;
  onClose: () => void;
  messages: ChatMessage[];
  onClear: () => void;
}

export function TranscriptDrawer({
  open,
  onClose,
  messages,
  onClear,
}: TranscriptDrawerProps) {
  if (!open) return null;

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <aside
        className="drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Conversation Transcript"
      >
        <div className="drawer-header">
          <div className="drawer-title">
            <MessageSquareText size={16} color="#ff4455" />
            <span>Transcript</span>
          </div>
          <button
            type="button"
            id="close-transcript-drawer"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close transcript"
          >
            <X size={18} />
          </button>
        </div>

        <div className="drawer-body">
          {messages.length === 0 ? (
            <div className="empty-state">
              No exchanges yet. Say <strong>&ldquo;Hey Ultron&rdquo;</strong>, hold
              the talk button, or enter a command below to start a session.
            </div>
          ) : (
            messages.map((msg) => (
              <div key={msg.id} className="msg-block">
                <div
                  className="msg-meta"
                  style={{
                    justifyContent:
                      msg.role === "user" ? "flex-end" : "flex-start",
                  }}
                >
                  <span>{msg.role === "user" ? "You" : "Ultron"}</span>
                  <span>
                    {new Date(msg.createdAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                  {msg.mode && (
                    <span className="mode-tag" data-mode={msg.mode}>
                      {msg.mode}
                    </span>
                  )}
                  {msg.voiceSource && msg.voiceSource !== "muted" && (
                    <span>· {msg.voiceSource}</span>
                  )}
                </div>

                <div className="msg-bubble" data-role={msg.role}>
                  {msg.content}
                </div>

                {msg.toolCalls && msg.toolCalls.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.55rem" }}>
                    {msg.toolCalls.map((tc) => (
                      <ToolCard key={tc.id} record={tc} />
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        <div className="drawer-footer">
          <span className="tool-meta">
            {messages.length} message{messages.length === 1 ? "" : "s"}
          </span>
          <button
            type="button"
            id="clear-transcript-btn"
            className="btn-ghost"
            onClick={onClear}
            disabled={messages.length === 0}
          >
            <Trash2 size={13} />
            Clear Log
          </button>
        </div>
      </aside>
    </>
  );
}
