import type {
  CalendarCreateResult,
  CalendarEventItem,
  CalendarListResult,
} from "@/lib/types";

const CALENDAR_BASE = "https://www.googleapis.com/calendar/v3";

export function isCalendarConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CALENDAR_ACCESS_TOKEN ||
      (process.env.GOOGLE_CLIENT_ID &&
        process.env.GOOGLE_CLIENT_SECRET &&
        process.env.GOOGLE_REFRESH_TOKEN)
  );
}

async function getAccessToken(): Promise<string> {
  if (process.env.GOOGLE_CALENDAR_ACCESS_TOKEN) {
    return process.env.GOOGLE_CALENDAR_ACCESS_TOKEN;
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_REFRESH_TOKEN;

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error("Google Calendar OAuth credentials are not configured.");
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Google OAuth token refresh failed (${res.status}): ${text.slice(0, 200)}`);
  }

  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error("Google OAuth response did not include an access_token.");
  }
  return data.access_token;
}

// Ephemeral in-memory demo schedule so create+list works during a demo session
const demoCreatedEvents: CalendarEventItem[] = [];

function getDemoEvents(): CalendarEventItem[] {
  const now = new Date();
  const laterToday = new Date(now);
  laterToday.setHours(now.getHours() + 2, 0, 0, 0);
  const laterTodayEnd = new Date(laterToday.getTime() + 45 * 60_000);

  const tomorrowMorning = new Date(now);
  tomorrowMorning.setDate(now.getDate() + 1);
  tomorrowMorning.setHours(10, 30, 0, 0);
  const tomorrowMorningEnd = new Date(tomorrowMorning.getTime() + 30 * 60_000);

  const dayAfter = new Date(now);
  dayAfter.setDate(now.getDate() + 2);
  dayAfter.setHours(15, 0, 0, 0);
  const dayAfterEnd = new Date(dayAfter.getTime() + 60 * 60_000);

  return [
    {
      id: "demo_evt_1",
      summary: "YouTube Script & Thumbnail Review",
      start: laterToday.toISOString(),
      end: laterTodayEnd.toISOString(),
      location: "Google Meet",
      description: "Finalize hook, demo beats, and upload title options.",
      attendees: ["editor@example.com"],
    },
    {
      id: "demo_evt_2",
      summary: "Weekly Product Sync",
      start: tomorrowMorning.toISOString(),
      end: tomorrowMorningEnd.toISOString(),
      location: "Studio Room / Meet",
      description: "Review roadmap milestones and Q1 creator launches.",
      attendees: ["team@example.com"],
    },
    {
      id: "demo_evt_3",
      summary: "Sponsor Intro Call",
      start: dayAfter.toISOString(),
      end: dayAfterEnd.toISOString(),
      location: "Zoom",
      description: "Discuss deliverables and integration timeline.",
    },
    ...demoCreatedEvents,
  ].sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
}

export async function listCalendarEvents(input?: {
  daysAhead?: number;
  timeMin?: string;
  timeMax?: string;
  maxResults?: number;
}): Promise<CalendarListResult> {
  const calendarId = process.env.GOOGLE_CALENDAR_ID || "primary";
  const daysAhead = Math.min(Math.max(input?.daysAhead ?? 7, 1), 60);
  const timeMin = input?.timeMin || new Date().toISOString();
  const timeMax =
    input?.timeMax ||
    new Date(Date.now() + daysAhead * 86400_000).toISOString();
  const maxResults = Math.min(Math.max(input?.maxResults ?? 10, 1), 25);

  if (!isCalendarConfigured()) {
    const events = getDemoEvents().filter((e) => {
      const t = new Date(e.start).getTime();
      return t >= new Date(timeMin).getTime() - 3600_000 && t <= new Date(timeMax).getTime();
    });
    return {
      kind: "calendar_list",
      calendarId,
      timeRangeLabel: `Next ${daysAhead} days`,
      events: events.slice(0, maxResults),
      mode: "demo",
      note: "Simulated schedule — add Google Calendar OAuth env vars for live meetings.",
    };
  }

  const token = await getAccessToken();
  const params = new URLSearchParams({
    timeMin,
    timeMax,
    maxResults: String(maxResults),
    singleEvents: "true",
    orderBy: "startTime",
  });

  const res = await fetch(
    `${CALENDAR_BASE}/calendars/${encodeURIComponent(calendarId)}/events?${params}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    }
  );

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Google Calendar list failed (${res.status}): ${text.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    items?: Array<{
      id: string;
      summary?: string;
      location?: string;
      description?: string;
      htmlLink?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
      attendees?: Array<{ email?: string }>;
    }>;
  };

  return {
    kind: "calendar_list",
    calendarId,
    timeRangeLabel: `Next ${daysAhead} days`,
    events: (data.items ?? []).map((evt) => ({
      id: evt.id,
      summary: evt.summary ?? "(No title)",
      start: evt.start?.dateTime ?? evt.start?.date ?? "",
      end: evt.end?.dateTime ?? evt.end?.date ?? "",
      location: evt.location,
      description: evt.description,
      attendees: evt.attendees
        ?.map((a) => a.email)
        .filter((e): e is string => Boolean(e)),
      htmlLink: evt.htmlLink,
    })),
    mode: "live",
  };
}

