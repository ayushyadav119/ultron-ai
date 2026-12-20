import type {
  YouTubeChannelStats,
  YouTubeCommentsResult,
  YouTubeUploadIdeasResult,
} from "@/lib/types";

const YT_BASE = "https://www.googleapis.com/youtube/v3";

export function isYouTubeConfigured(): boolean {
  return Boolean(process.env.YOUTUBE_API_KEY && process.env.YOUTUBE_CHANNEL_ID);
}

export function hasYouTubeKeyOnly(): boolean {
  return Boolean(process.env.YOUTUBE_API_KEY);
}

function getDemoStats(): YouTubeChannelStats {
  return {
    kind: "youtube_stats",
    channelTitle: "Creator Lab (Demo Preview)",
    channelHandle: "@creatorlab-demo",
    channelId: process.env.YOUTUBE_CHANNEL_ID || "DEMO_CHANNEL",
    subscribers: 18420,
    totalViews: 1246800,
    videoCount: 64,
    recentVideos: [
      {
        id: "demo_v1",
        title: "Building a Local Voice AI Assistant in One Weekend",
        publishedAt: new Date(Date.now() - 4 * 86400_000).toISOString(),
        views: 42310,
        likes: 2890,
        comments: 184,
      },
      {
        id: "demo_v2",
        title: "5 Next.js Architecture Patterns I Wish I Knew Sooner",
        publishedAt: new Date(Date.now() - 11 * 86400_000).toISOString(),
        views: 28750,
        likes: 1740,
        comments: 92,
      },
      {
        id: "demo_v3",
        title: "Why Your AI Tool Calling Keeps Breaking in Production",
        publishedAt: new Date(Date.now() - 19 * 86400_000).toISOString(),
        views: 35120,
        likes: 2110,
        comments: 147,
      },
    ],
    mode: "demo",
    note: "Simulated sample data — add YOUTUBE_API_KEY and YOUTUBE_CHANNEL_ID for live channel metrics.",
  };
}

function getDemoComments(): YouTubeCommentsResult {
  return {
    kind: "youtube_comments",
    channelTitle: "Creator Lab (Demo Preview)",
    comments: [
      {
        id: "demo_c1",
        author: "Maya Lin",
        text: "The wake-word responsiveness is insane. Can you show how you tuned the audio visualizer ring with ElevenLabs?",
        videoTitle: "Building a Local Voice AI Assistant in One Weekend",
        publishedAt: new Date(Date.now() - 5 * 3600_000).toISOString(),
        likeCount: 64,
        replyCount: 3,
      },
      {
        id: "demo_c2",
        author: "Devon Brooks",
        text: "Do you recommend Upstash Redis or Postgres for long-term memory when deploying to Vercel?",
        videoTitle: "Building a Local Voice AI Assistant in One Weekend",
        publishedAt: new Date(Date.now() - 14 * 3600_000).toISOString(),
        likeCount: 29,
        replyCount: 1,
      },
      {
        id: "demo_c3",
        author: "Rohan Mehta",
        text: "Loved the breakdown on function-calling schemas. A video connecting Google Calendar + Gmail next would be awesome.",
        videoTitle: "Why Your AI Tool Calling Keeps Breaking in Production",
        publishedAt: new Date(Date.now() - 28 * 3600_000).toISOString(),
        likeCount: 41,
        replyCount: 2,
      },
    ],
    mode: "demo",
    note: "Simulated sample comments — add YOUTUBE_API_KEY and YOUTUBE_CHANNEL_ID for live comments.",
  };
}

