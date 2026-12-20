import {
  addMemory,
  deleteMemoryByQuery,
  listMemories,
} from "@/lib/memory/store";
import type { MemoryCategory, MemoryToolResult } from "@/lib/types";

const VALID_CATEGORIES = new Set<MemoryCategory>([
  "identity",
  "preference",
  "goal",
  "project",
  "context",
]);

function normalizeCategory(raw?: string): MemoryCategory {
  if (raw && VALID_CATEGORIES.has(raw as MemoryCategory)) {
    return raw as MemoryCategory;
  }
  return "context";
}

export async function rememberFactTool(input: {
  fact: string;
  category?: string;
}): Promise<MemoryToolResult> {
  const { fact, created, storageMode } = await addMemory({
    content: input.fact,
    category: normalizeCategory(input.category),
    source: "assistant",
  });

  return {
    kind: "memory_update",
    action: "remembered",
    fact,
    message: created
      ? `Stored new memory (${storageMode}): "${fact.content}"`
      : `Memory already stored (${storageMode}): "${fact.content}"`,
    mode: "live",
  };
}

export async function forgetFactTool(input: {
  query: string;
}): Promise<MemoryToolResult> {
  const { deleted } = await deleteMemoryByQuery(input.query);
  if (!deleted) {
    return {
      kind: "memory_update",
      action: "forgotten",
      message: `No memory matched "${input.query}".`,
      mode: "live",
    };
  }
  return {
    kind: "memory_update",
    action: "forgotten",
    fact: deleted,
    message: `Removed memory: "${deleted.content}"`,
    mode: "live",
  };
}

export async function listMemoriesTool(): Promise<MemoryToolResult> {
  const { facts, storageMode } = await listMemories();
  return {
    kind: "memory_update",
    action: "listed",
    facts,
    message: `${facts.length} long-term fact${facts.length === 1 ? "" : "s"} recalled (${storageMode}).`,
    mode: "live",
  };
}
