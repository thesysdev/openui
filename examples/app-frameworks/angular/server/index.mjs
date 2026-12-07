// POST /api/chat streams the answer; with --static it also serves the production build.
// Plain Node needs Angular's JIT compiler before @openuidev/angular-lang loads.
import "@angular/compiler";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, resolve } from "node:path";
import OpenAI from "openai";
import { appToolDeclarations, appToolExecutors } from "./app-tools.ts";
import { cloudInstructions } from "./cloud-prompt.ts";
import { DEFAULT_MODEL, requiredEnv } from "./env.ts";
import { runChatToolLoop } from "./tool-loop.ts";

if (existsSync(".env")) process.loadEnvFile(".env");

function sendJson(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

async function handleChat(req, res) {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const { messages } = JSON.parse(raw);

  if (!Array.isArray(messages) || messages.length === 0) {
    return sendJson(res, 400, {
      error: { message: "messages must be a non-empty ChatCompletionMessageParam[]" },
    });
  }

  const client = new OpenAI({
    baseURL: "https://api.thesys.dev/v1/embed",
    apiKey: requiredEnv("THESYS_API_KEY"),
  });

  // Stop the model when the browser stops reading (the Stop button).
  const abort = new AbortController();
  res.on("close", () => abort.abort());

  // Resolves on the first chunk, or with the error if the run fails before any output,
  // so a rejected key or rate limit returns as an HTTP error the chat can show.
  let settle;
  const started = new Promise((resolve) => (settle = resolve));

  const encoder = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      const enqueue = (chunk) => {
        settle();
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
      };
      try {
        await runChatToolLoop({
          client,
          model: DEFAULT_MODEL,
          messages: [{ role: "system", content: cloudInstructions() }, ...messages],
          tools: appToolDeclarations,
          executors: appToolExecutors,
          enqueue,
          signal: abort.signal,
        });
      } catch (err) {
        settle(err);
        enqueue({ error: err instanceof Error ? err.message : String(err) });
      } finally {
        settle();
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      }
    },
  });

  const error = await started;
  if (error) {
    return sendJson(res, error.status ?? 500, {
      error: error instanceof Error ? error.message : String(error),
    });
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
  });
  for await (const chunk of body) res.write(chunk);
  res.end();
}

const dist = resolve("dist/openui-angular/browser");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };

async function handleStatic(req, res) {
  const path = new URL(req.url, "http://localhost").pathname;
  let file = join(dist, path);
  if (!file.startsWith(dist) || !existsSync(file) || !extname(file))
    file = join(dist, "index.html");
  res.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream" });
  res.end(await readFile(file));
}

const serveStatic = process.argv.includes("--static");
const port = Number(serveStatic ? process.env.PORT || 4200 : process.env.API_PORT || 4300);

createServer((req, res) => {
  const handle =
    req.method === "POST" && req.url === "/api/chat"
      ? handleChat
      : serveStatic
        ? handleStatic
        : null;
  if (!handle) {
    res.writeHead(404);
    return res.end();
  }
  handle(req, res).catch((error) => {
    console.error(error);
    if (res.headersSent) return res.end();
    sendJson(res, 500, { error: error instanceof Error ? error.message : String(error) });
  });
}).listen(port, "127.0.0.1", () => console.log(`Listening on http://127.0.0.1:${port}`));
