import { NextResponse } from "next/server";
import { getGeminiConfig } from "@/lib/gemini";
import { listMemories } from "@/lib/memory/store";
import { isCalendarConfigured } from "@/lib/tools/calendar";
import { getStockProvider } from "@/lib/tools/stocks";
import { isYouTubeConfigured } from "@/lib/tools/youtube";
import type { IntegrationStatus } from "@/lib/types";

export async function GET() {
  try {
    const { facts, storageMode } = await listMemories();
    const gemini = getGeminiConfig();
    const status: IntegrationStatus = {
      gemini,
      elevenlabs: {
        configured: Boolean(
          process.env.ELEVENLABS_KEY || process.env.ELEVENLABS_API_KEY
        ),
        voiceConfigured: Boolean(
          process.env.VOICE_ID || process.env.ELEVENLABS_VOICE_ID
        ),
        model: process.env.ELEVENLABS_MODEL_ID || "eleven_turbo_v2_5",
      },
      youtube: {
        configured: isYouTubeConfigured(),
        hasChannelId: Boolean(process.env.YOUTUBE_CHANNEL_ID),
      },
      calendar: {
        configured: isCalendarConfigured(),
        calendarId: process.env.GOOGLE_CALENDAR_ID || "primary",
      },
      stocks: getStockProvider(),
      memory: {
        storageMode,
        factCount: facts.length,
      },
    };

    return NextResponse.json(status, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[/api/status] error:", err);
    return NextResponse.json(
      { error: "Unable to read system status" },
      { status: 500 }
    );
  }
}
