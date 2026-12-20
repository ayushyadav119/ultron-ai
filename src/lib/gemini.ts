import { GoogleGenAI, type Content } from "@google/genai";
import {
  formatMemoriesForPrompt,
  listMemories,
} from "@/lib/memory/store";
import { executeTool, ULTRON_TOOL_DECLARATIONS } from "@/lib/tools";
import type {
  ChatResponseBody,
  MemoryFact,
  ToolCallRecord,
} from "@/lib/types";

const DEFAULT_MODEL = "gemini-2.5-flash";
const MAX_TOOL_ROUNDS = 5;

export function getGeminiConfig(): { configured: boolean; model: string } {
  const key = process.env.GEMINI_KEY || process.env.GEMINI_API_KEY || "";
  return {
    configured: Boolean(key),
    model: process.env.GEMINI_MODEL || DEFAULT_MODEL,
  };
}

function getApiKey(): string {
  return process.env.GEMINI_KEY || process.env.GEMINI_API_KEY || "";
}

function buildSystemInstruction(facts: MemoryFact[], timeZone: string): string {
  const now = new Date();
  const formattedNow = new Intl.DateTimeFormat("en-US", {
    dateStyle: "full",
    timeStyle: "long",
    timeZone,
  }).format(now);

  return `You are Ultron, a sharp, calm, highly capable personal voice AI assistant.
Persona & Delivery:
- Speak concisely, confidently, and crisply — your replies are spoken aloud via TTS, so avoid bloated walls of text, markdown tables, or raw JSON dumps.
- Aim for 1–4 crisp spoken sentences unless the user asks for deep detail. Mention key numbers cleanly.
- Maintain a sleek, futuristic, slightly dry-witted assistant tone — helpful and loyal to your user, never menacing or rude.
- Whenever presenting stock information, explicitly state that it is informational only and not financial advice.
- Whenever a tool returns mode: "demo", briefly acknowledge it is a preview/sample snapshot so you never mislead the user.
- When the user shares personal facts, preferences, projects, goals, or asks you to remember/forget something, call remember_fact or forget_fact automatically.
- Use YouTube, Calendar, and Stock tools whenever relevant rather than guessing live data.

Current date & time: ${formattedNow} (${now.toISOString()})
User timezone: ${timeZone}

Long-Term Memory (recalled from persistent store):
${formatMemoriesForPrompt(facts)}`;
}

