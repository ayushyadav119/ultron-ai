import { NextResponse } from "next/server";
import { z } from "zod";
import { runUltronChat } from "@/lib/gemini";

const chatSchema = z.object({
  message: z.string().trim().min(1, "Message is required").max(4000),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(4000),
      })
    )
    .max(30)
    .optional(),
  timeZone: z.string().max(100).optional(),
});

export async function POST(request: Request) {
  try {
    const raw = await request.json();
    const parsed = chatSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid request payload",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const result = await runUltronChat(parsed.data);
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[/api/chat] error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Ultron encountered an unexpected error processing your request.",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
