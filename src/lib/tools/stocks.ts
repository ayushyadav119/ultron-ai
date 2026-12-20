import type { StockQuoteResult } from "@/lib/types";

const DISCLAIMER =
  "Informational only — market data may be delayed and this is not financial advice.";

export function getStockProvider(): { configured: boolean; provider: string } {
  if (process.env.FINNHUB_API_KEY) {
    return { configured: true, provider: "Finnhub" };
  }
  if (process.env.ALPHAVANTAGE_API_KEY) {
    return { configured: true, provider: "Alpha Vantage" };
  }
  return { configured: true, provider: "Yahoo Finance (public)" };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildShortAnalysis(params: {
  symbol: string;
  price: number;
  previousClose: number;
  open: number;
  high: number;
  low: number;
  range52Week?: { low: number; high: number };
  sma20?: number;
  currency: string;
}): {
  trendSignal: StockQuoteResult["trendSignal"];
  analysisPoints: string[];
} {
  const { symbol, price, previousClose, high, low, range52Week, sma20, currency } =
    params;
  const changePct =
    previousClose > 0 ? ((price - previousClose) / previousClose) * 100 : 0;
  const spreadPct = low > 0 ? ((high - low) / low) * 100 : 0;
  const posInDay =
    high > low ? ((price - low) / (high - low)) * 100 : 50;

  let trendSignal: StockQuoteResult["trendSignal"] = "neutral-consolidation";
  if (changePct >= 1.2 || (sma20 && price > sma20 * 1.015 && changePct > 0)) {
    trendSignal = "bullish-momentum";
  } else if (changePct <= -1.2 || (sma20 && price < sma20 * 0.985 && changePct < 0)) {
    trendSignal = "bearish-momentum";
  }

  const points: string[] = [];
  if (Math.abs(changePct) < 0.35) {
    points.push(
      `${symbol} is trading nearly flat versus its previous close (${currency} ${round2(previousClose)}).`
    );
  } else if (changePct > 0) {
    points.push(
      `${symbol} is up ${round2(changePct)}% today, trading in the ${posInDay >= 65 ? "upper" : posInDay <= 35 ? "lower" : "middle"} portion of its intraday range.`
    );
  } else {
    points.push(
      `${symbol} is down ${round2(Math.abs(changePct))}% today, sitting in the ${posInDay >= 65 ? "upper" : posInDay <= 35 ? "lower" : "middle"} portion of its intraday range.`
    );
  }

  points.push(
    `Intraday volatility span is ${round2(spreadPct)}% (${currency} ${round2(low)} – ${round2(high)}).`
  );

  if (sma20 && sma20 > 0) {
    const vsSma = ((price - sma20) / sma20) * 100;
    points.push(
      `Price is ${round2(Math.abs(vsSma))}% ${vsSma >= 0 ? "above" : "below"} its 20-session average (${currency} ${round2(sma20)}).`
    );
  }

  if (range52Week && range52Week.high > range52Week.low) {
    const pct52 =
      ((price - range52Week.low) / (range52Week.high - range52Week.low)) * 100;
    points.push(
      `Positioned at roughly the ${Math.round(Math.min(Math.max(pct52, 0), 100))}th percentile of its 52-week range (${round2(range52Week.low)} – ${round2(range52Week.high)}).`
    );
  }

  return { trendSignal, analysisPoints: points };
}

async function fetchFinnhub(symbol: string): Promise<StockQuoteResult> {
  const key = process.env.FINNHUB_API_KEY!;
  const [quoteRes, profileRes] = await Promise.all([
    fetch(
      `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${encodeURIComponent(key)}`,
      { cache: "no-store" }
    ),
    fetch(
      `https://finnhub.io/api/v1/stock/profile2?symbol=${encodeURIComponent(symbol)}&token=${encodeURIComponent(key)}`,
      { cache: "no-store" }
    ),
  ]);

  if (!quoteRes.ok) {
    throw new Error(`Finnhub quote failed (${quoteRes.status})`);
  }
  const q = (await quoteRes.json()) as {
    c?: number;
    d?: number;
    dp?: number;
    h?: number;
    l?: number;
    o?: number;
    pc?: number;
    t?: number;
  };
  if (!q.c || q.c === 0) {
    throw new Error(`No quote returned for ticker "${symbol}"`);
  }

  const profile = profileRes.ok
    ? ((await profileRes.json()) as {
        name?: string;
        currency?: string;
        marketCapitalization?: number;
      })
    : {};

  const currency = profile.currency || "USD";
  const price = q.c;
  const previousClose = q.pc ?? price;
  const open = q.o ?? price;
  const high = q.h ?? price;
  const low = q.l ?? price;
  const analysis = buildShortAnalysis({
    symbol,
    price,
    previousClose,
    open,
    high,
    low,
    currency,
  });

  return {
    kind: "stock_quote",
    symbol,
    companyName: profile.name || symbol,
    currency,
    price: round2(price),
    change: round2(q.d ?? price - previousClose),
    changePercent: round2(q.dp ?? ((price - previousClose) / previousClose) * 100),
    open: round2(open),
    high: round2(high),
    low: round2(low),
    previousClose: round2(previousClose),
    marketCap: profile.marketCapitalization
      ? `$${(profile.marketCapitalization / 1000).toFixed(1)}B`
      : undefined,
    trendSignal: analysis.trendSignal,
    analysisPoints: analysis.analysisPoints,
    disclaimer: DISCLAIMER,
    source: "Finnhub",
    mode: "live",
    asOf: q.t ? new Date(q.t * 1000).toISOString() : new Date().toISOString(),
  };
}

async function fetchAlphaVantage(symbol: string): Promise<StockQuoteResult> {
  const key = process.env.ALPHAVANTAGE_API_KEY!;
  const res = await fetch(
    `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${encodeURIComponent(symbol)}&apikey=${encodeURIComponent(key)}`,
    { cache: "no-store" }
  );
  if (!res.ok) {
    throw new Error(`Alpha Vantage failed (${res.status})`);
  }
  const data = (await res.json()) as {
    "Global Quote"?: Record<string, string>;
    Note?: string;
  };
  const gq = data["Global Quote"];
  if (!gq || !gq["05. price"]) {
    throw new Error(data.Note || `No Alpha Vantage quote found for "${symbol}"`);
  }

  const price = Number(gq["05. price"]);
  const previousClose = Number(gq["08. previous close"] || price);
  const open = Number(gq["02. open"] || price);
  const high = Number(gq["03. high"] || price);
  const low = Number(gq["04. low"] || price);
  const change = Number(gq["09. change"] || price - previousClose);
  const changePercent = Number(
    (gq["10. change percent"] || "0").replace("%", "")
  );
  const volume = Number(gq["06. volume"] || 0);

  const analysis = buildShortAnalysis({
    symbol,
    price,
    previousClose,
    open,
    high,
    low,
    currency: "USD",
  });

  return {
    kind: "stock_quote",
    symbol,
    companyName: symbol,
    currency: "USD",
    price: round2(price),
    change: round2(change),
    changePercent: round2(changePercent),
    open: round2(open),
    high: round2(high),
    low: round2(low),
    previousClose: round2(previousClose),
    volume: volume || undefined,
    trendSignal: analysis.trendSignal,
    analysisPoints: analysis.analysisPoints,
    disclaimer: DISCLAIMER,
    source: "Alpha Vantage",
    mode: "live",
    asOf: new Date().toISOString(),
  };
}

async function fetchYahooChart(symbol: string): Promise<StockQuoteResult> {
  const res = await fetch(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=3mo`,
    {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; UltronAssistant/1.0)",
      },
      cache: "no-store",
    }
  );
  if (!res.ok) {
    throw new Error(`Yahoo Finance returned ${res.status} for "${symbol}"`);
  }

  const data = (await res.json()) as {
    chart?: {
      result?: Array<{
        meta?: {
          symbol?: string;
          shortName?: string;
          longName?: string;
          currency?: string;
          regularMarketPrice?: number;
          chartPreviousClose?: number;
          previousClose?: number;
          regularMarketDayHigh?: number;
          regularMarketDayLow?: number;
          regularMarketVolume?: number;
          fiftyTwoWeekHigh?: number;
          fiftyTwoWeekLow?: number;
          regularMarketTime?: number;
        };
        indicators?: {
          quote?: Array<{
            open?: Array<number | null>;
            close?: Array<number | null>;
          }>;
        };
      }>;
      error?: { description?: string };
    };
  };

  const result = data.chart?.result?.[0];
  if (!result?.meta?.regularMarketPrice) {
    throw new Error(
      data.chart?.error?.description || `Ticker "${symbol}" was not found.`
    );
  }

  const meta = result.meta;
  const closes = (result.indicators?.quote?.[0]?.close ?? []).filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v)
  );
  const opens = (result.indicators?.quote?.[0]?.open ?? []).filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v)
  );

  const price = meta.regularMarketPrice!;
  const previousClose =
    meta.previousClose ??
    (closes.length >= 2 ? closes[closes.length - 2] : meta.chartPreviousClose ?? price);
  const open = opens.length > 0 ? opens[opens.length - 1] : previousClose;
  const high = meta.regularMarketDayHigh ?? price;
  const low = meta.regularMarketDayLow ?? price;
  const currency = meta.currency || "USD";
  const last20 = closes.slice(-20);
  const sma20 =
    last20.length >= 10
      ? last20.reduce((sum, n) => sum + n, 0) / last20.length
      : undefined;

  const range52Week =
    meta.fiftyTwoWeekLow && meta.fiftyTwoWeekHigh
      ? { low: round2(meta.fiftyTwoWeekLow), high: round2(meta.fiftyTwoWeekHigh) }
      : undefined;

  const analysis = buildShortAnalysis({
    symbol: meta.symbol || symbol,
    price,
    previousClose,
    open,
    high,
    low,
    range52Week,
    sma20,
    currency,
  });

  const change = price - previousClose;
  const changePercent = previousClose > 0 ? (change / previousClose) * 100 : 0;

  return {
    kind: "stock_quote",
    symbol: meta.symbol || symbol,
    companyName: meta.longName || meta.shortName || symbol,
    currency,
    price: round2(price),
    change: round2(change),
    changePercent: round2(changePercent),
    open: round2(open),
    high: round2(high),
    low: round2(low),
    previousClose: round2(previousClose),
    volume: meta.regularMarketVolume,
    range52Week,
    trendSignal: analysis.trendSignal,
    analysisPoints: analysis.analysisPoints,
    disclaimer: DISCLAIMER,
    source: "Yahoo Finance",
    mode: "live",
    asOf: meta.regularMarketTime
      ? new Date(meta.regularMarketTime * 1000).toISOString()
      : new Date().toISOString(),
  };
}

const DEMO_QUOTES: Record<string, { name: string; price: number; prev: number; low52: number; high52: number }> = {
  NVDA: { name: "NVIDIA Corporation", price: 142.85, prev: 139.4, low52: 75.6, high52: 153.1 },
  AAPL: { name: "Apple Inc.", price: 229.4, prev: 228.1, low52: 164.0, high52: 237.2 },
  GOOGL: { name: "Alphabet Inc.", price: 186.15, prev: 184.5, low52: 131.6, high52: 193.3 },
  MSFT: { name: "Microsoft Corporation", price: 428.9, prev: 431.2, low52: 366.5, high52: 468.3 },
  TSLA: { name: "Tesla, Inc.", price: 254.6, prev: 247.8, low52: 138.8, high52: 271.0 },
};

export async function getStockQuote(rawSymbol: string): Promise<StockQuoteResult> {
  const symbol = rawSymbol.trim().toUpperCase().replace(/[^A-Z0-9.\-^]/g, "");
  if (!symbol) {
    throw new Error("A valid stock ticker symbol is required (e.g., NVDA, AAPL).");
  }

  try {
    if (process.env.FINNHUB_API_KEY) {
      return await fetchFinnhub(symbol);
    }
    if (process.env.ALPHAVANTAGE_API_KEY) {
      return await fetchAlphaVantage(symbol);
    }
    return await fetchYahooChart(symbol);
  } catch (err) {
    // Graceful labeled demo fallback only if live network lookup is blocked/offline
    const base = DEMO_QUOTES[symbol] ?? {
      name: `${symbol} (Offline Preview)`,
      price: 100.0,
      prev: 98.75,
      low52: 78.2,
      high52: 112.4,
    };
    const open = round2((base.price + base.prev) / 2);
    const high = round2(base.price * 1.014);
    const low = round2(base.prev * 0.992);
    const analysis = buildShortAnalysis({
      symbol,
      price: base.price,
      previousClose: base.prev,
      open,
      high,
      low,
      range52Week: { low: base.low52, high: base.high52 },
      currency: "USD",
    });

    return {
      kind: "stock_quote",
      symbol,
      companyName: base.name,
      currency: "USD",
      price: base.price,
      change: round2(base.price - base.prev),
      changePercent: round2(((base.price - base.prev) / base.prev) * 100),
      open,
      high,
      low,
      previousClose: base.prev,
      range52Week: { low: base.low52, high: base.high52 },
      trendSignal: analysis.trendSignal,
      analysisPoints: [
        ...analysis.analysisPoints,
        `Note: Live quote lookup failed (${err instanceof Error ? err.message : "network unavailable"}). Showing offline preview snapshot.`,
      ],
      disclaimer: DISCLAIMER,
      source: "Offline Demo Preview",
      mode: "demo",
      asOf: new Date().toISOString(),
    };
  }
}