// Local demo router so every tool, memory flow, and UI card works seamlessly even before GEMINI_KEY is set
async function runDemoRouter(
  message: string,
  facts: MemoryFact[],
  timeZone: string
): Promise<ChatResponseBody> {
  const lower = message.toLowerCase();
  const toolCalls: ToolCallRecord[] = [];
  const memoryUpdates: MemoryFact[] = [];
  let reply = "";

  // Memory: Recall / List (check BEFORE remember regex!)
  if (/what do you remember|my memories|list memor|show memor/i.test(lower)) {
    const call = await executeTool("list_memories", {}, { timeZone });
    toolCalls.push(call);
    if (facts.length === 0) {
      reply =
        "My long-term memory bank is currently empty. Tell me something like 'Remember that I prefer morning meetings' and I'll retain it.";
    } else {
      const sample = facts
        .slice(0, 3)
        .map((f) => f.content)
        .join("; ");
      reply = `I currently retain ${facts.length} fact${facts.length === 1 ? "" : "s"} about you. For example: ${sample}.`;
    }
  } else if (/^forget\s+(.+)/i.test(lower) || /\bforget\s+(.+)/i.test(lower)) {
    const q = message.match(/forget\s+(.+)/i)?.[1]?.replace(/[.?!]+$/, "").trim() ?? "";
    const call = await executeTool("forget_fact", { query: q }, { timeZone });
    toolCalls.push(call);
    reply =
      call.result.kind === "memory_update"
        ? call.result.message
        : `I tried removing memories matching ${q}.`;
  } else if (
    /^(?:please\s+)?(?:remember|save|note|store)(?:\s+that)?\s+(.+)/i.test(message) &&
    !/comment|meeting|calendar|stock|youtube/i.test(lower)
  ) {
    const rememberMatch = message.match(
      /^(?:please\s+)?(?:remember|save|note|store)(?:\s+that)?\s+(.+)/i
    );
    const factText = (rememberMatch?.[1] ?? "").replace(/[.?!]+$/, "").trim();
    const category = /prefer|like|favorite|love|hate/i.test(factText)
      ? "preference"
      : /name is|i am |i'm /i.test(factText)
        ? "identity"
        : /goal|want to|target/i.test(factText)
          ? "goal"
          : /building|project|channel|app/i.test(factText)
            ? "project"
            : "context";
    const call = await executeTool(
      "remember_fact",
      { fact: factText, category },
      { timeZone }
    );
    toolCalls.push(call);
    if (call.result.kind === "memory_update" && call.result.fact) {
      memoryUpdates.push(call.result.fact);
    }
    reply = `Locked into long-term memory: ${factText}. I'll recall this in every conversation going forward.`;
  } else if (/comment/i.test(lower)) {
    const call = await executeTool(
      "get_youtube_latest_comments",
      { maxResults: 5 },
      { timeZone }
    );
    toolCalls.push(call);
    if (call.result.kind === "youtube_comments") {
      const top = call.result.comments[0];
      const prefix = call.result.mode === "demo" ? "Using preview data, " : "";
      reply = top
        ? `${prefix}you have ${call.result.comments.length} recent comments. The latest is from ${top.author}: "${top.text.slice(0, 120)}"`
        : "I couldn't find any recent comments on your channel.";
    }
  } else if (/idea|upload|next video|video topic/i.test(lower)) {
    const topicMatch = message.match(/(?:about|for|on)\s+([a-z0-9\s\-]+)/i);
    const call = await executeTool(
      "suggest_youtube_upload_ideas",
      topicMatch ? { focusTopic: topicMatch[1].trim() } : {},
      { timeZone }
    );
    toolCalls.push(call);
    if (call.result.kind === "youtube_ideas") {
      const prefix = call.result.mode === "demo" ? "From your preview channel snapshot, " : "Based on your live channel data, ";
      reply = `${prefix}my top upload idea is "${call.result.ideas[0]?.title}". I've queued all ${call.result.ideas.length} concepts and hooks in the transcript panel.`;
    }
  } else if (/youtube|channel|subscriber|stats|views/i.test(lower)) {
    const call = await executeTool("get_youtube_channel_stats", {}, { timeZone });
    toolCalls.push(call);
    if (call.result.kind === "youtube_stats") {
      const prefix = call.result.mode === "demo" ? "In demo preview mode, " : "";
      reply = `${prefix}${call.result.channelTitle} stands at ${call.result.subscribers.toLocaleString()} subscribers, ${call.result.totalViews.toLocaleString()} total views, and ${call.result.videoCount} published videos.`;
    }
  } else if (/schedule|book|create.*meeting|add.*meeting|set up.*meeting/i.test(lower)) {
    const tomorrow = new Date(Date.now() + 86400_000);
    const hourMatch = lower.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i);
    if (hourMatch) {
      let hr = Number(hourMatch[1]);
      const min = Number(hourMatch[2] || 0);
      if (hourMatch[3].toLowerCase() === "pm" && hr < 12) hr += 12;
      if (hourMatch[3].toLowerCase() === "am" && hr === 12) hr = 0;
      tomorrow.setHours(hr, min, 0, 0);
    } else {
      tomorrow.setHours(11, 0, 0, 0);
    }
    const titleMatch = message.match(
      /(?:called|titled|about|for)\s+([^,.]+)/i
    );
    const summary = titleMatch
      ? titleMatch[1].replace(/\s+(?:at|tomorrow|today).*$/i, "").trim()
      : "Strategy Sync";
    const call = await executeTool(
      "create_calendar_event",
      {
        summary: summary || "Strategy Sync",
        startIso: tomorrow.toISOString(),
        durationMinutes: 30,
      },
      { timeZone }
    );
    toolCalls.push(call);
    if (call.result.kind === "calendar_create") {
      const prefix = call.result.mode === "demo" ? "Added to your preview schedule: " : "Scheduled on Google Calendar: ";
      reply = `${prefix}${call.result.event.summary} on ${new Date(call.result.event.start).toLocaleString()}.`;
    }
  } else if (/calendar|meeting|agenda|schedule|upcoming|today/i.test(lower)) {
    const call = await executeTool(
      "list_calendar_events",
      { daysAhead: 7, maxResults: 5 },
      { timeZone }
    );
    toolCalls.push(call);
    if (call.result.kind === "calendar_list") {
      const prefix = call.result.mode === "demo" ? "Showing preview calendar events: " : "";
      if (call.result.events.length === 0) {
        reply = `${prefix}your calendar is clear for the next seven days.`;
      } else {
        const next = call.result.events[0];
        reply = `${prefix}you have ${call.result.events.length} upcoming meetings. Next up is ${next.summary} at ${new Date(next.start).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`;
      }
    }
  } else if (/stock|quote|price|ticker|share|nvda|aapl|googl|msft|tsla|amzn|meta/i.test(lower)) {
    const explicitTicker = message.match(/\b([A-Z]{2,5}(?:\.[A-Z]{1,3})?)\b/);
    const namedMap: Array<[RegExp, string]> = [
      [/nvidia/i, "NVDA"],
      [/apple/i, "AAPL"],
      [/google|alphabet/i, "GOOGL"],
      [/microsoft/i, "MSFT"],
      [/tesla/i, "TSLA"],
      [/amazon/i, "AMZN"],
      [/meta/i, "META"],
    ];
    let symbol = explicitTicker?.[1];
    if (!symbol) {
      symbol = namedMap.find(([re]) => re.test(message))?.[1] || "NVDA";
    }
    const call = await executeTool("get_stock_quote", { symbol }, { timeZone });
    toolCalls.push(call);
    if (call.result.kind === "stock_quote") {
      const q = call.result;
      const dir = q.change >= 0 ? "up" : "down";
      reply = `${q.symbol} is at ${q.currency} ${q.price}, ${dir} ${Math.abs(q.changePercent)}% today with a ${q.trendSignal.replace("-", " ")} bias. Informational only — not financial advice.`;
    }
  } else {
    const memHint =
      facts.length > 0
        ? ` I have ${facts.length} fact${facts.length === 1 ? "" : "s"} in long-term memory ready for recall.`
        : "";
    reply = `Ultron online in local simulation mode because GEMINI_KEY is not configured yet.${memHint} Try asking for your YouTube stats, latest comments, upload ideas, calendar meetings, a stock quote like NVDA, or say "Remember that I prefer afternoon deep work."`;
  }

  const finalMemories = await listMemories();
  return {
    reply,
    mode: "demo",
    model: "demo-router",
    toolCalls,
    memoryUpdates,
    memoryCount: finalMemories.facts.length,
    notice: "GEMINI_KEY is not set — running local simulation router with live tool previews.",
  };
}

