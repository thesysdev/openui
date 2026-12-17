import { ToolExecutionError, type DataTool } from "@openuidev/server";
import { z } from "zod";
import { cached } from "./cache";

// Market prices from biquote: live quotes and recent candles for about 280 forex pairs, crypto,
// metals, indices and stocks, with no key. Prices are a broker feed's mid price, not an
// exchange's official close, and candles aren't an archive: daily ones go back 500 days.

const API = "https://biquote.io/api";
const TTL = 60_000;
const TIMEOUT_MS = 10_000;

/** The symbols most dashboards want, each with the full 500 days of daily candles. */
const MAIN =
  "Main symbols: BTCUSD, ETHUSD; XAUUSD (gold), XAGUSD (silver), USOIL (WTI oil), UKOIL (Brent oil); US500 (S&P 500), US30 (Dow Jones), USTEC (Nasdaq 100), DE30 (DAX), UK100 (FTSE 100), JP225 (Nikkei 225); EURUSD, GBPUSD, USDJPY, DXY (US dollar index); stocks by ticker, such as AAPL, MSFT, NVDA or TSLA. Find others with market_symbols.";

const invalid = (message: string) => new ToolExecutionError(message, "invalid_query", 400);

async function get<T>(path: string, signal: AbortSignal): Promise<T> {
  return cached(`bq:${path}`, TTL, async () => {
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch(`${API}${path}`, { signal: AbortSignal.any([signal, timeout]) });
    } catch (error) {
      throw new ToolExecutionError(
        timeout.aborted
          ? "The market data API didn't answer in 10 seconds"
          : `Couldn't reach the market data API: ${error instanceof Error ? error.message : String(error)}`,
        "upstream_unavailable",
        504,
      );
    }
    if (response.status === 404) throw invalid("Unknown symbol: find it with market_symbols");
    if (!response.ok) {
      throw new ToolExecutionError(
        `The market data API answered ${response.status}`,
        "upstream_error",
        502,
      );
    }
    return (await response.json()) as T;
  });
}

const symbolCode = z.string().regex(/^[A-Za-z0-9._-]{1,20}$/, "A symbol, such as XAUUSD");

const symbolsSchema = z.object({
  search: z.string().describe('A name or ticker, such as "gold", "bitcoin" or "apple"'),
});
const quotesSchema = z.object({
  symbols: z.array(symbolCode).min(1).max(30).describe('Such as ["EURUSD", "XAUUSD", "BTCUSD"]'),
});
const candlesSchema = z.object({
  symbol: symbolCode.describe('Such as "XAUUSD"'),
  interval: z
    .enum(["1h", "4h", "1d"])
    .optional()
    .describe("Default 1d. 1h goes back 7 days, 4h 30 days, 1d 500 days"),
  from: z.string().optional().describe('The first day, such as "2026-01-01"'),
  to: z.string().optional().describe("The last day"),
});
const moversSchema = z.object({
  kind: z.enum(["gainers", "losers", "most-active"]),
  type: z
    .enum(["Forex", "Crypto", "Stock", "Index", "Commodity"])
    .optional()
    .describe("Leave out for every asset class"),
  limit: z.number().int().min(1).max(50).optional().describe("Default 10"),
});

type Tick = {
  symbol: string;
  description: string;
  mid: number;
  dayDiffPercent: number;
  high: number;
  low: number;
  lastQuoteAt: string;
  marketState: string;
};
type Bar = {
  openTime: string;
  open: number;
  high: number;
  low: number;
  close: number;
  isOpen: boolean;
};
type Mover = {
  symbol: string;
  name: string;
  type: string;
  lastPrice: number;
  changePercent: number;
};

/** Turns a date into the ISO time the API takes, or refuses it. */
function isoDay(value: string | undefined, name: string) {
  if (value === undefined) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw invalid(`\`${name}\` isn't a date: ${value}`);
  return date.toISOString().replace(/\.\d+Z$/, "Z");
}