export async function getYouTubeChannelStats(
  channelIdOverride?: string
): Promise<YouTubeChannelStats> {
  const apiKey = process.env.YOUTUBE_API_KEY;
  const channelId = channelIdOverride?.trim() || process.env.YOUTUBE_CHANNEL_ID;

  if (!apiKey || !channelId) {
    return getDemoStats();
  }

  const channelParams = new URLSearchParams({
    part: "snippet,statistics,contentDetails",
    key: apiKey,
  });

  if (channelId.startsWith("@")) {
    channelParams.set("forHandle", channelId);
  } else {
    channelParams.set("id", channelId);
  }

  const channelRes = await fetch(`${YT_BASE}/channels?${channelParams}`, {
    cache: "no-store",
  });
  if (!channelRes.ok) {
    const errText = await channelRes.text();
    throw new Error(`YouTube channels API error (${channelRes.status}): ${errText.slice(0, 200)}`);
  }

  const channelData = (await channelRes.json()) as {
    items?: Array<{
      id: string;
      snippet?: { title?: string; customUrl?: string };
      statistics?: {
        subscriberCount?: string;
        viewCount?: string;
        videoCount?: string;
      };
      contentDetails?: { relatedPlaylists?: { uploads?: string } };
    }>;
  };

  const item = channelData.items?.[0];
  if (!item) {
    throw new Error(`YouTube channel not found for ID/handle: ${channelId}`);
  }

  const uploadsPlaylistId = item.contentDetails?.relatedPlaylists?.uploads;
  let recentVideos: YouTubeChannelStats["recentVideos"] = [];

  if (uploadsPlaylistId) {
    const playlistParams = new URLSearchParams({
      part: "snippet",
      playlistId: uploadsPlaylistId,
      maxResults: "5",
      key: apiKey,
    });
    const plRes = await fetch(`${YT_BASE}/playlistItems?${playlistParams}`, {
      cache: "no-store",
    });
    if (plRes.ok) {
      const plData = (await plRes.json()) as {
        items?: Array<{
          snippet?: {
            title?: string;
            publishedAt?: string;
            resourceId?: { videoId?: string };
          };
        }>;
      };
      const videoIds = (plData.items ?? [])
        .map((v) => v.snippet?.resourceId?.videoId)
        .filter((id): id is string => Boolean(id));

      if (videoIds.length > 0) {
        const videoParams = new URLSearchParams({
          part: "snippet,statistics",
          id: videoIds.join(","),
          key: apiKey,
        });
        const vRes = await fetch(`${YT_BASE}/videos?${videoParams}`, {
          cache: "no-store",
        });
        if (vRes.ok) {
          const vData = (await vRes.json()) as {
            items?: Array<{
              id: string;
              snippet?: { title?: string; publishedAt?: string };
              statistics?: {
                viewCount?: string;
                likeCount?: string;
                commentCount?: string;
              };
            }>;
          };
          recentVideos = (vData.items ?? []).map((v) => ({
            id: v.id,
            title: v.snippet?.title ?? "Untitled Video",
            publishedAt: v.snippet?.publishedAt ?? "",
            views: Number(v.statistics?.viewCount ?? 0),
            likes: Number(v.statistics?.likeCount ?? 0),
            comments: Number(v.statistics?.commentCount ?? 0),
          }));
        }
      }
    }
  }

  return {
    kind: "youtube_stats",
    channelTitle: item.snippet?.title ?? "Unknown Channel",
    channelHandle: item.snippet?.customUrl,
    channelId: item.id,
    subscribers: Number(item.statistics?.subscriberCount ?? 0),
    totalViews: Number(item.statistics?.viewCount ?? 0),
    videoCount: Number(item.statistics?.videoCount ?? 0),
    recentVideos,
    mode: "live",
  };
}

