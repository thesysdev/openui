---
"@openuidev/react-ui": patch
"@openuidev/cli": patch
---

- `@openuidev/react-ui`: Route `@OpenUrl` chat actions in `runChatAction` through `safeOpenUrl` to filter dangerous URL protocols and enforce `noopener,noreferrer`.
- `@openuidev/cli`: Include `SESSION_SECRET` in `DEPLOY_ENV_ALLOWLIST` and `SENSITIVE_DEPLOY_ENV_KEYS` so custom session signing keys deploy as secrets alongside `openui-cloud` templates.
