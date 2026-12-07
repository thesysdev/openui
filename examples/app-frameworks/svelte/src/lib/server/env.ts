import { env } from "$env/dynamic/private";

export function requiredEnv(name: string): string {
  const value = env[name];
  if (!value) throw new Error(`Missing required env var: ${name}`);
  return value;
}

export const DEFAULT_MODEL = "google/gemini-3.6-flash-free";
