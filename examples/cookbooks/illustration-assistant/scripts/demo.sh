#!/bin/sh
# One-command demo runner for the illustration-assistant cookbook.
#
#   scripts/demo.sh dev      — local dev server (needs .env.local with an
#                              OpenAI-compatible endpoint)
#   scripts/demo.sh docker   — clean-room build (no cache) + run in a
#                              container; the committed tree only, fresh
#                              install, no host state. Needs Docker.
#   scripts/demo.sh smoke     — API smoke test against the running demo:
#                              asks the sheep question, prints the composed
#                              program's heading and card lines.
#
# The container publishes 127.0.0.1:3131. The default image provider is the
# procedural SVG (no origin needed); any host-relative URL falls back to
# window.location.origin or 127.0.0.1:3000 — see src/lib/text-to-image.ts.
set -eu

cd "$(dirname "$0")/.."
PORT=3131
IMAGE=illustration-assistant:demo
CONTAINER=illustration-assistant-demo

case "${1:-dev}" in
  dev)
    exec npm run dev -- --port "$PORT"
    ;;
  docker)
    if [ ! -f .env.local ]; then
      echo "missing .env.local — copy .env.example and set your endpoint/key first" >&2
      exit 1
    fi
    docker build --no-cache \
      -f Dockerfile.demo -t "$IMAGE" .
    # host.docker.internal lets the container reach an LLM endpoint that
    # listens on the host: rewrite 127.0.0.1 on the fly into a temporary
    # env file (the original is never modified; no secret enters the image).
    docker rm -f "$CONTAINER" 2>/dev/null || true
    sed 's#127\.0\.0\.1#host.docker.internal#' .env.local > .env.docker.tmp
    docker run -d --name "$CONTAINER" \
      -p "127.0.0.1:${PORT}:${PORT}" \
      --add-host=host.docker.internal:host-gateway \
      --env-file .env.docker.tmp \
      "$IMAGE"
    rm -f .env.docker.tmp
    echo "demo on http://127.0.0.1:${PORT} (container: $CONTAINER)"
    ;;
  smoke)
    node - <<'EOF'
const ask = "What is a sheep? How do their numbers in New Zealand compare to people?";
const res = await fetch("http://127.0.0.1:3131/api/chat", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ messages: [{ role: "user", content: ask }] }),
});
if (!res.ok) { console.error("HTTP", res.status); process.exit(1); }
const decoder = new TextDecoder();
let program = "";
for await (const chunk of res.body) {
  for (const line of decoder.decode(chunk).split("\n")) {
    try { program += JSON.parse(line).choices?.[0]?.delta?.content ?? ""; } catch {}
  }
}
if (!program.includes("root =")) { console.error("no program streamed"); process.exit(1); }
console.log(program.split("\n").filter(l => /root =|Card|Query\(/.test(l)).join("\n"));
console.log("— compose looks sane");
EOF
    ;;
  *)
    echo "usage: scripts/demo.sh [dev|docker|smoke]" >&2
    exit 2
    ;;
esac
