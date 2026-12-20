import { NextResponse } from "next/server";
import { z } from "zod";
import {
  addMemory,
  deleteMemoryById,
  importMemories,
  listMemories,
  updateMemory,
} from "@/lib/memory/store";

const categorySchema = z.enum([
  "identity",
  "preference",
  "goal",
  "project",
  "context",
]);

const createSchema = z.object({
  content: z.string().trim().min(1).max(600),
  category: categorySchema.optional(),
});

const importSchema = z.object({
  importFacts: z.array(
    z.object({
      content: z.string().trim().min(1).max(600),
      category: categorySchema.optional(),
    })
  ),
});

const patchSchema = z.object({
  id: z.string().trim().min(1),
  content: z.string().trim().min(1).max(600).optional(),
  category: categorySchema.optional(),
});

export async function GET() {
  try {
    const data = await listMemories();
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[/api/memory GET] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to read memories" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const raw = await request.json();

    if (raw && Array.isArray(raw.importFacts)) {
      const parsedImport = importSchema.safeParse(raw);
      if (!parsedImport.success) {
        return NextResponse.json(
          { error: "Invalid import payload" },
          { status: 400 }
        );
      }
      const res = await importMemories(parsedImport.data.importFacts);
      return NextResponse.json(res, {
        headers: { "Cache-Control": "no-store" },
      });
    }

    const parsed = createSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Memory content is required (max 600 chars)" },
        { status: 400 }
      );
    }

    const res = await addMemory({
      content: parsed.data.content,
      category: parsed.data.category,
      source: "user",
    });
    return NextResponse.json(res, {
      status: res.created ? 201 : 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[/api/memory POST] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save memory" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const raw = await request.json();
    const parsed = patchSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid memory update payload" },
        { status: 400 }
      );
    }

    const res = await updateMemory(parsed.data.id, {
      content: parsed.data.content,
      category: parsed.data.category,
    });
    if (!res.fact) {
      return NextResponse.json({ error: "Memory not found" }, { status: 404 });
    }
    return NextResponse.json(res, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[/api/memory PATCH] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update memory" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const url = new URL(request.url);
    const id = url.searchParams.get("id")?.trim();
    if (!id) {
      return NextResponse.json(
        { error: "Query parameter ?id= is required" },
        { status: 400 }
      );
    }

    const res = await deleteMemoryById(id);
    if (!res.deleted) {
      return NextResponse.json({ error: "Memory not found" }, { status: 404 });
    }
    return NextResponse.json(res, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[/api/memory DELETE] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete memory" },
      { status: 500 }
    );
  }
}
