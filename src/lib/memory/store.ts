import { promises as fs } from "fs";
import path from "path";
import crypto from "crypto";
import type { MemoryCategory, MemoryFact, MemoryStorageMode } from "@/lib/types";

const KV_KEY = "ultron:long_term_memory:v1";

interface MemoryFileEnvelope {
  version: number;
  updatedAt: string;
  facts: MemoryFact[];
}

function getKvConfig(): { url: string; token: string } | null {
  const url =
    process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "";
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "";
  if (url && token) {
    return { url: url.replace(/\/$/, ""), token };
  }
  return null;
}

function getPreferredFilePath(): { filePath: string; mode: MemoryStorageMode } {
  if (process.env.MEMORY_FILE_PATH) {
    return {
      filePath: path.resolve(process.env.MEMORY_FILE_PATH),
      mode: process.env.MEMORY_FILE_PATH.startsWith("/tmp")
        ? "tmp-json"
        : "local-json",
    };
  }
  if (process.env.VERCEL === "1" || process.env.VERCEL_ENV) {
    return {
      filePath: "/tmp/ultron-memory.json",
      mode: "tmp-json",
    };
  }
  return {
    filePath: path.join(process.cwd(), "data", "memory.json"),
    mode: "local-json",
  };
}

export function getMemoryStorageMode(): MemoryStorageMode {
  if (getKvConfig()) return "upstash-kv";
  return getPreferredFilePath().mode;
}

async function kvGet(): Promise<MemoryFact[] | null> {
  const kv = getKvConfig();
  if (!kv) return null;
  const res = await fetch(`${kv.url}/get/${encodeURIComponent(KV_KEY)}`, {
    headers: { Authorization: `Bearer ${kv.token}` },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`KV read failed (${res.status})`);
  }
  const data = (await res.json()) as { result?: string | null };
  if (!data.result) return [];
  const parsed = JSON.parse(data.result) as MemoryFileEnvelope | MemoryFact[];
  return Array.isArray(parsed) ? parsed : parsed.facts ?? [];
}

async function kvSet(facts: MemoryFact[]): Promise<void> {
  const kv = getKvConfig();
  if (!kv) return;
  const envelope: MemoryFileEnvelope = {
    version: 1,
    updatedAt: new Date().toISOString(),
    facts,
  };
  const res = await fetch(`${kv.url}/set/${encodeURIComponent(KV_KEY)}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${kv.token}`,
      "Content-Type": "text/plain",
    },
    body: JSON.stringify(envelope),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`KV write failed (${res.status})`);
  }
}

async function ensureFileAndRead(filePath: string): Promise<MemoryFact[]> {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const parsed = JSON.parse(raw) as MemoryFileEnvelope | MemoryFact[];
    return Array.isArray(parsed) ? parsed : parsed.facts ?? [];
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT") {
      return [];
    }
    throw err;
  }
}

async function writeFactsFile(filePath: string, facts: MemoryFact[]): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const envelope: MemoryFileEnvelope = {
    version: 1,
    updatedAt: new Date().toISOString(),
    facts,
  };
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(envelope, null, 2), "utf8");
  await fs.rename(tmpPath, filePath);
}

// Track fallback if local filesystem is read-only (e.g., serverless container)
let forcedTmpFallback = false;

export async function listMemories(): Promise<{
  facts: MemoryFact[];
  storageMode: MemoryStorageMode;
}> {
  if (getKvConfig()) {
    const facts = await kvGet();
    return { facts: facts ?? [], storageMode: "upstash-kv" };
  }

  const preferred = getPreferredFilePath();
  if (forcedTmpFallback) {
    const facts = await ensureFileAndRead("/tmp/ultron-memory.json");
    return { facts, storageMode: "tmp-json" };
  }

  try {
    const facts = await ensureFileAndRead(preferred.filePath);
    return { facts, storageMode: preferred.mode };
  } catch {
    forcedTmpFallback = true;
    const facts = await ensureFileAndRead("/tmp/ultron-memory.json");
    return { facts, storageMode: "tmp-json" };
  }
}

async function saveAllMemories(facts: MemoryFact[]): Promise<MemoryStorageMode> {
  if (getKvConfig()) {
    await kvSet(facts);
    return "upstash-kv";
  }

  const preferred = getPreferredFilePath();
  if (!forcedTmpFallback) {
    try {
      await writeFactsFile(preferred.filePath, facts);
      return preferred.mode;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === "EROFS" || code === "EACCES" || code === "EPERM") {
        forcedTmpFallback = true;
      } else {
        throw err;
      }
    }
  }

  await writeFactsFile("/tmp/ultron-memory.json", facts);
  return "tmp-json";
}