export async function createCalendarEvent(input: {
  summary: string;
  startIso: string;
  endIso?: string;
  durationMinutes?: number;
  description?: string;
  location?: string;
  attendees?: string[];
  timeZone?: string;
}): Promise<CalendarCreateResult> {
  const calendarId = process.env.GOOGLE_CALENDAR_ID || "primary";
  const summary = input.summary.trim();
  if (!summary) {
    throw new Error("Meeting title (summary) is required.");
  }

  const startDate = new Date(input.startIso);
  if (Number.isNaN(startDate.getTime())) {
    throw new Error(`Invalid start time: ${input.startIso}`);
  }

  const durationMs = Math.max(input.durationMinutes ?? 30, 5) * 60_000;
  const endDate = input.endIso ? new Date(input.endIso) : new Date(startDate.getTime() + durationMs);
  if (Number.isNaN(endDate.getTime()) || endDate <= startDate) {
    throw new Error("End time must be valid and after start time.");
  }

  const timeZone = input.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

  if (!isCalendarConfigured()) {
    const simulated: CalendarEventItem = {
      id: `demo_created_${Date.now()}`,
      summary,
      start: startDate.toISOString(),
      end: endDate.toISOString(),
      location: input.location,
      description: input.description,
      attendees: input.attendees,
    };
    demoCreatedEvents.push(simulated);
    return {
      kind: "calendar_create",
      event: simulated,
      mode: "demo",
      note: "Created in simulated preview schedule — configure Google Calendar OAuth vars to write real events.",
    };
  }

  const token = await getAccessToken();
  const payload = {
    summary,
    description: input.description,
    location: input.location,
    start: { dateTime: startDate.toISOString(), timeZone },
    end: { dateTime: endDate.toISOString(), timeZone },
    attendees: input.attendees?.filter(Boolean).map((email) => ({ email })),
  };

  const res = await fetch(
    `${CALENDAR_BASE}/calendars/${encodeURIComponent(calendarId)}/events`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      cache: "no-store",
    }
  );

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Google Calendar create failed (${res.status}): ${text.slice(0, 200)}`);
  }

  const evt = (await res.json()) as {
    id: string;
    summary?: string;
    location?: string;
    description?: string;
    htmlLink?: string;
    start?: { dateTime?: string; date?: string };
    end?: { dateTime?: string; date?: string };
    attendees?: Array<{ email?: string }>;
  };

  return {
    kind: "calendar_create",
    event: {
      id: evt.id,
      summary: evt.summary ?? summary,
      start: evt.start?.dateTime ?? evt.start?.date ?? startDate.toISOString(),
      end: evt.end?.dateTime ?? evt.end?.date ?? endDate.toISOString(),
      location: evt.location,
      description: evt.description,
      attendees: evt.attendees
        ?.map((a) => a.email)
        .filter((e): e is string => Boolean(e)),
      htmlLink: evt.htmlLink,
    },
    mode: "live",
  };
}
