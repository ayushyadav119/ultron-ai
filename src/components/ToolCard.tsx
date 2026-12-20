"use client";

import {
  AlertTriangle,
  Brain,
  Calendar,
  Lightbulb,
  MessageSquare,
  PlaySquare,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { ToolCallRecord } from "@/lib/types";

function formatNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

function formatDateTime(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ToolCard({ record }: { record: ToolCallRecord }) {
  const { result } = record;

  if (result.kind === "youtube_stats") {
    return (
      <div className="tool-card">
        <div className="tool-card-header">
          <div className="tool-card-title">
            <PlaySquare size={15} color="#ff4455" />
            <span>{result.channelTitle}</span>
          </div>
          <span className="mode-tag" data-mode={result.mode}>
            {result.mode}
          </span>
        </div>

        <div className="metric-row">
          <div className="metric-cell">
            <div className="metric-label">Subscribers</div>
            <div className="metric-value">{formatNumber(result.subscribers)}</div>
          </div>
          <div className="metric-cell">
            <div className="metric-label">Total Views</div>
            <div className="metric-value">{formatNumber(result.totalViews)}</div>
          </div>
          <div className="metric-cell">
            <div className="metric-label">Videos</div>
            <div className="metric-value">{result.videoCount}</div>
          </div>
        </div>

        {result.recentVideos.length > 0 && (
          <div className="tool-list">
            {result.recentVideos.slice(0, 3).map((v) => (
              <div key={v.id} className="tool-list-item">
                <div className="tool-item-top">
                  <span>{v.title}</span>
                </div>
                <div className="tool-meta">
                  {formatNumber(v.views)} views · {formatNumber(v.likes)} likes ·{" "}
                  {v.comments} comments
                </div>
              </div>
            ))}
          </div>
        )}

        {result.note && <div className="tool-note">{result.note}</div>}
      </div>
    );
  }

  if (result.kind === "youtube_comments") {
    return (
      <div className="tool-card">
        <div className="tool-card-header">
          <div className="tool-card-title">
            <MessageSquare size={15} color="#ff4455" />
            <span>Latest YouTube Comments</span>
          </div>
          <span className="mode-tag" data-mode={result.mode}>
            {result.mode}
          </span>
        </div>

        <div className="tool-list">
          {result.comments.map((c) => (
            <div key={c.id} className="tool-list-item">
              <div className="tool-item-top">
                <span>{c.author}</span>
                <span className="tool-meta">{formatDateTime(c.publishedAt)}</span>
              </div>
              <div style={{ color: "var(--text-secondary)" }}>{c.text}</div>
              <div className="tool-meta">
                {c.videoTitle ? `${c.videoTitle} · ` : ""}
                {c.likeCount} likes
              </div>
            </div>
          ))}
        </div>

        {result.note && <div className="tool-note">{result.note}</div>}
      </div>
    );
  }

  if (result.kind === "youtube_ideas") {
    return (
      <div className="tool-card">
        <div className="tool-card-header">
          <div className="tool-card-title">
            <Lightbulb size={15} color="#ff7e75" />
            <span>Upload Ideas</span>
          </div>
          <span className="mode-tag" data-mode={result.mode}>
            {result.mode}
          </span>
        </div>

        <div className="tool-meta">{result.channelSummary}</div>

        <div className="tool-list">
          {result.ideas.map((idea, idx) => (
            <div key={`${idea.title}-${idx}`} className="tool-list-item">
              <div className="tool-item-top">
                <span>{idea.title}</span>
              </div>
              <div style={{ color: "var(--text-secondary)", fontSize: "0.8rem" }}>
                Hook: {idea.hook}
              </div>
              <div className="tool-meta">
                {idea.format} · {idea.rationale}
              </div>
            </div>
          ))}
        </div>

        {result.note && <div className="tool-note">{result.note}</div>}
      </div>
    );
  }

  if (result.kind === "calendar_list") {
    return (
      <div className="tool-card">
        <div className="tool-card-header">
          <div className="tool-card-title">
            <Calendar size={15} color="#ff4455" />
            <span>Upcoming Meetings ({result.timeRangeLabel})</span>
          </div>
          <span className="mode-tag" data-mode={result.mode}>
            {result.mode}
          </span>
        </div>

        {result.events.length === 0 ? (
          <div className="tool-note">No upcoming events in this window.</div>
        ) : (
          <div className="tool-list">
            {result.events.map((evt) => (
              <div key={evt.id} className="tool-list-item">
                <div className="tool-item-top">
                  <span>{evt.summary}</span>
                  <span className="tool-meta">{formatDateTime(evt.start)}</span>
                </div>
                {(evt.location || evt.description) && (
                  <div className="tool-meta">
                    {[evt.location, evt.description].filter(Boolean).join(" · ")}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {result.note && <div className="tool-note">{result.note}</div>}
      </div>
    );
  }

  if (result.kind === "calendar_create") {
    return (
      <div className="tool-card">
        <div className="tool-card-header">
          <div className="tool-card-title">
            <Calendar size={15} color="#4ade80" />
            <span>Meeting Scheduled</span>
          </div>
          <span className="mode-tag" data-mode={result.mode}>
            {result.mode}
          </span>
        </div>

        <div className="tool-list-item">
          <div className="tool-item-top">
            <span>{result.event.summary}</span>
          </div>
          <div className="tool-meta">
            {formatDateTime(result.event.start)} → {formatDateTime(result.event.end)}
          </div>
          {result.event.location && (
            <div className="tool-meta">{result.event.location}</div>
          )}
        </div>

        {result.note && <div className="tool-note">{result.note}</div>}
      </div>
    );
  }

  if (result.kind === "stock_quote") {
    const up = result.change >= 0;
    return (
      <div className="tool-card">
        <div className="tool-card-header">
          <div className="tool-card-title">
            {up ? (
              <TrendingUp size={15} color="#4ade80" />
            ) : (
              <TrendingDown size={15} color="#ff4455" />
            )}
            <span>
              {result.symbol} · {result.companyName}
            </span>
          </div>
          <span className="mode-tag" data-mode={result.mode}>
            {result.mode}
          </span>
        </div>

        <div className="stock-price-row">
          <div className="stock-price">
            {result.currency} {result.price.toFixed(2)}
          </div>
          <div className="stock-delta" data-dir={up ? "up" : "down"}>
            {up ? "+" : ""}
            {result.change.toFixed(2)} ({up ? "+" : ""}
            {result.changePercent.toFixed(2)}%)
          </div>
        </div>

        <div className="metric-row">
          <div className="metric-cell">
            <div className="metric-label">Open</div>
            <div className="metric-value">{result.open.toFixed(2)}</div>
          </div>
          <div className="metric-cell">
            <div className="metric-label">High</div>
            <div className="metric-value">{result.high.toFixed(2)}</div>
          </div>
          <div className="metric-cell">
            <div className="metric-label">Low</div>
            <div className="metric-value">{result.low.toFixed(2)}</div>
          </div>
        </div>

        <div className="tool-list">
          {result.analysisPoints.map((pt, i) => (
            <div key={i} className="tool-note" style={{ color: "var(--text-secondary)" }}>
              • {pt}
            </div>
          ))}
        </div>

        <div className="stock-disclaimer">
          {result.disclaimer} ({result.source})
        </div>
      </div>
    );
  }

  if (result.kind === "memory_update") {
    return (
      <div className="tool-card">
        <div className="tool-card-header">
          <div className="tool-card-title">
            <Brain size={15} color="#ff7e75" />
            <span>Memory {result.action}</span>
          </div>
          <span className="mode-tag" data-mode="live">
            saved
          </span>
        </div>
        <div style={{ fontSize: "0.84rem", color: "var(--text-secondary)" }}>
          {result.message}
        </div>
      </div>
    );
  }

  return (
    <div className="tool-card">
      <div className="tool-card-header">
        <div className="tool-card-title">
          <AlertTriangle size={15} color="#f59e0b" />
          <span>{result.tool} Error</span>
        </div>
      </div>
      <div className="tool-note" style={{ color: "#ffc5c9" }}>
        {result.message}
      </div>
    </div>
  );
}
