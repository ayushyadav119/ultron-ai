"use client";

import { useRef, useState } from "react";
import {
  Brain,
  Check,
  Download,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { MemoryCategory, MemoryFact, MemoryStorageMode } from "@/lib/types";

interface MemoryDrawerProps {
  open: boolean;
  onClose: () => void;
  facts: MemoryFact[];
  storageMode: MemoryStorageMode;
  onRefresh: () => Promise<void>;
}

const CATEGORIES: MemoryCategory[] = [
  "identity",
  "preference",
  "goal",
  "project",
  "context",
];

export function MemoryDrawer({
  open,
  onClose,
  facts,
  storageMode,
  onRefresh,
}: MemoryDrawerProps) {
  const [content, setContent] = useState("");
  const [category, setCategory] = useState<MemoryCategory>("preference");
  const [search, setSearch] = useState("");
  const [filterCat, setFilterCat] = useState<"all" | MemoryCategory>("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const filtered = facts.filter((f) => {
    if (filterCat !== "all" && f.category !== filterCat) return false;
    if (
      search.trim() &&
      !f.content.toLowerCase().includes(search.trim().toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: content.trim(), category }),
      });
      if (!res.ok) throw new Error((await res.json()).error || "Save failed");
      setContent("");
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save memory.");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/memory?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Delete failed");
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete memory.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (id: string) => {
    if (!editDraft.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/memory", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, content: editDraft.trim() }),
      });
      if (!res.ok) throw new Error("Update failed");
      setEditingId(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update memory.");
    } finally {
      setBusy(false);
    }
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify({ facts }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ultron-memory.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as
        | MemoryFact[]
        | { facts?: Array<{ content: string; category?: MemoryCategory }> };
      const list = Array.isArray(parsed) ? parsed : parsed.facts ?? [];
      if (!list.length) throw new Error("No facts found in JSON file.");
      const res = await fetch("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          importFacts: list.map((i) => ({
            content: i.content,
            category: i.category,
          })),
        }),
      });
      if (!res.ok) throw new Error("Import failed");
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid memory JSON.");
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  };

  const storageLabel =
    storageMode === "upstash-kv"
      ? "Upstash / Vercel KV"
      : storageMode === "tmp-json"
        ? "Ephemeral /tmp JSON"
        : "Local JSON (data/memory.json)";

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <aside
        className="drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Long-Term Memory Bank"
      >
        <div className="drawer-header">
          <div className="drawer-title">
            <Brain size={16} color="#ff4455" />
            <span>Memory Bank</span>
          </div>
          <button
            type="button"
            id="close-memory-drawer"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close memory bank"
          >
            <X size={18} />
          </button>
        </div>

        <div className="drawer-body">
          <div className="tool-note">
            Every stored fact below is recalled automatically inside Ultron&apos;s
            system prompt on every chat. Storage: <strong>{storageLabel}</strong>
          </div>

          {error && <div className="error-banner">{error}</div>}

          <form className="memory-form" onSubmit={handleAdd}>
            <textarea
              id="memory-content-input"
              className="field-textarea"
              rows={2}
              placeholder="e.g. I run a tech YouTube channel focused on AI dev tools."
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />
            <div className="field-row">
              <select
                id="memory-category-select"
                className="field-select"
                value={category}
                onChange={(e) => setCategory(e.target.value as MemoryCategory)}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c.charAt(0).toUpperCase() + c.slice(1)}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                id="memory-add-btn"
                className="btn-solid"
                disabled={busy || !content.trim()}
              >
                <Plus size={14} />
                Store Fact
              </button>
            </div>
          </form>

          <div className="field-row">
            <div style={{ position: "relative", flex: 1 }}>
              <Search
                size={13}
                style={{
                  position: "absolute",
                  left: "0.65rem",
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "var(--text-muted)",
                }}
              />
              <input
                type="search"
                id="memory-search-input"
                className="field-input"
                style={{ paddingLeft: "2rem" }}
                placeholder="Search memories…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className="field-select"
              style={{ width: "130px" }}
              value={filterCat}
              onChange={(e) =>
                setFilterCat(e.target.value as "all" | MemoryCategory)
              }
              aria-label="Filter memory category"
            >
              <option value="all">All</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {filtered.length === 0 ? (
            <div className="empty-state">
              {facts.length === 0
                ? 'No facts stored yet. Add one above or say "Remember that I prefer morning meetings."'
                : "No facts match your current filter."}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
              {filtered.map((fact) => (
                <div key={fact.id} className="fact-card">
                  <div className="fact-card-top">
                    <span className="fact-category">
                      {fact.category} · {fact.source}
                    </span>
                    <div style={{ display: "flex", gap: "0.25rem" }}>
                      {editingId === fact.id ? (
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 28, height: 28 }}
                          onClick={() => handleSaveEdit(fact.id)}
                          aria-label="Save edit"
                        >
                          <Check size={14} color="#4ade80" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 28, height: 28 }}
                          onClick={() => {
                            setEditingId(fact.id);
                            setEditDraft(fact.content);
                          }}
                          aria-label="Edit memory"
                        >
                          <Pencil size={13} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 28, height: 28 }}
                        onClick={() => handleDelete(fact.id)}
                        disabled={busy}
                        aria-label="Delete memory"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  {editingId === fact.id ? (
                    <input
                      type="text"
                      className="field-input"
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleSaveEdit(fact.id);
                        if (e.key === "Escape") setEditingId(null);
                      }}
                    />
                  ) : (
                    <div className="fact-content">{fact.content}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="drawer-footer">
          <span className="tool-meta">
            {facts.length} total fact{facts.length === 1 ? "" : "s"}
          </span>
          <div style={{ display: "flex", gap: "0.45rem" }}>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              style={{ display: "none" }}
              onChange={handleImportFile}
            />
            <button
              type="button"
              className="btn-ghost"
              onClick={() => fileInputRef.current?.click()}
              disabled={busy}
            >
              <Upload size={13} />
              Import
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={handleExport}
              disabled={facts.length === 0}
            >
              <Download size={13} />
              Export
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