export async function getYouTubeLatestComments(
  maxResults = 6,
  channelIdOverride?: string
): Promise<YouTubeCommentsResult> {
  const apiKey = process.env.YOUTUBE_API_KEY;
  const channelId = channelIdOverride?.trim() || process.env.YOUTUBE_CHANNEL_ID;

  if (!apiKey || !channelId) {
    return getDemoComments();
  }

  // Resolve handle to channelId if needed
  let resolvedChannelId = channelId;
  let channelTitle: string | undefined;
  if (channelId.startsWith("@")) {
    const stats = await getYouTubeChannelStats(channelId);
    resolvedChannelId = stats.channelId;
    channelTitle = stats.channelTitle;
  }

  const clamped = Math.min(Math.max(Math.round(maxResults || 6), 1), 20);
  const params = new URLSearchParams({
    part: "snippet",
    allThreadsRelatedToChannelId: resolvedChannelId,
    maxResults: String(clamped),
    order: "time",
    textFormat: "plainText",
    key: apiKey,
  });

  const res = await fetch(`${YT_BASE}/commentThreads?${params}`, {
    cache: "no-store",
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`YouTube comments API error (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    items?: Array<{
      id: string;
      snippet?: {
        videoId?: string;
        totalReplyCount?: number;
        topLevelComment?: {
          snippet?: {
            authorDisplayName?: string;
            textDisplay?: string;
            textOriginal?: string;
            publishedAt?: string;
            likeCount?: number;
          };
        };
      };
    }>;
  };

  const rawItems = data.items ?? [];
  const videoIds = Array.from(
    new Set(
      rawItems
        .map((i) => i.snippet?.videoId)
        .filter((id): id is string => Boolean(id))
    )
  );

  const videoTitleMap = new Map<string, string>();
  if (videoIds.length > 0) {
    const vParams = new URLSearchParams({
      part: "snippet",
      id: videoIds.join(","),
      key: apiKey,
    });
    const vRes = await fetch(`${YT_BASE}/videos?${vParams}`, { cache: "no-store" });
    if (vRes.ok) {
      const vData = (await vRes.json()) as {
        items?: Array<{ id: string; snippet?: { title?: string } }>;
      };
      for (const v of vData.items ?? []) {
        if (v.snippet?.title) videoTitleMap.set(v.id, v.snippet.title);
      }
    }
  }

  return {
    kind: "youtube_comments",
    channelTitle,
    comments: rawItems.map((i) => {
      const top = i.snippet?.topLevelComment?.snippet;
      const vid = i.snippet?.videoId;
      return {
        id: i.id,
        author: top?.authorDisplayName ?? "Viewer",
        text: top?.textOriginal ?? top?.textDisplay ?? "",
        videoTitle: vid ? videoTitleMap.get(vid) : undefined,
        publishedAt: top?.publishedAt ?? "",
        likeCount: top?.likeCount ?? 0,
        replyCount: i.snippet?.totalReplyCount ?? 0,
      };
    }),
    mode: "live",
  };
}

export async function suggestYouTubeUploadIdeas(
  focusTopic?: string
): Promise<YouTubeUploadIdeasResult> {
  const [stats, comments] = await Promise.all([
    getYouTubeChannelStats(),
    getYouTubeLatestComments(6),
  ]);

  const topVideos = stats.recentVideos
    .slice()
    .sort((a, b) => b.views - a.views)
    .slice(0, 3);

  const audienceSignals = comments.comments
    .filter((c) => c.text.includes("?") || /how|can you|next|recommend|show/i.test(c.text))
    .slice(0, 4)
    .map((c) => `${c.author}: "${c.text.slice(0, 110)}"`);

  const topThemes = topVideos.map((v) => v.title);
  const topic = focusTopic?.trim();

  const ideas: YouTubeUploadIdeasResult["ideas"] = topic
    ? [
        {
          title: `I Built ${topic} From Scratch — Here's What Actually Worked`,
          hook: `Open with the live demo failing once, then show the 3-second fix that made ${topic} reliable.`,
          format: "10–12 min build log",
          rationale: `Pairs your requested focus (${topic}) with high-retention proof-first storytelling.`,
        },
        {
          title: `5 Mistakes Everyone Makes With ${topic}`,
          hook: `Lead with the single most expensive mistake viewers hit in week one.`,
          format: "8 min breakdown",
          rationale: "Captures search intent and pairs naturally with recent tutorial engagement.",
        },
        {
          title: `${topic} in 60 Seconds (Live Demo)`,
          hook: "Show the before/after transformation inside the first 2 seconds with voiceover.",
          format: "YouTube Short",
          rationale: "Drives discovery traffic directly into your longer deep-dive upload.",
        },
      ]
    : [
        {
          title: `Deep Dive: Making Voice AI Feel Instant (Latency Breakdown)`,
          hook: "Split-screen benchmark showing cold browser STT vs wake-word + ElevenLabs streaming.",
          format: "10–14 min engineering deep dive",
          rationale:
            stats.recentVideos[0]
              ? `Follows your recent high-view video "${stats.recentVideos[0].title}".`
              : "Answers viewer curiosity around responsive voice AI interfaces.",
        },
        {
          title: `Connecting Real Tools to Your AI Assistant (Calendar, YouTube, Live Data)`,
          hook: "Ask your voice assistant one compound question that chains 3 live APIs in real time.",
          format: "12 min hands-on tutorial",
          rationale: "Turns tool-calling theory into a memorable personal workflow.",
        },
        {
          title: `Persistent Memory for AI Agents: Local JSON vs Serverless KV`,
          hook: "Show the exact moment an AI remembers a user preference across fresh deployments.",
          format: "8 min architecture guide",
          rationale: "Directly addresses developer deployment questions from comments.",
        },
      ];

  return {
    kind: "youtube_ideas",
    focusTopic: topic,
    channelSummary: `${stats.channelTitle} • ${stats.subscribers.toLocaleString()} subscribers • ${stats.totalViews.toLocaleString()} total views across ${stats.videoCount} videos`,
    topThemes,
    audienceSignals:
      audienceSignals.length > 0
        ? audienceSignals
        : comments.comments.slice(0, 3).map((c) => `${c.author}: "${c.text.slice(0, 100)}"`),
    ideas,
    mode: stats.mode,
    note: stats.note,
  };
}
