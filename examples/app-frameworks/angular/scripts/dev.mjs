// Runs the chat API on API_PORT (default 4300) and `ng serve` on PORT (default 4200), which
// proxies /api to it (proxy.conf.mjs).
import { spawn } from "node:child_process";

const env = { ...process.env, NG_CLI_ANALYTICS: "false" };
const children = [
  spawn(
    process.execPath,
    ["--watch-path=server", "--watch-path=src/app/openui", "server/index.mjs"],
    {
      stdio: "inherit",
      env,
    },
  ),
  spawn(
    process.execPath,
    ["node_modules/@angular/cli/bin/ng.js", "serve", "--port", process.env.PORT || "4200"],
    { stdio: "inherit", env },
  ),
];
const stop = () => children.forEach((child) => child.kill());
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
children.forEach((child) => child.on("exit", stop));
