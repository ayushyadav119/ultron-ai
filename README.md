# Ultron — Personal Voice AI Assistant

A futuristic dark-crimson personal voice AI assistant built with **Next.js (App Router) + TypeScript + Vanilla CSS**, featuring an audio-reactive animated core, `"Hey Ultron"` wake-phrase detection, push-to-talk, Gemini tool calling, ElevenLabs TTS voice streaming, live integrations (YouTube Data API, Google Calendar, Stock quotes), and persistent long-term memory.

## Features

- **Audio-Reactive Ultron Core**: 60fps HTML5 `<canvas>` neural core with volumetric crimson plasma, rotating containment arcs, and real-time `AnalyserNode` waveform modulation that pulses directly to ElevenLabs voice audio and microphone input across `idle`, `listening`, `thinking`, `speaking`, and `error` states.
- **Wake Phrase + Push-to-Talk**:
  - Continuous Web Speech API wake listener for **"Hey Ultron"** (handles common STT variants like `"hey altron"` / `"ok ultron"`), plays a synthesized activation chime, and supports both single-breath and follow-up commands.
  - **Push-to-Talk** button, clicking the core directly, or holding **`Space`** (outside text inputs). Press **`Escape`** to silence Ultron or close drawers.
  - Typing command bar + quick-action chips for browsers without Web Speech API.
- **Brain (Gemini API + Tool Calling)**: Powered by `@google/genai` (`GEMINI_KEY`, default `gemini-2.5-flash`) with a multi-round server-side function-calling loop and recalled long-term memory injected into every chat turn.
- **Voice (ElevenLabs TTS)**: Streams `audio/mpeg` via `/api/tts` (`ELEVENLABS_KEY`, `VOICE_ID`), with automatic fallback to browser `SpeechSynthesis` if unconfigured.
- **Integrated Tools**:
  - **YouTube Data API v3**: Channel stats (`get_youtube_channel_stats`), latest viewer comments (`get_youtube_latest_comments`), and tailored upload ideas (`suggest_youtube_upload_ideas`).
  - **Google Calendar**: List upcoming meetings (`list_calendar_events`) and create new events (`create_calendar_event`) via lightweight OAuth2 refresh-token REST calls.
  - **Stock Quotes + Short Analysis**: Current quote, daily change, intraday range, and brief trend indicators via Finnhub, Alpha Vantage, or public Yahoo Finance fallback (**informational only — not financial advice**).
- **Long-Term Memory**:
  - Automatically recalls stored facts in every chat.
  - Gemini can call `remember_fact`, `forget_fact`, and `list_memories` naturally during conversation.
  - Full **Memory Bank** slide-over drawer with search, category filter, add, inline edit, delete, and JSON import/export.
  - Dual-mode persistence: `data/memory.json` locally, safe `/tmp/ultron-memory.json` fallback on read-only serverless hosts, or **Upstash Redis / Vercel KV** REST persistence in production.
- **Graceful Demo/Preview Mode**: Missing optional API keys never crash the UI. Each response and card clearly displays a `LIVE` or `DEMO` badge.

## Quick Start (Local)

```bash
npm install
cp .env.example .env.local
# Fill in GEMINI_KEY, ELEVENLABS_KEY, VOICE_ID, and any tool credentials
npm run dev
```

Open `http://localhost:3000` in Chrome or Edge (recommended for Web Speech API wake-phrase recognition).

## Environment Variables

See [`.env.example`](./.env.example) for the full list:

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_KEY` | Recommended | Gemini API key for live AI brain & tool calling |
| `GEMINI_MODEL` | Optional | Defaults to `gemini-2.5-flash` |
| `ELEVENLABS_KEY` | Optional | ElevenLabs API key for neural TTS voice |
| `VOICE_ID` | Optional | ElevenLabs voice ID |
| `ELEVENLABS_MODEL_ID` | Optional | Defaults to `eleven_turbo_v2_5` |
| `YOUTUBE_API_KEY` | Optional | YouTube Data API v3 key |
| `YOUTUBE_CHANNEL_ID` | Optional | Channel ID (`UC...`) or `@handle` |
| `GOOGLE_CLIENT_ID` | Optional | Google OAuth2 client ID for Calendar |
| `GOOGLE_CLIENT_SECRET` | Optional | Google OAuth2 client secret for Calendar |
| `GOOGLE_REFRESH_TOKEN` | Optional | Google OAuth2 refresh token (`calendar.events` scope) |
| `GOOGLE_CALENDAR_ID` | Optional | Defaults to `primary` |
| `FINNHUB_API_KEY` / `ALPHAVANTAGE_API_KEY` | Optional | Stock quote provider (falls back to public Yahoo Finance) |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Optional | Persistent serverless long-term memory on Vercel |

## Setting Up Google Calendar OAuth Refresh Token

1. In Google Cloud Console, enable **Google Calendar API** and create an **OAuth 2.0 Client ID** (Web application).
2. Add `https://developers.google.com/oauthplayground` as an authorized redirect URI.
3. Open OAuth 2.0 Playground → Gear icon → check *Use your own OAuth credentials* → paste your Client ID & Secret.
4. Select scope `https://www.googleapis.com/auth/calendar.events` → Authorize → Exchange authorization code for tokens.
5. Copy the **Refresh Token** into `GOOGLE_REFRESH_TOKEN`.

## Deploying to Vercel

1. Push this repo to GitHub and import it in [Vercel](https://vercel.com/new).
2. Add your environment variables from `.env.example` under **Project Settings → Environment Variables**.
3. For persistent long-term memory across serverless cold starts, attach an **Upstash Redis** (or Vercel KV) database and ensure `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are set. Without KV, Ultron automatically falls back to `/tmp/ultron-memory.json` (ephemeral per container).
4. Deploy — `vercel.json` configures optimal function timeouts for `/api/chat` (60s) and `/api/tts` (30s).

## Scripts

- `npm run dev` — Start development server
- `npm run build` — Production build
- `npm run start` — Serve production build
- `npm run lint` — ESLint checks
- `npx tsc --noEmit` — TypeScript type check

## Security & Disclaimers

- All API keys remain strictly server-side inside Next.js Route Handlers.
- `data/memory.json` is listed in `.gitignore` so personal facts are not committed accidentally.
- Stock quotes and trend summaries are **for informational purposes only** and do not constitute financial advice.