function normalizeContent(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

export async function addMemory(input: {
  content: string;
  category?: MemoryCategory;
  source?: MemoryFact["source"];
}): Promise<{ fact: MemoryFact; created: boolean; storageMode: MemoryStorageMode }> {
  const content = normalizeContent(input.content);
  if (!content) {
    throw new Error("Memory content cannot be empty.");
  }

  const { facts } = await listMemories();
  const existing = facts.find(
    (f) => f.content.toLowerCase() === content.toLowerCase()
  );

  const now = new Date().toISOString();
  if (existing) {
    existing.updatedAt = now;
    if (input.category) existing.category = input.category;
    const storageMode = await saveAllMemories(facts);
    return { fact: existing, created: false, storageMode };
  }

  const fact: MemoryFact = {
    id: `mem_${crypto.randomBytes(6).toString("hex")}`,
    category: input.category ?? "context",
    content,
    source: input.source ?? "user",
    createdAt: now,
    updatedAt: now,
  };

  const nextFacts = [fact, ...facts];
  const storageMode = await saveAllMemories(nextFacts);
  return { fact, created: true, storageMode };
}

export async function updateMemory(
  id: string,
  patch: { content?: string; category?: MemoryCategory }
): Promise<{ fact: MemoryFact | null; storageMode: MemoryStorageMode }> {
  const { facts, storageMode: currentMode } = await listMemories();
  const index = facts.findIndex((f) => f.id === id);
  if (index === -1) {
    return { fact: null, storageMode: currentMode };
  }

  const updated: MemoryFact = {
    ...facts[index],
    ...(patch.content !== undefined
      ? { content: normalizeContent(patch.content) }
      : {}),
    ...(patch.category !== undefined ? { category: patch.category } : {}),
    updatedAt: new Date().toISOString(),
  };

  if (!updated.content) {
    throw new Error("Memory content cannot be empty.");
  }

  facts[index] = updated;
  const storageMode = await saveAllMemories(facts);
  return { fact: updated, storageMode };
}

export async function deleteMemoryById(
  id: string
): Promise<{ deleted: MemoryFact | null; storageMode: MemoryStorageMode }> {
  const { facts, storageMode: currentMode } = await listMemories();
  const index = facts.findIndex((f) => f.id === id);
  if (index === -1) {
    return { deleted: null, storageMode: currentMode };
  }

  const [deleted] = facts.splice(index, 1);
  const storageMode = await saveAllMemories(facts);
  return { deleted, storageMode };
}

export async function deleteMemoryByQuery(
  query: string
): Promise<{ deleted: MemoryFact | null; storageMode: MemoryStorageMode }> {
  const q = query.trim().toLowerCase();
  if (!q) {
    return { deleted: null, storageMode: getMemoryStorageMode() };
  }

  const { facts, storageMode: currentMode } = await listMemories();
  const index = facts.findIndex(
    (f) => f.id.toLowerCase() === q || f.content.toLowerCase().includes(q)
  );
  if (index === -1) {
    return { deleted: null, storageMode: currentMode };
  }

  const [deleted] = facts.splice(index, 1);
  const storageMode = await saveAllMemories(facts);
  return { deleted, storageMode };
}

export async function importMemories(
  incoming: Array<{ content: string; category?: MemoryCategory }>
): Promise<{ importedCount: number; totalCount: number; storageMode: MemoryStorageMode }> {
  const { facts } = await listMemories();
  const existingSet = new Set(facts.map((f) => f.content.toLowerCase()));
  const now = new Date().toISOString();
  const additions: MemoryFact[] = [];

  for (const item of incoming) {
    const content = normalizeContent(item.content ?? "");
    if (!content || existingSet.has(content.toLowerCase())) continue;
    existingSet.add(content.toLowerCase());
    additions.push({
      id: `mem_${crypto.randomBytes(6).toString("hex")}`,
      category: item.category ?? "context",
      content,
      source: "import",
      createdAt: now,
      updatedAt: now,
    });
  }

  const nextFacts = [...additions, ...facts];
  const storageMode = await saveAllMemories(nextFacts);
  return {
    importedCount: additions.length,
    totalCount: nextFacts.length,
    storageMode,
  };
}

export function formatMemoriesForPrompt(facts: MemoryFact[]): string {
  if (!facts.length) {
    return "No long-term facts stored yet.";
  }

  const grouped = new Map<string, string[]>();
  for (const fact of facts) {
    const list = grouped.get(fact.category) ?? [];
    list.push(`- [${fact.id}] ${fact.content}`);
    grouped.set(fact.category, list);
  }

  const sections: string[] = [];
  for (const [category, items] of grouped.entries()) {
    sections.push(`${category.toUpperCase()}:\n${items.join("\n")}`);
  }
  return sections.join("\n\n");
}