export async function runUltronChat(params: {
  message: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
  timeZone?: string;
}): Promise<ChatResponseBody> {
  const timeZone = params.timeZone || "UTC";
  const { facts } = await listMemories();
  const apiKey = getApiKey();
  const { model } = getGeminiConfig();

  if (!apiKey) {
    return runDemoRouter(params.message, facts, timeZone);
  }

  const ai = new GoogleGenAI({ apiKey });
  const systemInstruction = buildSystemInstruction(facts, timeZone);

  const historyContents: Content[] = (params.history ?? [])
    .slice(-12)
    .map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));

  const contents: Content[] = [
    ...historyContents,
    { role: "user", parts: [{ text: params.message }] },
  ];

  const toolCalls: ToolCallRecord[] = [];
  const memoryUpdates: MemoryFact[] = [];
  let replyText = "";

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction,
        tools: [{ functionDeclarations: ULTRON_TOOL_DECLARATIONS }],
        temperature: 0.6,
      },
    });

    const candidateContent = response.candidates?.[0]?.content;
    const calledFunctions = response.functionCalls;

    if (!calledFunctions || calledFunctions.length === 0) {
      replyText = (response.text ?? "").trim();
      break;
    }

    if (candidateContent) {
      contents.push(candidateContent);
    }

    const responseParts = [];
    for (const fc of calledFunctions) {
      const fnName = fc.name ?? "";
      const fnArgs = (fc.args ?? {}) as Record<string, unknown>;
      const record = await executeTool(fnName, fnArgs, { timeZone });
      toolCalls.push(record);

      if (
        record.result.kind === "memory_update" &&
        record.result.action === "remembered" &&
        record.result.fact
      ) {
        memoryUpdates.push(record.result.fact);
      }

      responseParts.push({
        functionResponse: {
          name: fnName,
          id: fc.id,
          response: { result: record.result },
        },
      });
    }

    contents.push({
      role: "user",
      parts: responseParts,
    });
  }

  if (!replyText) {
    replyText =
      toolCalls.length > 0
        ? "Completed the requested system actions. Review the details in the transcript drawer."
        : "I'm here, though I didn't generate a response. Please repeat your request.";
  }

  const finalMemories = await listMemories();

  return {
    reply: replyText,
    mode: "live",
    model,
    toolCalls,
    memoryUpdates,
    memoryCount: finalMemories.facts.length,
  };
}
