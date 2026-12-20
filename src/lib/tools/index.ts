import { Type, type FunctionDeclaration } from "@google/genai";
import crypto from "crypto";
import type { ToolCallRecord, ToolResultPayload } from "@/lib/types";
import {
  getYouTubeChannelStats,
  getYouTubeLatestComments,
  suggestYouTubeUploadIdeas,
} from "./youtube";
import { createCalendarEvent, listCalendarEvents } from "./calendar";
import { getStockQuote } from "./stocks";
import {
  forgetFactTool,
  listMemoriesTool,
  rememberFactTool,
} from "./memoryTools";

export const ULTRON_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "get_youtube_channel_stats",
    description:
      "Retrieve the user's YouTube channel statistics including subscriber count, total views, total videos, and top recent uploads.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        channelId: {
          type: Type.STRING,
          description:
            "Optional YouTube channel ID (e.g. UC...) or @handle. Defaults to YOUTUBE_CHANNEL_ID env var.",
        },
      },
    },
  },
  {
    name: "get_youtube_latest_comments",
    description:
      "Fetch the latest viewer comments across the user's YouTube channel.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        maxResults: {
          type: Type.NUMBER,
          description: "Number of comments to fetch (1 to 20, default 6).",
        },
        channelId: {
          type: Type.STRING,
          description: "Optional YouTube channel ID or @handle override.",
        },
      },
    },
  },
  {
    name: "suggest_youtube_upload_ideas",
    description:
      "Analyze the user's recent YouTube videos and viewer comments to generate tailored next-upload video ideas and hooks.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        focusTopic: {
          type: Type.STRING,
          description:
            "Optional specific topic or niche angle the user wants upload ideas around.",
        },
      },
    },
  },
  {
    name: "list_calendar_events",
    description:
      "List upcoming meetings and events from the user's Google Calendar.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        daysAhead: {
          type: Type.NUMBER,
          description: "How many days ahead to look (1 to 60, default 7).",
        },
        maxResults: {
          type: Type.NUMBER,
          description: "Maximum number of events to return (1 to 25, default 10).",
        },
      },
    },
  },
  {
    name: "create_calendar_event",
    description:
      "Create a new meeting or event on the user's Google Calendar. Always convert relative times (like 'tomorrow at 3pm') into full ISO-8601 timestamps using the current date/time and timezone provided in the system prompt.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        summary: {
          type: Type.STRING,
          description: "Title of the meeting or calendar event.",
        },
        startIso: {
          type: Type.STRING,
          description:
            "Event start date/time as an ISO-8601 string (e.g. 2026-12-21T15:00:00+05:30).",
        },
        endIso: {
          type: Type.STRING,
          description: "Optional event end date/time as an ISO-8601 string.",
        },
        durationMinutes: {
          type: Type.NUMBER,
          description: "Duration in minutes if endIso is omitted (default 30).",
        },
        description: {
          type: Type.STRING,
          description: "Optional agenda or notes for the event.",
        },
        location: {
          type: Type.STRING,
          description: "Optional meeting link or physical location.",
        },
        attendees: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "Optional list of attendee email addresses.",
        },
      },
      required: ["summary", "startIso"],
    },
  },
  {
    name: "get_stock_quote",
    description:
      "Fetch the current stock quote, daily change, intraday range, and brief informational-only technical summary for a ticker symbol (never give financial advice).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        symbol: {
          type: Type.STRING,
          description:
            "Ticker symbol such as NVDA, AAPL, MSFT, GOOGL, TSLA, or RELIANCE.NS.",
        },
      },
      required: ["symbol"],
    },
  },
  {
    name: "remember_fact",
    description:
      "Persist a long-term fact about the user (name, role, preferences, goals, projects, schedule habits) so Ultron recalls it in every future conversation.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        fact: {
          type: Type.STRING,
          description:
            "Concise, standalone fact to store (e.g. 'User prefers meetings after 11 AM IST').",
        },
        category: {
          type: Type.STRING,
          description:
            "Category: one of identity, preference, goal, project, context.",
        },
      },
      required: ["fact"],
    },
  },
  {
    name: "forget_fact",
    description:
      "Remove a previously stored long-term memory fact by its ID or matching text.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "Fact ID (e.g. mem_ab12cd) or distinctive substring to remove.",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "list_memories",
    description: "List all currently stored long-term memory facts about the user.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
];

export async function executeTool(
  name: string,
  args: Record<string, unknown>,
  context: { timeZone: string }
): Promise<ToolCallRecord> {
  const started = Date.now();
  let result: ToolResultPayload;

  try {
    switch (name) {
      case "get_youtube_channel_stats":
        result = await getYouTubeChannelStats(
          typeof args.channelId === "string" ? args.channelId : undefined
        );
        break;

      case "get_youtube_latest_comments":
        result = await getYouTubeLatestComments(
          typeof args.maxResults === "number" ? args.maxResults : 6,
          typeof args.channelId === "string" ? args.channelId : undefined
        );
        break;

      case "suggest_youtube_upload_ideas":
        result = await suggestYouTubeUploadIdeas(
          typeof args.focusTopic === "string" ? args.focusTopic : undefined
        );
        break;

      case "list_calendar_events":
        result = await listCalendarEvents({
          daysAhead:
            typeof args.daysAhead === "number" ? args.daysAhead : 7,
          maxResults:
            typeof args.maxResults === "number" ? args.maxResults : 10,
        });
        break;

      case "create_calendar_event":
        result = await createCalendarEvent({
          summary: String(args.summary ?? ""),
          startIso: String(args.startIso ?? ""),
          endIso: typeof args.endIso === "string" ? args.endIso : undefined,
          durationMinutes:
            typeof args.durationMinutes === "number"
              ? args.durationMinutes
              : 30,
          description:
            typeof args.description === "string" ? args.description : undefined,
          location:
            typeof args.location === "string" ? args.location : undefined,
          attendees: Array.isArray(args.attendees)
            ? args.attendees.filter((a): a is string => typeof a === "string")
            : undefined,
          timeZone: context.timeZone,
        });
        break;

      case "get_stock_quote":
        result = await getStockQuote(String(args.symbol ?? ""));
        break;

      case "remember_fact":
        result = await rememberFactTool({
          fact: String(args.fact ?? ""),
          category:
            typeof args.category === "string" ? args.category : "context",
        });
        break;

      case "forget_fact":
        result = await forgetFactTool({
          query: String(args.query ?? ""),
        });
        break;

      case "list_memories":
        result = await listMemoriesTool();
        break;

      default:
        result = {
          kind: "error",
          tool: name,
          message: `Unknown tool: ${name}`,
          mode: "live",
        };
    }
  } catch (err) {
    result = {
      kind: "error",
      tool: name,
      message: err instanceof Error ? err.message : "Tool execution failed.",
      mode: "live",
    };
  }

  return {
    id: `tc_${crypto.randomBytes(5).toString("hex")}`,
    name,
    args,
    mode: result.mode,
    result,
    executedAt: new Date().toISOString(),
    durationMs: Date.now() - started,
  };
}