export const marketTools: Record<string, DataTool> = {
  market_symbols: {
    description:
      "Find market symbols by name or ticker, for symbols beyond the main ones the other market tools list. Returns up to 15 { symbol, name, type }. Symbols ending in USDT are newer feeds with a few months of history; prefer the one without.",
    parameters: z.toJSONSchema(symbolsSchema),
    output: { symbols: [{ symbol: "XAUUSD", name: "Gold vs US Dollar", type: "Commodity" }] },
    execute: async (args, _context, { signal }) => {
      const parsed = symbolsSchema.safeParse(args ?? {});
      if (!parsed.success) throw invalid('Pass `search`, such as "gold"');
      const q = encodeURIComponent(parsed.data.search.trim());
      const list = await get<{ name: string; description: string; type: string }[]>(
        `/symbols/search?q=${q}&limit=30`,
        signal,
      );
      // The search ranks the short-history USDT feeds first, as in XAUUSDT before XAUUSD.
      const usdt = (name: string) => (name.endsWith("USDT") ? 1 : 0);
      const sorted = [...list].sort((a, b) => usdt(a.name) - usdt(b.name)).slice(0, 15);
      return {
        symbols: sorted.map((s) => ({ symbol: s.name, name: s.description, type: s.type })),
      };
    },
  },
  market_quotes: {
    description:
      `The latest price of up to 30 symbols. ${MAIN}` +
      " Returns rows of { symbol, name, price, changePercent (since today's open), high, low, time, open }. When open is false the market is closed: price is the last known one, and changePercent belongs to a session that has ended, so don't show it.",
    parameters: z.toJSONSchema(quotesSchema),
    output: {
      rows: [
        {
          symbol: "XAUUSD",
          name: "Gold vs US Dollar",
          price: 3694.5,
          changePercent: -0.01,
          high: 3716.2,
          low: 3681.4,
          time: "2026-12-17T22:21:14Z",
          open: true,
        },
      ],
    },
    execute: async (args, _context, { signal }) => {
      const parsed = quotesSchema.safeParse(args ?? {});
      if (!parsed.success) throw invalid('Pass `symbols`, such as ["EURUSD"]');
      const symbols = [...new Set(parsed.data.symbols.map((s) => s.toUpperCase()))];
      // Each symbol is its own `symbols=` param; a comma-separated list returns nothing.
      const query = symbols.map((s) => `symbols=${encodeURIComponent(s)}`).join("&");
      const ticks = await get<Record<string, Tick>>(`/latest?${query}`, signal);
      const missing = symbols.filter((s) => !ticks[s]);
      if (missing.length === symbols.length)
        throw invalid(`Unknown symbols: ${missing.join(", ")}`);
      return {
        rows: symbols
          .filter((s) => ticks[s])
          .map((s) => {
            const t = ticks[s]!;
            return {
              symbol: t.symbol,
              name: t.description,
              price: t.mid,
              changePercent: t.dayDiffPercent,
              high: t.high,
              low: t.low,
              time: t.lastQuoteAt,
              open: t.marketState === "open",
            };
          }),
        ...(missing.length ? { unknown: missing } : {}),
      };
    },
  },
  market_candles: {
    description:
      `One symbol's price candles, oldest first. ${MAIN}` +
      " Returns { symbol, interval, rows: [{ time, open, high, low, close }] }. The last row is the candle still forming. Prices are a broker feed's mid price. Daily candles go back 500 days at most; map a dashboard date range to from and to.",
    parameters: z.toJSONSchema(candlesSchema),
    output: {
      symbol: "BTCUSD",
      interval: "1d",
      rows: [
        {
          time: "2026-12-16T00:00:00Z",
          open: 44210.5,
          high: 45380.1,
          low: 43902.7,
          close: 44236.2,
        },
        {
          time: "2026-12-17T00:00:00Z",
          open: 44236.2,
          high: 46512.9,
          low: 44100.3,
          close: 45625.6,
        },
      ],
    },
    execute: async (args, _context, { signal }) => {
      const parsed = candlesSchema.safeParse(args ?? {});
      if (!parsed.success)
        throw invalid("Pass `symbol`, and optionally `interval`, `from` and `to`");
      const { symbol, interval = "1d" } = parsed.data;
      const from = isoDay(parsed.data.from, "from");
      const to = isoDay(parsed.data.to, "to");
      const query = new URLSearchParams({ interval, limit: "1000" });
      if (from) query.set("from", from);
      if (to) query.set("to", to);
      const { bars } = await get<{ bars: Bar[] }>(
        `/${encodeURIComponent(symbol.toUpperCase())}/ohlc?${query}`,
        signal,
      );
      if (bars.length === 0 && !from && !to) {
        throw invalid(`No candles for ${symbol}: find the symbol with market_symbols`);
      }
      return {
        symbol: symbol.toUpperCase(),
        interval,
        rows: bars
          .map(({ openTime, open, high, low, close }) => ({
            time: openTime,
            open,
            high,
            low,
            close,
          }))
          .reverse(),
      };
    },
  },
  market_movers: {
    description:
      "Today's biggest movers since the daily open: gainers, losers, or most-active (the widest intraday range). Returns rows of { symbol, name, type, price, changePercent }. Many crypto and stock symbols here are small tokens quoted in USDT; filter by type for well-known names.",
    parameters: z.toJSONSchema(moversSchema),
    output: {
      rows: [
        {
          symbol: "ETHUSD",
          name: "Ethereum / US Dollar",
          type: "Crypto",
          price: 1476.5,
          changePercent: 7.04,
        },
      ],
    },
    execute: async (args, _context, { signal }) => {
      const parsed = moversSchema.safeParse(args ?? {});
      if (!parsed.success) throw invalid("Pass `kind`: gainers, losers or most-active");
      const { kind, type, limit = 10 } = parsed.data;
      const query = new URLSearchParams({ limit: String(limit) });
      if (type) query.set("type", type);
      // The docs say `items`; the API sends `data`.
      const body = await get<{ data?: Mover[]; items?: Mover[] }>(
        `/market/${kind}?${query}`,
        signal,
      );
      return {
        rows: (body.data ?? body.items ?? []).map((m) => ({
          symbol: m.symbol,
          name: m.name,
          type: m.type,
          price: m.lastPrice,
          changePercent: m.changePercent,
        })),
      };
    },
  },
};
