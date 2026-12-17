import { createMarkdownNotFoundResponse } from "@/lib/agent-readiness";
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

function handle(request: NextRequest): Response {
  const requestedPath =
    request.nextUrl.searchParams.get("path") ??
    request.headers.get("x-invoke-path") ??
    request.nextUrl.pathname;

  return createMarkdownNotFoundResponse(requestedPath, request.method);
}

export const GET = handle;
export const HEAD = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
export const OPTIONS = handle;
