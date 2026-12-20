import { NextResponse } from "next/server";
import { z } from "zod";

const ttsSchema = z.object({
  text: z.string().trim().min(1).max(2500),
});

function sanitizeForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#+\s*/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

export async function POST(request: Request) {
  const apiKey = process.env.ELEVENLABS_KEY || process.env.ELEVENLABS_API_KEY;
  const voiceId = process.env.VOICE_ID || process.env.ELEVENLABS_VOICE_ID;
  const modelId = process.env.ELEVENLABS_MODEL_ID || "eleven_turbo_v2_5";

  if (!apiKey || !voiceId) {
    return NextResponse.json(
      {
        fallback: true,
        reason: !apiKey
          ? "ELEVENLABS_KEY is not configured."
          : "VOICE_ID is not configured.",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const raw = await request.json();
    const parsed = ttsSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid TTS payload" },
        { status: 400 }
      );
    }

    const spokenText = sanitizeForSpeech(parsed.data.text);
    if (!spokenText) {
      return NextResponse.json(
        { fallback: true, reason: "Nothing speakable after sanitizing text." },
        { status: 400 }
      );
    }

    const upstream = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}/stream?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text: spokenText,
          model_id: modelId,
          voice_settings: {
            stability: 0.45,
            similarity_boost: 0.8,
            style: 0.35,
            use_speaker_boost: true,
          },
        }),
        cache: "no-store",
      }
    );

    if (!upstream.ok || !upstream.body) {
      const detail = await upstream.text().catch(() => "");
      console.error("[/api/tts] ElevenLabs error:", upstream.status, detail.slice(0, 200));
      return NextResponse.json(
        {
          fallback: true,
          reason: `ElevenLabs returned HTTP ${upstream.status}`,
        },
        { status: 502, headers: { "Cache-Control": "no-store" } }
      );
    }

    return new Response(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
        "X-Voice-Source": "elevenlabs",
      },
    });
  } catch (err) {
    console.error("[/api/tts] error:", err);
    return NextResponse.json(
      {
        fallback: true,
        reason: err instanceof Error ? err.message : "TTS synthesis failed",
      },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }
}
