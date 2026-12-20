export type CoreState = "idle" | "listening" | "thinking" | "speaking" | "error";

export type DataMode = "live" | "demo";

export type MemoryCategory =
  | "identity"
  | "preference"
  | "goal"
  | "project"
  | "context";

export interface MemoryFact {
  id: string;
  category: MemoryCategory;
  content: string;
  source: "user" | "assistant" | "import";
  createdAt: string;
  updatedAt: string;
}

export type MemoryStorageMode = "upstash-kv" | "local-json" | "tmp-json";

export interface ToolCallRecord {
  id: string;
  name: string;
  args: Record<string, unknown>;
  mode: DataMode;
  result: ToolResultPayload;
  executedAt: string;
  durationMs: number;
}

export interface YouTubeChannelStats {
  kind: "youtube_stats";
  channelTitle: string;
  channelHandle?: string;
  channelId: string;
  subscribers: number;
  totalViews: number;
  videoCount: number;
  recentVideos: Array<{
    id: string;
    title: string;
    publishedAt: string;
    views: number;
    likes: number;
    comments: number;
  }>;
  mode: DataMode;
  note?: string;
}

export interface YouTubeCommentsResult {
  kind: "youtube_comments";
  channelTitle?: string;
  comments: Array<{
    id: string;
    author: string;
    text: string;
    videoTitle?: string;
    publishedAt: string;
    likeCount: number;
    replyCount: number;
  }>;
  mode: DataMode;
  note?: string;
}

export interface YouTubeUploadIdeasResult {
  kind: "youtube_ideas";
  focusTopic?: string;
  channelSummary: string;
  topThemes: string[];
  audienceSignals: string[];
  ideas: Array<{
    title: string;
    hook: string;
    format: string;
    rationale: string;
  }>;
  mode: DataMode;
  note?: string;
}

export interface CalendarEventItem {
  id: string;
  summary: string;
  start: string;
  end: string;
  location?: string;
  description?: string;
  attendees?: string[];
  htmlLink?: string;
}

export interface CalendarListResult {
  kind: "calendar_list";
  calendarId: string;
  timeRangeLabel: string;
  events: CalendarEventItem[];
  mode: DataMode;
  note?: string;
}

export interface CalendarCreateResult {
  kind: "calendar_create";
  event: CalendarEventItem;
  mode: DataMode;
  note?: string;
}

export interface StockQuoteResult {
  kind: "stock_quote";
  symbol: string;
  companyName: string;
  currency: string;
  price: number;
  change: number;
  changePercent: number;
  open: number;
  high: number;
  low: number;
  previousClose: number;
  volume?: number;
  marketCap?: string;
  range52Week?: { low: number; high: number };
  trendSignal: "bullish-momentum" | "bearish-momentum" | "neutral-consolidation";
  analysisPoints: string[];
  disclaimer: string;
  source: string;
  mode: DataMode;
  asOf: string;
}

export interface MemoryToolResult {
  kind: "memory_update";
  action: "remembered" | "forgotten" | "listed";
  fact?: MemoryFact;
  facts?: MemoryFact[];
  message: string;
  mode: DataMode;
}

export interface ToolErrorResult {
  kind: "error";
  tool: string;
  message: string;
  mode: DataMode;
}

export type ToolResultPayload =
  | YouTubeChannelStats
  | YouTubeCommentsResult
  | YouTubeUploadIdeasResult
  | CalendarListResult
  | CalendarCreateResult
  | StockQuoteResult
  | MemoryToolResult
  | ToolErrorResult;

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  mode?: DataMode;
  toolCalls?: ToolCallRecord[];
  memoryUpdates?: MemoryFact[];
  voiceSource?: "elevenlabs" | "browser" | "muted";
}

export interface ChatRequestBody {
  message: string;
  history?: Array<{
    role: "user" | "assistant";
    content: string;
  }>;
  timeZone?: string;
}

export interface ChatResponseBody {
  reply: string;
  mode: DataMode;
  model: string;
  toolCalls: ToolCallRecord[];
  memoryUpdates: MemoryFact[];
  memoryCount: number;
  notice?: string;
}

export interface IntegrationStatus {
  gemini: { configured: boolean; model: string };
  elevenlabs: { configured: boolean; voiceConfigured: boolean; model: string };
  youtube: { configured: boolean; hasChannelId: boolean };
  calendar: { configured: boolean; calendarId: string };
  stocks: { configured: boolean; provider: string };
  memory: { storageMode: MemoryStorageMode; factCount: number };
}
