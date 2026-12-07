// ci-info, MIT License, Copyright (c) 2016 Thomas Watson Steen

import { type EnvCheck, GENERIC_CI_VARS, VENDORS } from "./ci-vendors";

type Env = Record<string, string | undefined>;

function checkEnv(env: Env, check: EnvCheck): boolean {
  if (typeof check === "string") return !!env[check];
  if ("includes" in check && typeof check.env === "string") {
    return !!env[check.env]?.includes(check.includes);
  }
  if ("any" in check && Array.isArray(check.any)) return check.any.some((key) => !!env[key]);
  return Object.entries(check as Record<string, string>).every(
    ([key, value]) => env[key] === value,
  );
}

export function detectCI(env: Env): { id: string | null; isCI: boolean } {
  if (env["CI"] === "false") return { id: null, isCI: false };

  let id: string | null = null;
  for (const [vendorId, check] of VENDORS) {
    const checks = Array.isArray(check) ? check : [check];
    if (checks.every((c) => checkEnv(env, c))) id = vendorId;
  }

  return { id, isCI: id !== null || GENERIC_CI_VARS.some((key) => !!env[key]) };
}
