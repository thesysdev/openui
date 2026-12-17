import { createMethodNotAllowedResponse } from "@/lib/api-error";
import { source } from "@/lib/source";
import { createFromSource } from "fumadocs-core/search/server";

const ALLOWED_METHODS = ["GET", "HEAD"] as const;

export const { GET } = createFromSource(source, {
  // https://docs.orama.com/docs/orama-js/supported-languages
  language: "english",
});

function methodNotAllowed(request: Request): Response {
  return createMethodNotAllowedResponse(request.method, ALLOWED_METHODS);
}

export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
