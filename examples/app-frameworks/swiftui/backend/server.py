"""Chat backend for the SwiftUI example: standard library only (python3 server.py).

POST /chat  {"messages": [{"role": "user" | "assistant", "content": "..."}]}
  -> text/event-stream:  data: {"delta": "..."}  ...  data: {"done": true}   (or data: {"error": "..."})

The system prompt is prompt/system-prompt.txt, written by make_prompt.mjs from the app's exported
spec (PROMPT names another file). The model is any OpenAI-compatible /v1/chat/completions endpoint:
LLM_URL, LLM_MODEL, and LLM_API_KEY (sent as a Bearer token). PORT sets the port (default 8787).
"""
import json, os, sys, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
LLM_URL = os.environ.get("LLM_URL", "https://api.openai.com/v1/chat/completions")
LLM_MODEL = os.environ.get("LLM_MODEL", "gpt-5.5")
PROMPT_FILE = os.path.join(HERE, os.environ.get("PROMPT", "prompt/system-prompt.txt"))
SYSTEM_PROMPT = open(PROMPT_FILE, encoding="utf-8").read()


def llm_stream(messages):
    """Yields the text deltas of a streamed chat completion."""
    body = {"model": LLM_MODEL, "stream": True, "messages": messages}
    headers = {"content-type": "application/json"}
    if os.environ.get("LLM_API_KEY"):
        headers["authorization"] = "Bearer " + os.environ["LLM_API_KEY"]
    request = urllib.request.Request(LLM_URL, data=json.dumps(body).encode(), headers=headers)
    with urllib.request.urlopen(request, timeout=180) as response:
        for raw in response:
            line = raw.decode("utf-8").strip()
            if not line.startswith("data:"):
                continue
            data = line[5:].strip()
            if data == "[DONE]":
                return
            choices = json.loads(data).get("choices") or []
            delta = choices[0].get("delta", {}).get("content") if choices else None
            if delta:
                yield delta


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path != "/chat":
            self.send_error(404)
            return
        incoming = json.loads(self.rfile.read(int(self.headers["content-length"])))["messages"]
        self.send_response(200)
        self.send_header("content-type", "text/event-stream")
        self.send_header("cache-control", "no-cache")
        self.end_headers()

        def send(frame):
            self.wfile.write(f"data: {json.dumps(frame)}\n\n".encode())
            self.wfile.flush()

        try:
            for delta in llm_stream([{"role": "system", "content": SYSTEM_PROMPT}] + incoming):
                send({"delta": delta})
            send({"done": True})
        except Exception as error:  # the app shows upstream errors
            send({"error": str(error)})

    def log_message(self, fmt, *args):
        sys.stderr.write("[backend] " + (fmt % args) + "\n")


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8787))
    print(f"[backend] http://127.0.0.1:{port}/chat  model={LLM_MODEL}  prompt={os.path.basename(PROMPT_FILE)}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
