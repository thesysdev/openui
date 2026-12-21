import type { RunnableToolFunctionWithParse } from "openai/lib/RunnableFunction";

function getWeather({ location }: { location: string }): Promise<string> {
  return new Promise((resolve) => {
    setTimeout(() => {
      const knownTemps: Record<string, number> = {
        tokyo: 22,
        "san francisco": 18,
        london: 14,
        "new york": 25,
        paris: 19,
        sydney: 27,
        mumbai: 33,
        berlin: 16,
      };
      const conditions = ["Sunny", "Partly Cloudy", "Cloudy", "Light Rain", "Clear Skies"];
      const temp = knownTemps[location.toLowerCase()] ?? Math.floor(Math.random() * 30 + 5);
      const condition = conditions[Math.floor(Math.random() * conditions.length)];
      resolve(
        JSON.stringify({
          location,
          temperature_celsius: temp,
          temperature_fahrenheit: Math.round(temp * 1.8 + 32),
          condition,
          humidity_percent: Math.floor(Math.random() * 40 + 40),
          wind_speed_kmh: Math.floor(Math.random() * 25 + 5),
          forecast: [
            { day: "Tomorrow", high: temp + 2, low: temp - 4, condition: "Partly Cloudy" },
            { day: "Day After", high: temp + 1, low: temp - 3, condition: "Sunny" },
          ],
        }),
      );
    }, 800);
  });
}

function getStockPrice({ symbol }: { symbol: string }): Promise<string> {
  return new Promise((resolve) => {
    setTimeout(() => {
      const s = symbol.toUpperCase();
      const knownPrices: Record<string, number> = {
        AAPL: 189.84,
        GOOGL: 141.8,
        TSLA: 248.42,
        MSFT: 378.91,
        AMZN: 178.25,
        NVDA: 875.28,
        META: 485.58,
      };
      const price = knownPrices[s] ?? Math.floor(Math.random() * 500 + 20);
      const change = parseFloat((Math.random() * 8 - 4).toFixed(2));
      resolve(
        JSON.stringify({
          symbol: s,
          price: parseFloat((price + change).toFixed(2)),
          change,
          change_percent: parseFloat(((change / price) * 100).toFixed(2)),
          volume: `${(Math.random() * 50 + 10).toFixed(1)}M`,
          day_high: parseFloat((price + Math.abs(change) + 1.5).toFixed(2)),
          day_low: parseFloat((price - Math.abs(change) - 1.2).toFixed(2)),
        }),
      );
    }, 600);
  });
}

function searchWeb({ query }: { query: string }): Promise<string> {
  return new Promise((resolve) => {
    setTimeout(() => {
      resolve(
        JSON.stringify({
          query,
          results: [
            {
              title: `Top result for "${query}"`,
              snippet: `Comprehensive overview of ${query} with the latest information.`,
            },
            {
              title: `${query} - Latest News`,
              snippet: `Recent developments and updates related to ${query}.`,
            },
            {
              title: `Understanding ${query}`,
              snippet: `An in-depth guide explaining everything about ${query}.`,
            },
          ],
        }),
      );
    }, 1000);
  });
}

type JsonSchema = RunnableToolFunctionWithParse<object>["function"]["parameters"];

/** A tool runTools can call. An error is returned as the tool's result: runTools ends the run when a tool throws. */
function tool<Args extends object>(
  name: string,
  description: string,
  parameters: JsonSchema,
  run: (args: Args) => Promise<string>,
): RunnableToolFunctionWithParse<Args> {
  return {
    type: "function",
    function: {
      name,
      description,
      parameters,
      parse: (json) => JSON.parse(json || "{}") as Args,
      function: (args) =>
        run(args).catch((err: unknown) =>
          JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
        ),
    },
  };
}

export const appTools = [
  tool(
    "get_weather",
    "Get current weather for a location.",
    {
      type: "object",
      properties: { location: { type: "string", description: "City name" } },
      required: ["location"],
      additionalProperties: false,
    },
    getWeather,
  ),
  tool(
    "get_stock_price",
    "Get stock price for a ticker symbol.",
    {
      type: "object",
      properties: { symbol: { type: "string", description: "Ticker symbol, e.g. AAPL" } },
      required: ["symbol"],
      additionalProperties: false,
    },
    getStockPrice,
  ),
  tool(
    "search_web",
    "Search the web for information.",
    {
      type: "object",
      properties: { query: { type: "string", description: "Search query" } },
      required: ["query"],
      additionalProperties: false,
    },
    searchWeb,
  ),
];
